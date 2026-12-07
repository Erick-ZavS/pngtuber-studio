import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { WebSocketServer } from 'ws';
import { Store } from './src/store.js';
import { DiscordBridge } from './src/discord.js';
import { ObsBridge } from './src/obs.js';
import { TwitchBridge } from './src/twitch.js';
import { KickBridge } from './src/kick.js';
import { KickRelay } from './src/kick-relay.js';
import { newAvatar, normalizeAvatar, uid, isObj, newScene, normalizeScene, normalizeAlerts, sampleAlert, ALERT_TYPES } from './public/shared/defaults.js';
import { SAMPLES } from './public/shared/samples.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA = process.env.PNGTUBER_DATA ? path.resolve(process.env.PNGTUBER_DATA) : path.join(ROOT, 'data');
const UPLOADS = path.join(DATA, 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });

const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = PKG.version;
const PORT = Number(process.env.PORT) || 7474;
const HOST = '127.0.0.1'; // solo accesible desde este PC
const BASE_URL = `http://localhost:${PORT}`;

const store = new Store(DATA);
const cfg = () => store.config;

// Primer inicio: añadir los personajes de ejemplo para poder probar al momento.
if (store.firstRun) {
  for (const { key, ...template } of SAMPLES) cfg().avatars.push(normalizeAvatar(template));
  cfg().scenes.push(newScene('Escena principal', cfg().avatars));
  store.flush();
}
const discord = new DiscordBridge();
const obs = new ObsBridge();
const twitch = new TwitchBridge();
const kick = new KickBridge();
const kickRelay = new KickRelay();

// ---- Estado en tiempo real ----
// fuente ('mic' | 'discord:<id>') -> { speaking, level, muted }
const states = new Map();
const expressions = new Map(); // avatarId -> expressionId
let discordMembers = [];

function setState(source, patch) {
  const prev = states.get(source) || { speaking: false, shouting: false, level: 0, muted: false };
  const next = { ...prev, ...patch };
  states.set(source, next);
  broadcast({ type: 'state', source, ...next });
}

// ---- HTTP ----
const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(ROOT, 'public'), { extensions: ['html'] }));
app.use('/uploads', express.static(UPLOADS, { maxAge: '1h' }));

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOADS,
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.png';
      cb(null, `${Date.now().toString(36)}-${uid()}${ext}`);
    }
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, /^image\/(png|gif|webp|jpeg|apng|avif)$/.test(file.mimetype) || /^video\/(webm|mp4)$/.test(file.mimetype) || /^audio\/(mpeg|mp3|ogg|wav|x-wav|wave|webm|aac|mp4|x-m4a)$/.test(file.mimetype))
});

const wrap = fn => async (req, res) => {
  try {
    res.json((await fn(req, res)) ?? { ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

const findAvatar = id => {
  const a = cfg().avatars.find(x => x.id === id);
  if (!a) throw new Error('Avatar no encontrado.');
  return a;
};

function configChanged() {
  store.save();
  broadcast({ type: 'config', config: store.publicConfig() });
}

app.get('/api/config', wrap(() => store.publicConfig()));

app.post('/api/upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Formato no soportado (imágenes PNG, GIF, WEBP o JPG; sonidos MP3, OGG o WAV).' });
  res.json({ url: `/uploads/${req.file.filename}` });
});

app.post('/api/avatars', wrap(req => {
  const a = req.body?.template ? normalizeAvatar({ ...req.body.template, id: uid() }) : newAvatar(req.body?.name || `Avatar ${cfg().avatars.length + 1}`);
  cfg().avatars.push(a);
  configChanged();
  return a;
}));

app.put('/api/avatars/:id', wrap(req => {
  const idx = cfg().avatars.findIndex(x => x.id === req.params.id);
  if (idx < 0) throw new Error('Avatar no encontrado.');
  if (!isObj(req.body)) throw new Error('Datos inválidos.');
  cfg().avatars[idx] = normalizeAvatar({ ...req.body, id: req.params.id });
  configChanged();
  return cfg().avatars[idx];
}));

app.post('/api/avatars/:id/duplicate', wrap(req => {
  const src = findAvatar(req.params.id);
  const copy = normalizeAvatar({ ...structuredClone(src), id: uid(), name: `${src.name} (copia)` });
  cfg().avatars.push(copy);
  configChanged();
  return copy;
}));

app.delete('/api/avatars/:id', wrap(req => {
  cfg().avatars = cfg().avatars.filter(x => x.id !== req.params.id);
  for (const s of cfg().scenes) s.items = s.items.filter(i => i.avatarId !== req.params.id);
  expressions.delete(req.params.id);
  configChanged();
}));

// ---- Escenas (varios avatares en el mismo lienzo) ----
app.post('/api/scenes', wrap(req => {
  const { name, auto, width, height } = req.body || {};
  const s = newScene(name || `Escena ${cfg().scenes.length + 1}`, auto ? cfg().avatars : [], width || 1920, height || 1080);
  cfg().scenes.push(s);
  configChanged();
  return s;
}));
app.put('/api/scenes/:id', wrap(req => {
  const i = cfg().scenes.findIndex(s => s.id === req.params.id);
  if (i < 0) throw new Error('Escena no encontrada.');
  cfg().scenes[i] = normalizeScene({ ...req.body, id: req.params.id });
  configChanged();
  return cfg().scenes[i];
}));
app.delete('/api/scenes/:id', wrap(req => {
  cfg().scenes = cfg().scenes.filter(s => s.id !== req.params.id);
  configChanged();
}));

app.put('/api/settings/:section', wrap(req => {
  const section = req.params.section;
  if (!['mic', 'discord', 'obs', 'twitch', 'kick'].includes(section) || !isObj(req.body)) throw new Error('Sección inválida.');
  const patch = { ...req.body };
  delete patch.auth; delete patch.login; // la sesión de Twitch solo la cambia el propio inicio de sesión
  // Los secretos solo se cambian si llegan con valor.
  if (section === 'discord' && !patch.token) delete patch.token;
  if (section === 'obs' && patch.password === undefined) delete patch.password;
  if (section === 'kick') {
    if (!patch.relayKey) delete patch.relayKey;
    if ('relayUrl' in patch) patch.relayUrl = patch.relayUrl ? KickRelay.normalizeUrl(patch.relayUrl) : '';
  }
  delete patch.hasRelayKey;
  delete patch.hasToken; delete patch.hasPassword;
  Object.assign(cfg()[section], patch);
  configChanged();
}));

// Cambiar expresión por HTTP (útil para Stream Deck, Touch Portal, macros, etc.)
// GET /api/trigger/expression/<avatarId>/<expresionId|none>
app.get('/api/trigger/expression/:avatarId/:exprId', wrap(req => {
  setExpression(req.params.avatarId, req.params.exprId);
  return { ok: true, avatarId: req.params.avatarId, expression: expressions.get(req.params.avatarId) || null };
}));
// GET /api/trigger/mute/<on|off|toggle>
app.get('/api/trigger/mute/:mode', wrap(req => {
  const cur = states.get('mic')?.muted || false;
  const muted = req.params.mode === 'toggle' ? !cur : req.params.mode === 'on';
  setState('mic', { muted, speaking: muted ? false : states.get('mic')?.speaking || false });
  return { muted };
}));

// ---- Discord ----
app.post('/api/discord/connect', wrap(async () => {
  await discord.login(cfg().discord.token);
  const { guildId, channelId, autoJoin } = cfg().discord;
  if (autoJoin && guildId && channelId) await discord.join(guildId, channelId).catch(e => console.warn('[discord]', e.message));
  return { ok: true, invite: discord.inviteUrl() };
}));
app.post('/api/discord/disconnect', wrap(() => discord.logout()));
app.get('/api/discord/channels', wrap(() => ({ guilds: discord.listChannels(), invite: discord.inviteUrl() })));
app.post('/api/discord/join', wrap(async req => {
  const { guildId, channelId } = req.body || {};
  await discord.join(guildId, channelId);
  Object.assign(cfg().discord, { guildId, channelId });
  configChanged();
}));
app.post('/api/discord/leave', wrap(() => discord.leave()));

// ---- OBS ----
app.post('/api/obs/connect', wrap(() => obs.connect(cfg().obs)));
app.post('/api/obs/disconnect', wrap(() => obs.disconnect()));
app.post('/api/obs/add-source', wrap(async req => {
  const { kind, avatarId, query } = req.body || {};
  const { width, height } = cfg().obs;
  let name, url;
  let w = width, h = height;
  if (kind === 'alerts') {
    name = 'Onda - Alertas';
    url = `${BASE_URL}/alerts.html`;
    w = 1920; h = 1080;
  } else if (kind === 'group') {
    name = 'PNGTuber - Grupo Discord';
    url = `${BASE_URL}/overlay.html?group=discord${query ? '&' + query : ''}`;
    w = Math.max(width, 1200);
  } else if (kind === 'scene') {
    const s = cfg().scenes.find(x => x.id === req.body.sceneId);
    if (!s) throw new Error('Escena no encontrada.');
    name = `PNGTuber - ${s.name}`;
    url = `${BASE_URL}/overlay.html?scene=${s.id}`;
    w = s.width; h = s.height;
  } else {
    const a = findAvatar(avatarId);
    name = `PNGTuber - ${a.name}`;
    url = `${BASE_URL}/overlay.html?avatar=${a.id}`;
  }
  const r = await obs.upsertBrowserSource({ name, url, width: w, height: h });
  return { ok: true, name, ...r };
}));
app.post('/api/obs/refresh', wrap(async () => ({ count: await obs.refreshSources(BASE_URL) })));

// ---- Alertas (Twitch / Kick) ----
const alertHistory = []; // últimas alertas, la más reciente primero
let alertsPaused = false;

function pushAlert(ev, { force = false } = {}) {
  const a = cfg().alerts;
  const t = a.types[ev.type];
  if (!t) return null;
  if (!force) {
    if (!a.enabled || !t.enabled || t.platforms[ev.platform] === false) return null;
    if ((Number(ev.amount) || 0) < t.minAmount) return null;
  }
  const alert = {
    id: uid(), at: Date.now(), type: ev.type, platform: ev.platform,
    user: String(ev.user || '').slice(0, 60), amount: Number(ev.amount) || 0,
    tier: String(ev.tier || ''), message: String(ev.message || '').slice(0, 500),
    reward: String(ev.reward || '').slice(0, 100), test: !!ev.test
  };
  if (!alert.test) {
    alertHistory.unshift(alert);
    alertHistory.length = Math.min(alertHistory.length, 50);
    broadcast({ type: 'alertHistory', history: alertHistory });
  }
  broadcast({ type: 'alert', alert });
  return alert;
}

app.put('/api/alerts', wrap(req => {
  if (!isObj(req.body)) throw new Error('Datos inválidos.');
  cfg().alerts = normalizeAlerts(req.body);
  configChanged();
  return cfg().alerts;
}));
app.post('/api/alerts/test', wrap(req => {
  const { type, platform, amount } = req.body || {};
  if (!ALERT_TYPES.some(t => t.key === type)) throw new Error('Tipo de alerta desconocido.');
  return pushAlert(sampleAlert(type, platform, amount), { force: true });
}));
app.post('/api/alerts/replay/:id', wrap(req => {
  const a = alertHistory.find(x => x.id === req.params.id);
  if (!a) throw new Error('Esa alerta ya no está en el historial.');
  broadcast({ type: 'alert', alert: { ...a, id: uid(), replay: true } });
}));
function alertControl(action) {
  if (action === 'pause') alertsPaused = true;
  else if (action === 'resume') alertsPaused = false;
  else if (action === 'toggle') alertsPaused = !alertsPaused;
  else if (action !== 'skip' && action !== 'clear') throw new Error('Acción inválida.');
  broadcast({ type: 'alertControl', action, paused: alertsPaused });
  return { paused: alertsPaused };
}
app.post('/api/alerts/:action', wrap(req => alertControl(req.params.action)));
// GET /api/trigger/alerts/<skip|pause|resume|toggle|clear> (Stream Deck, macros…)
app.get('/api/trigger/alerts/:action', wrap(req => alertControl(req.params.action)));

// ---- Twitch ----
twitch.on('status', s => broadcast({ type: 'twitchStatus', status: s }));
twitch.on('alert', ev => pushAlert(ev));
twitch.on('tokens', auth => {
  cfg().twitch.auth = auth;
  if (auth) cfg().twitch.clientId = auth.clientId;
  configChanged();
});
app.post('/api/twitch/login', wrap(async req => {
  const clientId = String(req.body?.clientId || cfg().twitch.clientId || '').trim();
  const device = await twitch.startLogin(clientId);
  cfg().twitch.clientId = clientId;
  configChanged();
  return device;
}));
app.post('/api/twitch/cancel', wrap(() => twitch.cancelLogin()));
app.post('/api/twitch/connect', wrap(() => twitch.connect(cfg().twitch.auth)));
app.post('/api/twitch/disconnect', wrap(() => twitch.disconnect()));
app.post('/api/twitch/logout', wrap(() => twitch.logout()));

// ---- Kick ----
kick.on('status', s => broadcast({ type: 'kickStatus', status: s }));
// Si el receptor oficial está conectado, las subs y regalos llegan por él: se ignoran los del canal no oficial.
kick.on('alert', ev => {
  if (kickRelay.connected && (ev.type === 'sub' || ev.type === 'gift')) return;
  pushAlert(ev);
});
kickRelay.on('status', s => broadcast({ type: 'kickRelayStatus', status: s }));
kickRelay.on('alert', ev => pushAlert(ev));
function connectKickRelay() {
  const k = cfg().kick;
  if (k.relayUrl && k.relayKey && kick.slug) kickRelay.connect({ url: k.relayUrl, key: k.relayKey, channel: kick.slug });
  else kickRelay.disconnect();
}
app.post('/api/kick/connect', wrap(async req => {
  const channel = String(req.body?.channel ?? cfg().kick.channel ?? '').trim();
  try {
    await kick.connect(channel);
  } finally {
    if (kick.slug) {
      cfg().kick.channel = kick.slug;
      configChanged();
      connectKickRelay();
    }
  }
}));
app.post('/api/kick/disconnect', wrap(() => { kick.disconnect(); kickRelay.disconnect(); }));
// Guardar la URL y la clave del receptor (relay/) y reconectar.
app.post('/api/kick/relay', wrap(req => {
  const { relayUrl, relayKey } = req.body || {};
  const k = cfg().kick;
  k.relayUrl = relayUrl ? KickRelay.normalizeUrl(relayUrl) : '';
  if (relayKey) k.relayKey = String(relayKey).slice(0, 200);
  if (!k.relayUrl) k.relayKey = '';
  configChanged();
  connectKickRelay();
  return { relayUrl: k.relayUrl, hasRelayKey: !!k.relayKey };
}));

// ---- Versión y actualizaciones ----
const REPO = 'Erick-ZavS/pngtuber-studio';
let latest = { version: '', checkedAt: 0 };
const newer = (a, b) => {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
};
app.get('/api/version', wrap(async req => {
  const force = req.query.force === '1';
  if (force || Date.now() - latest.checkedAt > 6 * 3600 * 1000) {
    try {
      const r = await fetch(`https://raw.githubusercontent.com/${REPO}/main/package.json`, { signal: AbortSignal.timeout(5000) });
      if (r.ok) latest = { version: (await r.json()).version || '', checkedAt: Date.now() };
    } catch { /* sin internet: se reintenta más tarde */ }
  }
  return {
    version: VERSION, latest: latest.version || null,
    updateAvailable: !!latest.version && newer(latest.version, VERSION),
    url: `https://github.com/${REPO}`
  };
}));

// ---- WebSocket ----
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function broadcast(msg) {
  const data = JSON.stringify(msg);
  for (const c of wss.clients) if (c.readyState === 1) c.send(data);
}

function snapshot() {
  return {
    type: 'snapshot',
    config: store.publicConfig(),
    states: Object.fromEntries(states),
    expressions: Object.fromEntries(expressions),
    discordMembers,
    discordStatus: { ...discord.status, invite: discord.inviteUrl() },
    obsStatus: obs.status,
    twitchStatus: twitch.publicStatus(),
    kickStatus: kick.status,
    kickRelayStatus: kickRelay.status,
    alertHistory,
    alertsPaused,
    version: VERSION
  };
}

function setExpression(avatarId, exprId) {
  const a = findAvatar(avatarId);
  const valid = exprId && exprId !== 'none' && a.expressions.some(e => e.id === exprId);
  if (valid) expressions.set(avatarId, exprId); else expressions.delete(avatarId);
  broadcast({ type: 'expression', avatarId, expressionId: valid ? exprId : null });
}

wss.on('connection', (ws, req) => {
  // Solo aceptamos conexiones de páginas servidas por esta app (o de OBS, que no envía Origin de otra web).
  const origin = req.headers.origin;
  if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) { ws.close(); return; }
  ws.send(JSON.stringify(snapshot()));
  ws.on('message', raw => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (msg.type === 'level' && typeof msg.source === 'string') {
      const patch = { speaking: !!msg.speaking, shouting: !!msg.shouting && !!msg.speaking, level: Math.max(0, Math.min(1, Number(msg.level) || 0)) };
      if (typeof msg.muted === 'boolean') patch.muted = msg.muted;
      setState(msg.source, patch);
    } else if (msg.type === 'expression') {
      try { setExpression(msg.avatarId, msg.expressionId); } catch { /* avatar inexistente */ }
    }
  });
});

// ---- Eventos de Discord / OBS -> navegadores ----
discord.on('status', s => broadcast({ type: 'discordStatus', status: { ...s, invite: discord.inviteUrl() } }));
discord.on('members', m => { discordMembers = m; broadcast({ type: 'discordMembers', members: m }); });
discord.on('speaking', (id, speaking) => setState(`discord:${id}`, { speaking, level: speaking ? 1 : 0 }));
discord.on('mute', (id, muted) => setState(`discord:${id}`, { muted }));
obs.on('status', s => broadcast({ type: 'obsStatus', status: s }));

server.listen(PORT, HOST, async () => {
  console.log(`\n  Onda Studio v${VERSION} en marcha`);
  console.log(`  Panel de control:  ${BASE_URL}`);
  console.log(`  Overlay PNGTuber:  ${BASE_URL}/overlay.html?avatar=<id>`);
  console.log(`  Overlay alertas:   ${BASE_URL}/alerts.html\n`);
  if (cfg().discord.autoConnect && cfg().discord.token) {
    try {
      await discord.login(cfg().discord.token);
      const { guildId, channelId, autoJoin } = cfg().discord;
      if (autoJoin && guildId && channelId) await discord.join(guildId, channelId);
    } catch (e) { console.warn('[discord]', e.message); }
  }
  if (cfg().obs.autoConnect) obs.connect(cfg().obs).catch(e => console.warn('[obs]', e.message));
  if (cfg().twitch.autoConnect && cfg().twitch.auth) twitch.connect(cfg().twitch.auth).catch(e => console.warn('[twitch]', e.message));
  if (cfg().kick.autoConnect && cfg().kick.channel) kick.connect(cfg().kick.channel).catch(e => console.warn('[kick]', e.message)).finally(connectKickRelay);
});

server.on('error', err => {
  if (err.code === 'EADDRINUSE') console.error(`El puerto ${PORT} ya está en uso. ¿Ya hay otra copia abierta?`);
  else console.error(err);
  process.exit(1);
});

const shutdown = async () => {
  store.flush();
  await discord.logout().catch(() => {});
  twitch.disconnect();
  kick.disconnect();
  kickRelay.disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
