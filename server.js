import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { WebSocketServer } from 'ws';
import { Store } from './src/store.js';
import { FightGame } from './src/games.js';
import { Dota2Gsi, Dota2Reactions, dota2Setup, installDota2Cfg, dota2CfgText } from './src/gsi/dota2.js';
import { Dota2Features } from './src/gsi/dota2-features.js';
import { L4d2Watcher, L4d2Reactions, l4d2Setup, installL4d2, uninstallL4d2, L4D2_SCRIPT } from './src/gsi/l4d2.js';
import { ReplayDirector } from './src/replay.js';
import { Goals } from './src/goals.js';
import { lyricsFor } from './src/lyrics.js';
import { StreamStatus } from './src/stream-status.js';
import { StreamInfo } from './src/stream-info.js';
import { Raids } from './src/raids.js';
import { exportBackup, importBackup } from './src/backup.js';
import { ChannelRewards } from './src/rewards.js';
import { loadFeatures, configSections, mountFeatureFiles, registerFeatures } from './src/features.js';
import { normalizeStream, normalizeStreamPreset, normalizeVideos, normalizeShoutout, normalizeRaids, normalizeRaidTarget, normalizeRewards, normalizeRewardItem, normalizeDecor, DECOR_THEMES, MAX_REWARDS } from './public/shared/defaults.js';
import { Videos, Shoutout } from './src/videos.js';
import { DiscordBridge } from './src/discord.js';
import { ObsBridge } from './src/obs.js';
import { TwitchBridge } from './src/twitch.js';
import { KickBridge } from './src/kick.js';
import { KickRelay } from './src/kick-relay.js';
import { TwitchChat, twitchEmoteUrl } from './src/chat.js';
import { ChatFeatures } from './src/chat-features.js';
import { ChatTts } from './src/chat-tts.js';
import { Board } from './src/board.js';
import { ModRelay } from './src/mod-relay.js';
import { KickAuth } from './src/kick-auth.js';
import crypto from 'node:crypto';
import { MusicBot } from './src/music.js';
import { Tts, ttsText } from './src/tts.js';
import { updateApp, relaunch } from './src/updater.js';
import { resolveDataDir } from './src/data-dir.js';
import { spawn } from 'node:child_process';
import { classify, groupByFolder, unzip, IMG } from './src/avatar-pack.js';
import os from 'node:os';
import { newAvatar, normalizeAvatar, uid, isObj, newScene, normalizeScene, normalizeAlerts, normalizeChat, normalizeMusic, normalizeThrows, normalizeWheels, normalizeWheel, MAX_WHEELS, parseDuration, MAX_TIMER_SEC, throwForReward, sampleAlert, ALERT_TYPES, MASCOT_GESTURES, normalizeGames, sameReward, normalizeReplay, normalizeCommands } from './public/shared/defaults.js';
import { SAMPLES } from './public/shared/samples.js';
import * as configHelpers from './public/shared/defaults.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
// Los datos viven fuera de la carpeta de la app (ver src/data-dir.js): actualizar o descomprimir
// una versión nueva no los toca. PNGTUBER_DATA permite usar otra carpeta.
const { dir: DATA } = resolveDataDir(ROOT);
const UPLOADS = path.join(DATA, 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });

const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = PKG.version;
const PORT = Number(process.env.PORT) || 7474;
const HOST = '127.0.0.1'; // solo accesible desde este PC
const BASE_URL = `http://localhost:${PORT}`;

// Features en su propia carpeta (features/<nombre>/), que se cargan solas: ver features/README.md.
const features = await loadFeatures(path.join(ROOT, 'features'), configHelpers);
const store = new Store(DATA, configSections(features));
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
const twitchChat = new TwitchChat();
const tts = new Tts(path.join(DATA, 'tts'));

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
mountFeatureFiles(app, features);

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

// ---- Paquete de imágenes (varios archivos, una carpeta o un ZIP) -> avatares ----
const packUpload = multer({
  dest: path.join(os.tmpdir(), 'onda-pack-upload'),
  limits: { fileSize: 60 * 1024 * 1024, files: 300 },
  fileFilter: (_req, file, cb) => cb(null, IMG.test(file.originalname) || /\.zip$/i.test(file.originalname))
});
app.post('/api/avatars/pack', packUpload.array('files', 300), wrap(async req => {
  const files = req.files || [];
  let paths = [];
  try { paths = JSON.parse(req.body?.paths || '[]'); } catch { /* sin rutas */ }
  const packName = String(req.body?.name || 'Avatar').replace(/\.zip$/i, '').slice(0, 60) || 'Avatar';
  const entries = []; // { rel, file }
  const temps = files.map(f => f.path);
  try {
    for (const [i, f] of files.entries()) {
      const rel = String(paths[i] || f.originalname).replace(/\\/g, '/').replace(/^\/+/, '');
      if (/\.zip$/i.test(f.originalname)) {
        const z = await unzip(f.path);
        temps.push(z.dir);
        const base = f.originalname.replace(/\.zip$/i, '');
        for (const r of z.files) entries.push({ rel: `${base}/${r}`, file: path.join(z.dir, r) });
      } else entries.push({ rel, file: f.path });
    }
    if (!entries.length) throw new Error('El paquete no tiene imágenes (PNG, GIF, WEBP o JPG).');
    const byRel = new Map(entries.map(e => [e.rel, e.file]));
    const created = [];
    for (const [name, rels] of groupByFolder(entries.map(e => e.rel), packName)) {
      if (created.length >= 20) break;
      const { images, expressions } = classify(rels);
      const store = rel => {
        if (!rel) return '';
        const ext = path.extname(rel).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.png';
        const fname = `${Date.now().toString(36)}-${uid()}${ext}`;
        fs.copyFileSync(byRel.get(rel), path.join(UPLOADS, fname));
        return `/uploads/${fname}`;
      };
      const a = newAvatar(name);
      for (const [slot, rel] of Object.entries(images)) a.images[slot] = store(rel);
      a.expressions = expressions.map(e => ({ id: uid(), name: e.name.slice(0, 40), key: '', idle: store(e.idle), talking: store(e.talking) }));
      const avatar = normalizeAvatar(a);
      cfg().avatars.push(avatar);
      created.push({ id: avatar.id, name: avatar.name, slots: Object.keys(images).filter(k => images[k]), expressions: avatar.expressions.length, files: rels.length });
    }
    configChanged();
    return { avatars: created };
  } finally {
    for (const t of temps) fs.rmSync(t, { recursive: true, force: true });
  }
}));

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
  delete patch.auth; delete patch.login; delete patch.canChat; delete patch.canEdit; // las sesiones solo las cambia el propio inicio de sesión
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
  let audio = false;
  if (kind === 'alerts') {
    name = 'Onda - Alertas';
    url = `${BASE_URL}/alerts.html`;
    w = 1920; h = 1080;
  } else if (kind === 'chat') {
    name = 'Onda - Chat en pantalla';
    url = `${BASE_URL}/chat-overlay.html`;
    w = 1920; h = 1080;
  } else if (kind === 'chatbox') {
    name = 'Onda - Chat';
    url = `${BASE_URL}/chat.html`;
    w = 1920; h = 1080;
  } else if (kind === 'games') {
    name = 'Onda - Juegos';
    url = `${BASE_URL}/games.html`;
    w = 1920; h = 1080; audio = true;
  } else if (kind === 'replay') {
    name = 'Onda - Repeticiones';
    url = `${BASE_URL}/replay.html`;
    w = 1920; h = 1080;
  } else if (kind === 'dota') {
    name = 'Onda - Dota 2';
    url = `${BASE_URL}/dota.html`;
    w = 1920; h = 1080; audio = true; // sonido / vídeo de victoria y derrota
  } else if (kind === 'l4d2') {
    // Sonidos y música de Left 4 Dead 2 (no se ve nada).
    name = 'Onda - Left 4 Dead 2';
    url = `${BASE_URL}/l4d2.html`;
    w = 300; h = 120; audio = true;
  } else if (kind === 'fx') {
    name = 'Onda - Recompensas';
    url = `${BASE_URL}/fx.html`;
    w = 1920; h = 1080; audio = true;
  } else if (kind === 'decor') {
    name = 'Onda - Decoración';
    url = `${BASE_URL}/decor.html`;
    w = 1920; h = 1080;
  } else if (kind === 'videos') {
    name = 'Onda - Videos';
    url = `${BASE_URL}/video.html`;
    w = 1920; h = 1080; audio = true;
  } else if (kind === 'goals') {
    name = 'Onda - Metas';
    url = `${BASE_URL}/goals.html`;
    w = 1920; h = 1080; audio = true;
  } else if (kind === 'music') {
    name = 'Onda - Música';
    url = `${BASE_URL}/music.html`;
    w = 1920; h = 1080; audio = true;
  } else if (kind === 'wheel') {
    name = 'Onda - Ruleta';
    url = `${BASE_URL}/wheel.html`;
    w = 1920; h = 1080; audio = true;
  } else if (kind === 'tts') {
    // Solo audio (no se ve nada): pequeña y fuera del centro.
    name = 'Onda - Voz del chat';
    url = `${BASE_URL}/tts.html`;
    w = 300; h = 120; audio = true;
  } else if (kind === 'music-card') {
    name = 'Onda - Tarjeta de música';
    url = `${BASE_URL}/music.html?audio=0`;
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
    // La mascota que pasea necesita toda la pantalla para caminar por abajo.
    if (a.source?.type === 'tts' && a.mascot?.roam) { w = 1920; h = 1080; }
  }
  const r = await obs.upsertBrowserSource({ name, url, width: w, height: h, audio });
  return { ok: true, name, ...r };
}));
app.post('/api/obs/refresh', wrap(async () => ({ count: await obs.refreshSources(BASE_URL) })));

// ---- Alertas (Twitch / Kick) ----
const alertHistory = []; // últimas alertas, la más reciente primero
// «Ocultar overlays»: todas las fuentes de OBS se desvanecen hasta que se vuelvan a mostrar
// (no se guarda: al abrir la app siempre se ven).
let overlaysHidden = false;
function setOverlaysHidden(mode) {
  overlaysHidden = mode === 'toggle' ? !overlaysHidden : mode === 'hide' || mode === true;
  broadcast({ type: 'overlaysHidden', hidden: overlaysHidden });
  return { hidden: overlaysHidden };
}
app.post('/api/overlays/hidden', wrap(req => setOverlaysHidden(req.body?.hidden === 'toggle' ? 'toggle' : !!req.body?.hidden)));
// Stream Deck: GET /api/trigger/overlays/<hide|show|toggle>
app.get('/api/trigger/overlays/:mode', wrap(req => {
  if (!['hide', 'show', 'toggle'].includes(req.params.mode)) throw new Error('Usa hide, show o toggle.');
  return setOverlaysHidden(req.params.mode);
}));
let alertsPaused = false;
// Omitir alertas: no salen en pantalla ni se leen (siguen sumando a las metas y quedan en el historial).
// 0 = no se omiten · -1 = hasta que lo quites · otro = hasta esa hora.
let alertsOmitUntil = 0;
let gameActive = () => false; // ¿jugando ahora a Dota 2 / Left 4 Dead 2? (se define más abajo)
let omitTimer = null;
const omittedByHand = () => alertsOmitUntil === -1 || alertsOmitUntil > Date.now();
const alertsOmitted = () => omittedByHand() || (cfg().alerts.omitInGame && gameActive());
const alertsState = () => ({ paused: alertsPaused, omitUntil: alertsOmitUntil > 0 && alertsOmitUntil < Date.now() ? 0 : alertsOmitUntil, omitInGame: cfg().alerts.omitInGame, gameActive: gameActive() });

function pushAlert(ev, { force = false } = {}) {
  // Las donaciones, subs y seguidores reales suman a las metas (aunque la alerta esté apagada).
  if (!force) goals.onAlert(ev);
  // Raid: shoutout automático con un clip del canal que llega (si está activado).
  if (ev.type === 'raid' && !force) shoutout.onRaid(ev);
  // Un canje de puntos cuyo nombre coincide con un lanzamiento: se lanza al avatar.
  if (ev.type === 'redeem' && !force && fireThrowForRedeem(ev) && cfg().throws.hideAlert) return null;
  // Recompensas con sonido, GIF, video o efectos (/fx.html).
  if (ev.type === 'redeem' && !force && channelRewards.onRedeem(ev) && cfg().rewards.hideAlert) return null;
  // «Forzar pelea»: la presentación de la pelea ya hace de aviso.
  if (ev.type === 'redeem' && !force && games.onRedeem(ev, sameReward)) return null;
  const a = cfg().alerts;
  const t = a.types[ev.type];
  if (!t) return null;
  if (!force) {
    if (!a.enabled || !t.enabled || t.platforms[ev.platform] === false) return null;
    if ((Number(ev.amount) || 0) < t.minAmount) return null;
  }
  // Omitidas: se apuntan en el historial y ya está (las pruebas desde el panel sí salen).
  if (!force && !ev.game && alertsOmitted()) {
    alertHistory.unshift({ id: uid(), at: Date.now(), type: ev.type, platform: ev.platform, user: String(ev.user || '').slice(0, 60),
      amount: Number(ev.amount) || 0, tier: String(ev.tier || ''), message: String(ev.message || '').slice(0, 500), reward: String(ev.reward || '').slice(0, 100), omitted: true });
    alertHistory.length = Math.min(alertHistory.length, 50);
    broadcast({ type: 'alertHistory', history: alertHistory });
    return null;
  }
  // Las alertas del propio juego (Dota 2) se omiten solo si lo pides a mano, no por estar jugando.
  if (!force && ev.game && omittedByHand()) return null;
  const rawMessage = String(ev.message || '').slice(0, 500);
  const alert = {
    id: uid(), at: Date.now(), type: ev.type, platform: ev.platform,
    user: String(ev.user || '').slice(0, 60), amount: Number(ev.amount) || 0,
    tier: String(ev.tier || ''), message: rawMessage.replace(/\[emote:\d+:([^\]]+)\]/g, '$1'),
    reward: String(ev.reward || '').slice(0, 100), test: !!ev.test,
    emotes: chatFeatures.emotesFor(rawMessage)
  };
  // Las pruebas sin emotes recientes en el chat usan unos emotes clásicos de Twitch para ver la lluvia.
  if (alert.test && !alert.emotes.length) alert.emotes = [25, 354, 86, 41, 245].map(twitchEmoteUrl);
  // Texto a voz: se prepara ya para que esté listo cuando la alerta salga en pantalla.
  const tt = a.tts;
  const text = ev.game ? '' : ttsText(tt.template, alert, tt.maxChars); // las de juegos no se leen
  if (text) {
    alert.ttsText = text;
    if (tts.available) tts.speak(text, tt).catch(e => console.warn('[tts]', e.message));
  }
  if (!alert.test && !ev.game) {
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
// min: minutos para «omit» (0 o nada = hasta que lo quites).
function alertControl(action, min = 0) {
  if (action === 'pause') alertsPaused = true;
  else if (action === 'resume') alertsPaused = false;
  else if (action === 'toggle') alertsPaused = !alertsPaused;
  else if (action === 'omit' || action === 'unomit' || action === 'omit-toggle') {
    const on = action === 'omit' || (action === 'omit-toggle' && !omittedByHand());
    const m = Math.max(0, Math.min(24 * 60, Number(min) || 0));
    alertsOmitUntil = on ? (m ? Date.now() + m * 60_000 : -1) : 0;
    clearTimeout(omitTimer);
    if (alertsOmitUntil > 0) omitTimer = setTimeout(() => { alertsOmitUntil = 0; broadcast({ type: 'alertsState', state: alertsState() }); }, m * 60_000 + 50);
    // Al empezar a omitir, lo que estaba esperando en la cola tampoco sale.
    if (on) broadcast({ type: 'alertControl', action: 'clear', paused: alertsPaused });
    broadcast({ type: 'alertsState', state: alertsState() });
    return alertsState();
  } else if (action !== 'skip' && action !== 'clear') throw new Error('Acción inválida.');
  broadcast({ type: 'alertControl', action, paused: alertsPaused });
  broadcast({ type: 'alertsState', state: alertsState() });
  return alertsState();
}
app.post('/api/alerts/:action', wrap(req => alertControl(req.params.action, req.body?.min)));
// GET /api/trigger/alerts/<skip|pause|resume|toggle|clear|omit|unomit|omit-toggle>?min=15 (Stream Deck, macros…)
app.get('/api/trigger/alerts/:action', wrap(req => alertControl(req.params.action, req.query.min)));
app.put('/api/alerts/omit-in-game', wrap(req => {
  cfg().alerts.omitInGame = !!req.body?.on;
  configChanged();
  broadcast({ type: 'alertsState', state: alertsState() });
  return alertsState();
}));
// «!alertas pausa|sigue|saltar|vaciar|omitir [min]|mostrar» para ti y tus mods.
function alertsChatCommand(command, args, m) {
  if (command !== '!alertas' || !cfg().alerts.controlCommand) return false;
  if (!(m.roles?.broadcaster || m.roles?.mod)) return true;
  const a = String(args[0] || '').toLowerCase();
  const map = { pausa: 'pause', pausar: 'pause', sigue: 'resume', seguir: 'resume', reanudar: 'resume', saltar: 'skip', skip: 'skip', vaciar: 'clear', omitir: 'omit', silencio: 'omit', mostrar: 'unomit', activar: 'unomit' };
  const action = map[a];
  if (!action) { reply(m.platform, `@${m.user} usa: !alertas pausa · sigue · saltar · vaciar · omitir [minutos] · mostrar`); return true; }
  const st = alertControl(action, action === 'omit' ? Number(args[1]) || 0 : 0);
  const text = { pause: '⏸ Alertas en pausa (se guardan en la cola).', resume: '▶ Alertas reanudadas.', skip: '⏭ Alerta saltada.', clear: '🧹 Cola de alertas vaciada.',
    omit: st.omitUntil > 0 ? `🔕 Alertas omitidas durante ${Math.round((st.omitUntil - Date.now()) / 60000)} min.` : '🔕 Alertas omitidas hasta nuevo aviso.', unomit: '🔔 Las alertas vuelven a salir.' }[action];
  reply(m.platform, `@${m.user} ${text}`);
  return true;
}

// ---- Twitch ----
twitch.on('status', s => { broadcast({ type: 'twitchStatus', status: s }); try { raids.emit(); } catch { /* aún arrancando */ } });
twitch.on('alert', ev => pushAlert(ev));
twitch.on('tokens', auth => {
  const before = cfg().twitch.auth?.login;
  cfg().twitch.auth = auth;
  if (auth) cfg().twitch.clientId = auth.clientId;
  configChanged();
  // El chat usa el mismo inicio de sesión: si solo se renovó el token, se actualiza sin reconectar.
  if (auth && before === auth.login && twitchChat.auth) twitchChat.auth = auth;
  else connectTwitchChat();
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
// ---- Lanzamientos al avatar (canjes de puntos) ----
const throwCooldown = new Map(); // itemId -> momento en que se puede volver a lanzar
// «Automático»: cada fuente de OBS con avatares avisa de cuáles muestra (el más grande primero) y si
// está al aire (OBS lo dice con obsSourceActiveChanged). Se elige el de la fuente al aire más reciente.
function autoThrowTarget() {
  const ok = id => cfg().avatars.some(a => a.id === id && a.source?.type !== 'tts');
  let best = null;
  for (const c of wss.clients) {
    const p = c.presence;
    if (!p) continue;
    const id = p.avatars.find(ok);
    if (!id) continue;
    const score = (p.active === true ? 2 : p.active === null ? 1 : 0) * 1e13 + p.at;
    if (!best || score > best.score) best = { id, score };
  }
  return best?.id || cfg().avatars.find(a => a.source?.type !== 'tts')?.id || cfg().avatars[0]?.id;
}
let lastAutoTarget = '';
function announceThrowTarget() {
  const id = autoThrowTarget() || '';
  if (id === lastAutoTarget) return;
  lastAutoTarget = id;
  broadcast({ type: 'throwTarget', avatarId: id });
}
function fireThrow(item, { user = '', platform = '', test = false } = {}) {
  const t = cfg().throws;
  const avatarId = t.avatarId !== 'auto' && cfg().avatars.some(a => a.id === t.avatarId) ? t.avatarId : autoThrowTarget();
  if (!avatarId) throw new Error('Crea un avatar primero.');
  broadcast({ type: 'throw', throw: { id: uid(), avatarId, user: String(user).slice(0, 40), platform, test, volume: t.volume, item } });
  return { ok: true, avatarId };
}
function fireThrowForRedeem(ev) {
  const t = cfg().throws;
  if (!t.enabled) return false;
  const item = throwForReward(t, ev.reward, ev.platform);
  if (!item) return false;
  const now = Date.now();
  if ((throwCooldown.get(item.id) || 0) > now) return true; // en enfriamiento: no se lanza, pero tampoco sale la alerta
  throwCooldown.set(item.id, now + item.cooldownSec * 1000);
  try { fireThrow(item, { user: ev.user, platform: ev.platform }); } catch { /* sin avatares */ }
  return true;
}
const findThrow = id => {
  const item = cfg().throws.items.find(i => i.id === id);
  if (!item) throw new Error('Ese lanzamiento no existe.');
  return item;
};
app.put('/api/throws', wrap(req => {
  if (!isObj(req.body)) throw new Error('Datos inválidos.');
  cfg().throws = normalizeThrows(req.body);
  configChanged();
  return cfg().throws;
}));
// Prueba desde el panel: se manda lo que se está editando, aunque aún no se haya guardado.
app.post('/api/throws/test', wrap(req => {
  const b = req.body || {};
  const item = isObj(b.item) ? normalizeThrows({ items: [b.item] }).items[0] : findThrow(String(b.id || ''));
  return fireThrow(item, { user: String(b.user || 'Espectador'), platform: 'twitch', test: true });
}));
// GET /api/trigger/throw/<id>?user=Nombre (Stream Deck, macros…)
app.get('/api/trigger/throw/:id', wrap(req => fireThrow(findThrow(req.params.id), { user: String(req.query.user || ''), platform: '' })));

// ---- Ruleta ----
// Estado en vivo (no se guarda): qué ruleta se ve, el giro en curso y el resultado.
const WHEEL_DROP_MS = 1000; // lo que tarda en caer desde arriba antes de poder girar
let wheelLive = { visible: false, wheel: null, spin: null, result: null, shownAt: 0 };
let wheelSpinTimer = null, wheelHideTimer = null;
const wheelChanged = () => { broadcast({ type: 'wheel', live: wheelLive }); wheelsToMods(); };
const wheelSpinning = () => !!(wheelLive.spin && !wheelLive.result);
function findWheel(id) {
  const list = cfg().wheels.items;
  const w = id ? list.find(x => x.id === id) : (list.find(x => x.id === wheelLive.wheel?.id) || list[0]);
  if (!w) throw new Error(id ? 'Esa ruleta no existe.' : 'No hay ruletas guardadas.');
  return w;
}
function wheelShow(id, custom = null) {
  if (wheelSpinning()) throw new Error('Espera a que termine de girar.');
  const w = custom || findWheel(id); // custom: ruleta que no se guarda (p. ej. la de héroes de Dota 2)
  clearTimeout(wheelSpinTimer);
  clearTimeout(wheelHideTimer);
  wheelLive = { visible: true, wheel: structuredClone(w), spin: null, result: null, shownAt: Date.now() };
  wheelChanged();
  return { ok: true };
}
// custom + onResult: ruleta montada al momento y aviso con el resultado.
function wheelSpin(id, custom = null, onResult = null) {
  if (wheelSpinning()) throw new Error('La ruleta ya está girando.');
  let delayMs;
  if (custom || !wheelLive.visible || (id && wheelLive.wheel?.id !== id)) {
    wheelShow(id, custom);
    delayMs = WHEEL_DROP_MS;
  } else delayMs = Math.max(0, WHEEL_DROP_MS - (Date.now() - wheelLive.shownAt));
  clearTimeout(wheelHideTimer);
  const w = wheelLive.wheel;
  // Sorteo con pesos: una opción con peso 3 sale tres veces más que una con peso 1.
  let r = crypto.randomInt(w.options.reduce((s, o) => s + o.weight, 0)), index = 0;
  while (r >= w.options[index].weight) r -= w.options[index++].weight;
  const durationMs = Math.round(w.spinSec * 1000);
  wheelLive.spin = {
    id: uid(), index, at: Date.now(), delayMs, durationMs,
    offset: 0.15 + Math.random() * 0.7,                       // dónde cae la aguja dentro de la opción
    turns: 3 + Math.round(w.spinSec / 1.5) + crypto.randomInt(2) // vueltas completas
  };
  wheelLive.result = null;
  wheelChanged();
  wheelSpinTimer = setTimeout(() => {
    wheelLive.result = { index, label: w.options[index].label, color: w.options[index].color };
    wheelChanged();
    // Ruleta de tiempo: el resultado se suma al contador (el tiempo se acumula entre giros).
    if (w.kind === 'time') timerAdd(w.options[index].seconds || 0, w.name);
    try { onResult?.(wheelLive.result); } catch (e) { console.warn('[ruleta]', e.message); }
    if (w.autoHideSec > 0) wheelHideTimer = setTimeout(wheelHide, w.autoHideSec * 1000);
  }, delayMs + durationMs + 100);
  return { ok: true };
}
function wheelHide() {
  clearTimeout(wheelSpinTimer);
  clearTimeout(wheelHideTimer);
  wheelLive = { ...wheelLive, visible: false, spin: null, result: null };
  wheelChanged();
  return { ok: true };
}
function wheelAction(action, id) {
  if (action === 'show') return wheelShow(id);
  if (action === 'spin') return wheelSpin(id);
  if (action === 'hide') return wheelHide();
  if (action === 'toggle') return wheelLive.visible ? wheelHide() : wheelShow(id);
  throw new Error('Acción inválida.');
}
app.put('/api/wheels', wrap(req => {
  if (!isObj(req.body)) throw new Error('Datos inválidos.');
  cfg().wheels = normalizeWheels(req.body);
  wheelsSaved();
  return cfg().wheels;
}));
function wheelsSaved() {
  configChanged();
  wheelsToMods();
  // Si la ruleta que se ve se editó (y no está girando), se actualiza en pantalla.
  const shown = wheelLive.visible && !wheelSpinning() && cfg().wheels.items.find(x => x.id === wheelLive.wheel?.id);
  if (shown && JSON.stringify(shown) !== JSON.stringify(wheelLive.wheel)) {
    wheelLive = { ...wheelLive, wheel: structuredClone(shown), spin: null, result: null };
    wheelChanged();
  }
}
// Ruletas desde la pantalla de moderadores: mostrar, girar, ocultar, el contador y editar/crear/borrar ruletas.
// remote = un moderador con enlace (el streamer puede no permitírselo).
// who = nombre del moderador (se guarda como autor de las ruletas que cree).
function wheelModAct(msg, remote, who = '') {
  if (remote && !cfg().chat.mods.wheels) throw new Error('El streamer no permite a los moderadores usar las ruletas.');
  const items = cfg().wheels.items;
  switch (msg.a) {
    case 'wheel': return wheelAction(String(msg.action || ''), String(msg.id || ''));
    // «sec» y no «t»: en los mensajes de los moderadores «t» es su clave de acceso.
    case 'timer': return timerAction(String(msg.action || ''), String(msg.sec ?? ''));
    case 'wheelSave': {
      if (!isObj(msg.wheel)) throw new Error('Datos inválidos.');
      const prev = items.find(x => x.id === msg.wheel.id);
      const w = normalizeWheel({ ...msg.wheel, by: prev ? prev.by : remote ? who : '' });
      const i = items.findIndex(x => x.id === w.id);
      if (i >= 0) items[i] = w;
      else if (items.length >= MAX_WHEELS) throw new Error(`Máximo ${MAX_WHEELS} ruletas.`);
      else items.push(w);
      wheelsSaved();
      return { ok: true, id: w.id };
    }
    case 'wheelDelete': {
      if (wheelSpinning() && wheelLive.wheel?.id === msg.id) throw new Error('Espera a que termine de girar.');
      cfg().wheels.items = items.filter(x => x.id !== msg.id);
      if (wheelLive.visible && wheelLive.wheel?.id === msg.id) wheelHide();
      wheelsSaved();
      return { ok: true };
    }
  }
  throw new Error('Acción inválida.');
}
const isWheelMsg = m => ['wheel', 'timer', 'wheelSave', 'wheelDelete'].includes(m?.a);
// Lo que ven los moderadores de las ruletas (se manda al conectarse y en cada cambio).
function wheelsPayload() {
  const w = cfg().wheels;
  // layout: dónde salen la ruleta y el contador en el stream (para dibujarlos en la vista previa del moderador)
  return { type: 'wheels', allowed: !!cfg().chat.mods.wheels, items: w.items, live: wheelLive, timer: timerLive, now: Date.now(),
    layout: { position: w.position, scale: w.scale, timer: { position: w.timer.position, scale: w.timer.scale } } };
}
function wheelsToMods() {
  if (!modConns.size) return;
  const p = wheelsPayload();
  for (const conn of modConns.keys()) modRelay.send(conn, p);
}
app.post('/api/wheels/:action', wrap(req => wheelAction(req.params.action, String(req.body?.id || ''))));
// ---- Contador de tiempo (lo pone en marcha una ruleta de tiempo, o el panel) ----
// running: corre hacia endsAt · pausado: guarda remainingMs · finished: llegó a cero.
// started: ya ha corrido alguna vez (si no, está esperando a «Empezar»).
let timerLive = { visible: false, running: false, started: false, endsAt: 0, remainingMs: 0, totalMs: 0, label: '', finished: false, id: '' };
let timerEndTimer = null, timerHideTimer = null;
const timerLeft = () => (timerLive.running ? Math.max(0, timerLive.endsAt - Date.now()) : timerLive.remainingMs);
const timerActive = () => timerLive.visible && !timerLive.finished;
function timerChanged() { broadcast({ type: 'timer', timer: timerLive, now: Date.now() }); wheelsToMods(); }
function timerSchedule() {
  clearTimeout(timerEndTimer);
  clearTimeout(timerHideTimer);
  if (!timerLive.running) return;
  timerEndTimer = setTimeout(() => {
    timerLive = { ...timerLive, running: false, remainingMs: 0, finished: true };
    timerChanged();
    const hide = cfg().wheels.timer.hideAfterSec;
    if (hide > 0) timerHideTimer = setTimeout(timerStop, hide * 1000);
  }, Math.max(0, timerLive.endsAt - Date.now()));
}
// start = false: el contador aparece con ese tiempo pero en espera hasta que se pulse «Empezar».
function timerSet(sec, label = '', start = true) {
  const ms = Math.max(1, Math.min(MAX_TIMER_SEC, Math.round(Number(sec) || 0))) * 1000;
  timerLive = { visible: true, running: start, started: start, endsAt: Date.now() + ms, remainingMs: ms, totalMs: ms, label: String(label).slice(0, 40), finished: false, id: uid() };
  timerSchedule();
  timerChanged();
  return { ok: true };
}
// Suma (o resta, si es negativo) al contador, corra o esté en pausa; si no hay ninguno, crea uno nuevo
// que empieza a correr solo o espera a «Empezar», según la opción «autoStart».
function timerAdd(sec, label = '') {
  sec = Math.round(Number(sec) || 0);
  if (!timerActive()) return sec > 0 ? timerSet(sec, label, cfg().wheels.timer.autoStart) : { ok: true };
  const left = Math.max(0, Math.min(MAX_TIMER_SEC * 1000, timerLeft() + sec * 1000));
  if (left <= 0) { timerLive = { ...timerLive, running: true, endsAt: Date.now() }; timerSchedule(); timerChanged(); return { ok: true }; }
  timerLive = { ...timerLive, endsAt: Date.now() + left, remainingMs: left, totalMs: Math.max(timerLive.totalMs, left), label: label ? String(label).slice(0, 40) : timerLive.label };
  timerSchedule();
  timerChanged();
  return { ok: true };
}
function timerPause() {
  if (!timerActive() || !timerLive.running) return { ok: true };
  timerLive = { ...timerLive, running: false, remainingMs: timerLeft() };
  timerSchedule();
  timerChanged();
  return { ok: true };
}
function timerResume() {
  if (!timerActive() || timerLive.running) return { ok: true };
  timerLive = { ...timerLive, running: true, started: true, endsAt: Date.now() + timerLive.remainingMs };
  timerSchedule();
  timerChanged();
  return { ok: true };
}
function timerStop() {
  clearTimeout(timerEndTimer);
  clearTimeout(timerHideTimer);
  timerLive = { ...timerLive, visible: false, running: false, remainingMs: 0 };
  timerChanged();
  return { ok: true };
}
// En la API un número solo son segundos («90»); también vale «5:00», «5 min», «+1m»…
const apiTime = t => (/^[+-]?\d+$/.test(String(t).trim()) ? Number(t) : parseDuration(t));
function timerAction(action, t) {
  if (action === 'set' || action === 'add') {
    const sec = apiTime(t);
    if (sec == null) throw new Error('Tiempo no válido. Usa por ejemplo 90, 5:00, 1:30:00 o 10 min.');
    return action === 'set' ? timerSet(sec) : timerAdd(sec);
  }
  if (action === 'pause') return timerPause();
  if (action === 'resume') return timerResume();
  if (action === 'toggle') return timerLive.running ? timerPause() : timerResume();
  if (action === 'stop' || action === 'hide') return timerStop();
  throw new Error('Acción inválida.');
}
app.post('/api/timer/:action', wrap(req => timerAction(req.params.action, String(req.body?.seconds ?? ''))));
// GET /api/trigger/timer/<set|add|pause|resume|toggle|stop>?t=5:00 (Stream Deck, macros…)
app.get('/api/trigger/timer/:action', wrap(req => timerAction(req.params.action, String(req.query.t ?? req.query.seconds ?? ''))));

// GET /api/trigger/wheel/<show|spin|hide|toggle>?id=<ruleta> (Stream Deck, macros…)
app.get('/api/trigger/wheel/:action', wrap(req => wheelAction(req.params.action, String(req.query.id || ''))));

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

const htmlEsc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
// Inicio de sesión con Kick (título, categoría y responder en el chat). Ver src/kick-auth.js.
const kickAuth = new KickAuth({
  relay: () => ({ url: cfg().kick.relayUrl, key: cfg().kick.relayKey }),
  redirectUri: `${BASE_URL}/api/kick/callback`
});
kickAuth.restore(cfg().kick.auth);
kickAuth.on('tokens', auth => {
  cfg().kick.auth = auth || null;
  configChanged();
  broadcast({ type: 'kickAuthStatus', status: kickAuth.publicStatus() });
});
app.post('/api/kick/login', wrap(async () => ({ url: await kickAuth.start() })));
app.post('/api/kick/logout', wrap(() => kickAuth.logout()));
app.get('/api/kick/status', wrap(() => kickAuth.publicStatus()));
app.get('/api/kick/callback', async (req, res) => {
  const page = (ok, text) => res.status(ok ? 200 : 400).type('html').send(`<!doctype html><meta charset="utf-8"><title>Onda Studio · Kick</title>
<body style="font-family:system-ui,sans-serif;background:#0f1115;color:#e8e8ea;display:grid;place-items:center;height:100vh;margin:0">
<div style="text-align:center;max-width:460px"><div style="font-size:48px">${ok ? '✅' : '⚠️'}</div><h2>${ok ? 'Sesión de Kick iniciada' : 'No se pudo iniciar sesión'}</h2>
<p style="color:#a0a3ab">${htmlEsc(text)}</p></div>${ok ? '<script>setTimeout(()=>window.close(),2500)</script>' : ''}</body>`);
  try {
    const a = await kickAuth.finish({ code: req.query.code, state: req.query.state, error: req.query.error });
    page(true, `Conectado como ${a.name || a.slug}. Ya puedes cerrar esta pestaña y volver a Onda Studio.`);
  } catch (e) { page(false, e.message); }
});
// Guardar la URL y la clave del receptor (relay/) y reconectar.
app.post('/api/kick/relay', wrap(req => {
  const { relayUrl, relayKey } = req.body || {};
  const k = cfg().kick;
  k.relayUrl = relayUrl ? KickRelay.normalizeUrl(relayUrl) : '';
  if (relayKey) k.relayKey = String(relayKey).slice(0, 200);
  if (!k.relayUrl) k.relayKey = '';
  configChanged();
  connectKickRelay();
  connectModRelay();
  return { relayUrl: k.relayUrl, hasRelayKey: !!k.relayKey };
}));

// ---- Texto a voz ----
app.get('/api/tts/voices', wrap(async () => ({ available: tts.available, voices: await tts.voices() })));
app.post('/api/tts', wrap(async req => {
  const tt = cfg().alerts.tts;
  const text = String(req.body?.text || '').slice(0, 500);
  const file = await tts.speak(text, { voice: req.body?.voice ?? tt.voice, rate: req.body?.rate ?? tt.rate }).catch(e => { console.warn('[tts]', e.message); return null; });
  return { url: file ? `/tts/${file}` : null };
}));
app.use('/tts', express.static(path.join(DATA, 'tts'), { maxAge: '1h' }));

// ---- Chat de Twitch / Kick ----
// Respuestas del bot: salen con tu cuenta, así que pueden volver por el chat como si las hubieras
// escrito tú. Se recuerdan 30 s para no leerlas con la voz del chat ni tratarlas como comandos.
const botSent = []; // { platform, key, at }
const echoKey = t => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 180);
function rememberSent(platform, text) {
  botSent.push({ platform, key: echoKey(text), at: Date.now() });
  if (botSent.length > 40) botSent.shift();
}
function isBotEcho(m, text) {
  const now = Date.now();
  while (botSent.length && now - botSent[0].at > 30000) botSent.shift();
  const k = echoKey(text);
  if (!k) return false;
  const i = botSent.findIndex(s => s.platform === m.platform && (s.key === k || (k.length >= 40 && s.key.startsWith(k.slice(0, 120)))));
  if (i < 0) return false;
  botSent.splice(i, 1);
  return true;
}
function reply(platform, text) {
  rememberSent(platform, text);
  if (platform === 'twitch') return twitchChat.say(text);
  // Kick: con la sesión de Kick iniciada (permiso chat:write) se responde por la API oficial.
  if (platform === 'kick' && kickAuth.has('chat:write')) {
    kickAuth.say(text).catch(e => console.warn('[kick chat]', e.message));
    return true;
  }
  return false;
}
const music = new MusicBot({ cfg: () => cfg().music, reply });

// ---- Videos en pantalla y shoutouts (!so) ----
const videos = new Videos({ cfg: () => cfg().videos, twitch });
const videosNotice = text => broadcast({ type: 'videosNotice', text });
videos.on('state', st => { broadcast({ type: 'videos', state: st }); videosToMods(); });
videos.on('notice', videosNotice);
const shoutout = new Shoutout({ cfg: () => cfg().shoutout, videosCfg: () => cfg().videos, twitch, videos, reply, notice: videosNotice });
// ---- Recompensas de puntos de canal (/fx.html) ----
const channelRewards = new ChannelRewards({
  cfg, configChanged, broadcast, twitch, uid,
  emotes: message => { const e = chatFeatures.emotesFor(message); return e.length ? e : [25, 354, 86, 41, 245].map(twitchEmoteUrl); }
});
app.put('/api/rewards', wrap(req => {
  if (!isObj(req.body)) throw new Error('Datos inválidos.');
  // Se conservan los ids de Twitch guardados por el servidor (el panel podría tener una copia vieja).
  const prev = new Map(cfg().rewards.items.map(i => [i.id, i.twitchId]));
  const next = normalizeRewards({ ...cfg().rewards, ...req.body });
  for (const i of next.items) i.twitchId = prev.get(i.id) || '';
  cfg().rewards = next;
  configChanged();
  return cfg().rewards;
}));
app.post('/api/rewards/new', wrap(req => {
  const r = cfg().rewards;
  if (r.items.length >= MAX_REWARDS) throw new Error(`Máximo ${MAX_REWARDS} recompensas.`);
  const item = normalizeRewardItem({ ...(isObj(req.body) ? req.body : {}), id: uid(), twitchId: '' });
  r.items.push(item);
  configChanged();
  return item;
}));
app.delete('/api/rewards/:id', wrap(async req => {
  const item = channelRewards.find(req.params.id);
  if (item.twitchId && req.query.twitch === '1') await channelRewards.removeTwitch(item.id);
  cfg().rewards.items = cfg().rewards.items.filter(i => i.id !== item.id);
  configChanged();
  return { ok: true };
}));
app.post('/api/rewards/:id/test', wrap(req => channelRewards.test(req.params.id)));
app.post('/api/rewards/:id/twitch', wrap(req => channelRewards.syncTwitch(req.params.id)));
app.delete('/api/rewards/:id/twitch', wrap(req => channelRewards.removeTwitch(req.params.id)));
app.get('/api/rewards/twitch', wrap(() => channelRewards.twitchStatus()));
// Stream Deck: GET /api/trigger/reward/<id>?user=Nombre
app.get('/api/trigger/reward/:id', wrap(req => channelRewards.play(channelRewards.find(req.params.id), { user: String(req.query.user || ''), message: String(req.query.message || '') })));

// ---- Decoración por festividades (/decor.html) ----
app.put('/api/decor', wrap(req => {
  if (!isObj(req.body)) throw new Error('Datos inválidos.');
  cfg().decor = normalizeDecor({ ...cfg().decor, ...req.body });
  configChanged();
  return cfg().decor;
}));
// Stream Deck: GET /api/trigger/decor/<tema|auto|none>
app.get('/api/trigger/decor/:theme', wrap(req => {
  const t = req.params.theme;
  if (t !== 'auto' && t !== 'none' && !DECOR_THEMES[t]) throw new Error(`Temas: auto, none, ${Object.keys(DECOR_THEMES).join(', ')}.`);
  cfg().decor = normalizeDecor({ ...cfg().decor, theme: t });
  configChanged();
  return { theme: t };
}));

// ---- Raids (Twitch) ----
const raids = new Raids({ twitch, cfg, configChanged, broadcast, reply, shoutout: login => shoutout.run({ name: login, by: 'Raid' }).catch(e => videosNotice(e.message)) });
// Del buscador llega el canal entero ({id, login, name, avatar}); a mano, solo el nombre.
const raidTarget = b => (b?.id && b?.login ? normalizeRaidTarget(b) : String(b?.login || b?.name || ''));
app.get('/api/raids', wrap(req => raids.refreshLive(req.query.force === '1')));
app.get('/api/raids/search', wrap(req => raids.search(req.query.q)));
app.put('/api/raids', wrap(req => {
  if (!isObj(req.body)) throw new Error('Datos inválidos.');
  cfg().raids = normalizeRaids({ ...cfg().raids, message: req.body.message ?? cfg().raids.message, shoutout: req.body.shoutout ?? cfg().raids.shoutout, saved: cfg().raids.saved });
  configChanged();
  return cfg().raids;
}));
app.post('/api/raids/saved', wrap(req => raids.add(raidTarget(req.body))));
app.patch('/api/raids/saved/:id', wrap(req => raids.note(req.params.id, req.body?.note)));
app.delete('/api/raids/saved/:id', wrap(req => { raids.remove(req.params.id); return { ok: true }; }));
app.post('/api/raids/start', wrap(req => raids.start(raidTarget(req.body))));
app.post('/api/raids/cancel', wrap(() => raids.cancel()));
// Stream Deck: GET /api/trigger/raid/<canal> · /api/trigger/raid-cancel
app.get('/api/trigger/raid/:login', wrap(req => raids.start(req.params.login)));
app.get('/api/trigger/raid-cancel', wrap(() => raids.cancel()));
app.put('/api/videos', wrap(req => {
  if (!isObj(req.body)) throw new Error('Datos inválidos.');
  cfg().videos = normalizeVideos({ ...cfg().videos, ...req.body });
  configChanged();
  videos.prune(); videos.changed();
  videosToMods();
  return cfg().videos;
}));
app.post('/api/videos/:action', wrap(req => videoAction(req.params.action, req.body || {}, 'Streamer')));
function videoAction(action, b, by) {
  switch (action) {
    case 'add': return videos.add(b.url, by);
    case 'skip': return videos.skip();
    case 'clear': return videos.clear();
    case 'remove': return videos.remove(String(b.id || ''));
    case 'ended': return videos.ended(String(b.id || ''));
    case 'error': return videos.failed(String(b.id || ''), String(b.text || ''));
    case 'duration': return videos.duration(String(b.id || ''), Number(b.seconds));
    case 'replay': return videos.replay(String(b.id || ''));
    case 'history-clear': return videos.clearHistory();
  }
  throw new Error('Acción inválida.');
}
app.get('/api/videos', wrap(() => videos.state()));
// Stream Deck: GET /api/trigger/video/skip · /api/trigger/video/clear
app.get('/api/trigger/video/:action', wrap(req => {
  if (!['skip', 'clear'].includes(req.params.action)) throw new Error('Acción inválida.');
  return videoAction(req.params.action, {}, 'Stream Deck');
}));
app.put('/api/shoutout', wrap(req => {
  if (!isObj(req.body)) throw new Error('Datos inválidos.');
  cfg().shoutout = normalizeShoutout({ ...cfg().shoutout, ...req.body });
  configChanged();
  return cfg().shoutout;
}));
// Shoutout a mano desde el panel (o Stream Deck: GET /api/trigger/shoutout/<canal>)
app.post('/api/shoutout', wrap(req => shoutout.run({ name: req.body?.name, platform: req.body?.platform === 'kick' ? 'kick' : 'twitch', by: 'Panel' })));
app.get('/api/trigger/shoutout/:name', wrap(req => shoutout.run({ name: req.params.name, platform: req.query.platform === 'kick' ? 'kick' : 'twitch', by: 'Stream Deck' })));
// Moderadores: poner videos desde su pantalla (si lo permites).
// Música desde la pantalla de moderadores: pedir, pausar, saltar, reordenar y quitar.
const isMusicMsg = m => m?.a === 'music';
function musicModAct(msg, remote, who) {
  if (remote && !cfg().chat.mods.music) throw new Error('El streamer no permite a los moderadores controlar la música.');
  const id = String(msg.id || '');
  switch (String(msg.action || '')) {
    case 'add': return music.add(msg.query, { user: who, platform: 'mod', roles: { mod: true } });
    case 'skip': return music.skip();
    case 'pause': return music.setPaused(true);
    case 'resume': return music.setPaused(false);
    case 'remove': return music.remove(id);
    case 'up': return music.move(id, -1);
    case 'down': return music.move(id, 1);
    case 'clear': return music.clear();
  }
  throw new Error('Acción inválida.');
}
function musicPayload() {
  const st = music.state();
  return { type: 'music', allowed: cfg().chat.mods.music !== false, state: { current: st.current, queue: st.queue, paused: st.paused, players: st.players } };
}
function musicToMods() {
  if (!modConns.size) return;
  const p = musicPayload();
  for (const conn of modConns.keys()) modRelay.send(conn, p);
}
const isVideoMsg = m => m?.a === 'video';
function videoModAct(msg, remote, who) {
  const v = cfg().videos;
  if (remote && !v.mods) throw new Error('El streamer no permite a los moderadores poner videos.');
  const action = String(msg.action || '');
  if (!['add', 'skip', 'remove', 'clear', 'replay'].includes(action)) throw new Error('Acción inválida.');
  return videoAction(action, { url: msg.url, id: msg.id }, who);
}
function videosPayload() {
  const v = cfg().videos;
  return { type: 'videos', allowed: v.mods && v.enabled, enabled: v.enabled, state: videos.state() };
}
function videosToMods() {
  if (!modConns.size) return;
  const p = videosPayload();
  for (const conn of modConns.keys()) modRelay.send(conn, p);
}

// ---- Lista de comandos (página Comandos y «!comandos») ----
// who: all = todo el chat · subs = subs, VIP y mods · mods = tú y tus moderadores
function commandCatalog() {
  const c = cfg(), out = [];
  const add = (group, page, cmd, desc, who, on) => out.push({ group, page, cmd, desc, who, on: !!on });
  const mu = c.music, chatOn = c.chat.enabled;
  add('Comandos', 'commands', c.chat.help.command, 'Lista de comandos que puede usar el chat', 'all', chatOn && c.chat.help.enabled);
  for (const x of c.chat.commands) add('Comandos propios', 'commands', x.command, x.response.slice(0, 90), x.who, chatOn && x.enabled);
  add('Música', 'music', `${mu.request} canción`, 'Pide una canción de YouTube', mu.who, chatOn && mu.enabled);
  add('Música', 'music', mu.skip, 'Salta la canción (o vota para saltarla)', 'all', chatOn && mu.enabled);
  add('Música', 'music', mu.queue, 'Muestra la cola de canciones', 'all', chatOn && mu.enabled);
  add('Música', 'music', mu.song, 'Dice qué canción suena', 'all', chatOn && mu.enabled);
  add('Música', 'music', mu.remove, 'Quita tu última canción pedida', 'all', chatOn && mu.enabled);
  add('Música', 'music', mu.pause, 'Pausa o reanuda la música', mu.pauseWho, chatOn && mu.enabled);
  add('Música', 'music', mu.resume, 'Reanuda la música', mu.pauseWho, chatOn && mu.enabled);
  add('Mascota', 'mascot', `${c.chat.mascot.command} gesto`, 'La mascota hace un gesto (baila, salta, ríe…)', 'all', chatOn && c.chat.mascot.enabled);
  const f = c.games.fight;
  add('Juegos', 'games', `${f.command} @nombre`, 'Reta a alguien (o a alguien al azar) a una pelea', 'all', chatOn && f.enabled && f.chatChallenge);
  add('Juegos', 'games', f.statsCommand, 'Tus victorias en las peleas', 'all', chatOn && f.enabled);
  const so = c.shoutout;
  add('Videos', 'videos', `${so.command} canal`, 'Shoutout con un clip al azar del canal', 'mods', chatOn && so.enabled);
  const d = c.games.dota2, dOn = chatOn && d.enabled && d.chat;
  add('Dota 2', 'dota2', d.kdaCommand, 'Asesinatos, muertes y asistencias de la partida', 'all', dOn);
  add('Dota 2', 'dota2', d.heroCommand, 'Con qué héroe juega', 'all', dOn);
  add('Dota 2', 'dota2', d.scoreCommand, 'Marcador de la partida', 'all', dOn);
  add('Dota 2', 'dota2', d.statsCommand, 'Resumen de la semana', 'all', dOn && d.stats);
  add('Dota 2', 'dota2', d.heroWheel.command, 'Ruleta de héroes', d.heroWheel.who, dOn);
  const st = c.stream;
  add('Directo', 'streaminfo', `${st.titleCommand} texto`, 'Cambia el título del directo', 'mods', chatOn && st.chatCommands);
  add('Directo', 'streaminfo', `${st.gameCommand} categoría`, 'Cambia la categoría del directo', 'mods', chatOn && st.chatCommands);
  add('Alertas', 'alerts', '!alertas pausa|sigue|saltar', 'Controla la cola de alertas', 'mods', chatOn && c.alerts.controlCommand);
  return out;
}
app.get('/api/commands/catalog', wrap(() => commandCatalog()));
// «!comandos»: los comandos que puede usar todo el mundo, en uno o dos mensajes (Twitch corta a 500 caracteres).
let helpAt = 0;
function helpCommand(command, args, m) {
  const h = cfg().chat.help;
  if (!h.enabled || command !== h.command) return false;
  const boss = m.roles?.broadcaster || m.roles?.mod;
  if (!boss && Date.now() - helpAt < h.cooldownSec * 1000) return true;
  helpAt = Date.now();
  const names = [...new Set(commandCatalog().filter(x => x.on && x.who === 'all' && x.cmd !== h.command).map(x => x.cmd.split(' ')[0]))];
  if (!names.length) { reply(m.platform, '📜 Ahora mismo no hay comandos para el chat.'); return true; }
  const msgs = [];
  let line = '📜 Comandos: ';
  for (const n of names) {
    if ((line + n).length > 440) { msgs.push(line.replace(/ · $/, '')); line = '📜 Más: '; }
    line += `${n} · `;
  }
  msgs.push(line.replace(/ · $/, '') + (h.extra ? ` — ${h.extra}` : ''));
  msgs.slice(0, 3).forEach((t, i) => setTimeout(() => reply(m.platform, t), i * 1200));
  return true;
}
// Letra de una canción de la cola (o la que suena): GET /api/music/lyrics?id=<id de la cola>
app.get('/api/music/lyrics', wrap(async req => {
  const s = music.state(), id = String(req.query.id || '');
  const song = id ? [s.current, ...s.queue].find(x => x?.id === id) : s.current;
  if (!song) return { found: false };
  return { id: song.id, ...(await lyricsFor({ videoId: song.videoId, title: song.title, author: song.author, duration: song.duration })) };
}));
const chatTts = new ChatTts({ cfg: () => cfg().chat.tts, tts, broadcast });
// ---- Metas (barras de donaciones o a mano) ----
const goals = new Goals({ cfg: () => cfg().goals, save: () => store.save(), broadcast });
app.put('/api/goals', wrap(req => {
  if (!Array.isArray(req.body?.items)) throw new Error('Datos inválidos.');
  goals.replaceAll(req.body.items);
  broadcast({ type: 'config', config: store.publicConfig() });
  return cfg().goals;
}));
function goalAction(id, action, n) {
  if (action === 'add') return goals.add(id, n, '');
  if (action === 'sub') return goals.add(id, -Math.abs(Number(n)), '');
  if (action === 'set') return goals.set(id, n);
  if (action === 'reset') return goals.reset(id);
  if (action === 'celebrate') { goals.celebrate(id); return goals.find(id); }
  if (action === 'show' || action === 'hide' || action === 'toggle') {
    const g = goals.find(id);
    if (!g) throw new Error('Esa meta no existe.');
    g.visible = action === 'toggle' ? !g.visible : action === 'show';
    goals.changed(null);
    return g;
  }
  throw new Error('Acción desconocida.');
}
app.post('/api/goals/:id/:action', wrap(req => goalAction(req.params.id, req.params.action, req.body?.n)));
// Stream Deck: /api/trigger/goal/<id>/add?n=5 (o sub, set, reset, show, hide, toggle, celebrate)
app.get('/api/trigger/goal/:id/:action', wrap(req => goalAction(req.params.id, req.params.action, req.query.n)));

// ---- Estado del directo (en directo, desde cuándo y categoría) ----
const streamStatus = new StreamStatus({ twitch, kickSlug: () => kick.slug || cfg().kick.channel || '', cfg: () => cfg().stream });
streamStatus.on('change', s => broadcast({ type: 'streamStatus', status: s }));
app.get('/api/stream', wrap(() => streamStatus.summary()));
app.put('/api/stream', wrap(req => {
  if (!isObj(req.body)) throw new Error('Datos inválidos.');
  cfg().stream = normalizeStream({ ...cfg().stream, ...req.body });
  configChanged();
  const s = streamStatus.summary();
  broadcast({ type: 'streamStatus', status: s });
  return s;
}));
app.post('/api/stream/refresh', wrap(async () => { await streamStatus.poll(); return streamStatus.summary(); }));

// ---- Título y categoría del directo (Twitch) ----
const streamInfo = new StreamInfo({
  twitch, kickAuth, cfg: () => cfg().stream, reply,
  changed: now => { broadcast({ type: 'streamInfo', info: now }); streamStatus.poll().catch(() => {}); }
});
app.get('/api/stream/info', wrap(async () => ({ info: await streamInfo.get(), problem: streamInfo.problem(), targets: streamInfo.targets() })));
app.put('/api/stream/info', wrap(req => streamInfo.apply(isObj(req.body) ? req.body : {})));
app.get('/api/stream/categories', wrap(req => streamInfo.search(req.query.q, req.query.platform === 'kick' ? 'kick' : 'twitch')));
app.put('/api/stream/presets', wrap(req => {
  const b = isObj(req.body) ? req.body : {};
  cfg().stream = normalizeStream({ ...cfg().stream, presets: Array.isArray(b.presets) ? b.presets : cfg().stream.presets,
    ...['chatCommands', 'titleCommand', 'gameCommand', 'targets'].reduce((o, k) => (k in b ? { ...o, [k]: b[k] } : o), {}) });
  configChanged();
  return cfg().stream;
}));
app.post('/api/stream/presets/:id/apply', wrap(req => streamInfo.applyPreset(req.params.id)));
// Stream Deck: GET /api/trigger/stream-preset/<id>
app.get('/api/trigger/stream-preset/:id', wrap(req => streamInfo.applyPreset(req.params.id)));

const games = new FightGame({
  live: () => ({ live: streamStatus.summary().live, forMs: streamStatus.liveForMs(), known: !!(twitch.auth?.userId || kick.slug || cfg().kick.channel) }),
  cfg: () => cfg().games.fight, chatCfg: () => cfg().chat, broadcast, reply, dataDir: DATA,
  twitchUsers: logins => twitch.users(logins)
});
const chatFeatures = new ChatFeatures({ cfg, broadcast, reply, music, tts: chatTts, games, isEcho: isBotEcho,
  // Contador de un comando propio ({count}): se guarda sin mandar la configuración entera a todos.
  setCommandCount(id, n) {
    const c = cfg().chat.commands.find(x => x.id === id);
    if (!c) return;
    c.count = n;
    store.save();
    broadcast({ type: 'commandCount', id, count: n });
  }
});
// Comandos de otros módulos (cada uno devuelve true si el comando era suyo).
chatFeatures.deps.handlers = [(c, a, m) => streamInfo.onCommand(c, a, m), alertsChatCommand, (c, a, m) => shoutout.onCommand(c, a, m), helpCommand];
music.on('state', st => { broadcast({ type: 'music', state: st }); musicToMods(); });
music.on('notice', text => broadcast({ type: 'musicNotice', text }));
twitchChat.on('status', s => broadcast({ type: 'chatStatus', status: s }));
twitchChat.on('message', m => chatFeatures.onMessage(m));
kick.on('chat', m => chatFeatures.onMessage(m));

function connectTwitchChat() {
  const c = cfg();
  const channel = c.chat.twitchChannel || c.twitch.auth?.login || '';
  if (!c.chat.enabled || !channel) { twitchChat.disconnect(); return; }
  const auth = c.twitch.auth && c.twitch.auth.login === channel ? c.twitch.auth : null;
  try { twitchChat.connect(channel, auth); } catch (e) { console.warn('[chat]', e.message); }
}
app.put('/api/chat', wrap(req => {
  if (!isObj(req.body)) throw new Error('Datos inválidos.');
  const prev = cfg().chat;
  // Los moderadores y la sala se cambian solo con /api/mods.
  cfg().chat = normalizeChat({ ...prev, ...req.body, mods: prev.mods, commands: prev.commands }); // los comandos van por /api/commands
  configChanged();
  if (prev.twitchChannel !== cfg().chat.twitchChannel || prev.enabled !== cfg().chat.enabled) connectTwitchChat();
  return cfg().chat;
}));
// Comandos propios del chat. Los contadores ({count}) se conservan salvo que se pida otro valor con setCount.
app.put('/api/commands', wrap(req => {
  if (!Array.isArray(req.body?.commands)) throw new Error('Datos inválidos.');
  const prev = new Map(cfg().chat.commands.map(c => [c.id, c]));
  cfg().chat.commands = normalizeCommands(req.body.commands.map(c => ({ ...c, count: Number.isFinite(c?.setCount) ? c.setCount : prev.get(c?.id)?.count ?? 0 })));
  configChanged();
  return cfg().chat.commands;
}));
app.post('/api/chat/reconnect', wrap(() => connectTwitchChat()));
// Probar las funciones del chat sin tener a nadie escribiendo.
app.post('/api/chat/test', wrap(req => {
  const text = String(req.body?.text || '').slice(0, 300);
  const emote = { t: 'emote', name: 'Kappa', url: 'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/3.0' };
  const parts = [];
  for (const w of text.split(/(\s+)/)) parts.push(w === 'Kappa' ? emote : { t: 'text', v: w });
  chatFeatures.onMessage({ id: uid(), platform: req.body?.platform === 'kick' ? 'kick' : 'twitch', user: String(req.body?.user || 'Espectador_Prueba').slice(0, 25), color: '#9b8cff', text, parts, roles: { broadcaster: true, mod: false, vip: false, sub: true } });
}));

// ---- Voz del chat (TTS) y mascota ----
const ttsPlayers = () => broadcast({ type: 'chatTtsPlayers', n: chatTts.players });
app.post('/api/chat-tts/:action', wrap(req => {
  const a = req.params.action;
  if (a === 'skip') return chatTts.skip();
  if (a === 'clear') return chatTts.clear();
  if (a === 'test') {
    // Mensaje de prueba por el mismo camino que el chat (se oye en las fuentes /tts.html abiertas).
    const c = cfg().chat.tts;
    const text = String(req.body?.text || '¡Hola! Así suena la voz del chat.').slice(0, 300);
    const msg = c.readNames ? c.template.replaceAll('{user}', 'Espectador').replaceAll('{message}', text).replaceAll('{platform}', 'Twitch') : text;
    return chatTts.enqueue({ text: msg, user: 'Espectador', platform: 'twitch', color: '#9b8cff', test: true });
  }
  throw new Error('Acción inválida.');
}));
// Comentario fijado: el globo de texto de la mascota muestra solo esto (no cada mensaje del chat).
let pinned = null; // { parts: [{ t: 'text', v } | { t: 'emote', name, url }], user, color, platform, at }
const cleanParts = parts => (Array.isArray(parts) ? parts : []).slice(0, 80).map(p => (
  p?.t === 'emote' && (String(p.url || '').startsWith('https://') || String(p.url || '').startsWith('data:image/svg+xml,'))
    ? { t: 'emote', name: String(p.name || '').slice(0, 60), url: String(p.url).slice(0, 2000) }
    : { t: 'text', v: String(p?.v ?? '').slice(0, 300) }
)).filter(p => p.t === 'emote' || p.v);
app.post('/api/pin', wrap(req => {
  const b = req.body || {};
  const parts = b.parts ? cleanParts(b.parts) : cleanParts([{ t: 'text', v: String(b.text || '').trim().slice(0, 300) }]);
  if (!parts.length) throw new Error('Escribe el comentario que quieres fijar.');
  pinned = { parts, user: String(b.user || '').slice(0, 40), color: /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : '', platform: ['twitch', 'kick'].includes(b.platform) ? b.platform : '', at: Date.now() };
  broadcast({ type: 'pinned', pinned });
  return pinned;
}));
app.delete('/api/pin', wrap(() => { pinned = null; broadcast({ type: 'pinned', pinned }); }));
// ---- Juegos: peleas ----
app.put('/api/games', wrap(req => {
  if (!isObj(req.body)) throw new Error('Datos inválidos.');
  const token = cfg().games.dota2.token; // el panel no lo conoce: no se puede perder al guardar
  const wasOn = cfg().games.dota2.enabled;
  cfg().games = normalizeGames({ ...cfg().games, ...req.body });
  cfg().games.dota2.token = token;
  if (wasOn && !cfg().games.dota2.enabled) dotaReact.on('stop');
  if (!cfg().games.l4d2.enabled) l4d2React.on('stop');
  l4d2Refresh().catch(() => {});
  configChanged();
  return store.publicConfig().games;
}));
app.get('/api/games/ranking', wrap(() => ({ ranking: games.ranking(50), total: Object.keys(games.stats.users).length })));
app.post('/api/games/fight', wrap(req => {
  const r = games.test(req.body?.a, req.body?.b);
  if (!r) throw new Error('Ya hay demasiadas peleas en cola.');
  return r;
}));
app.delete('/api/games/stats', wrap(() => games.resetStats()));

// ---- Juegos: Dota 2 (Game State Integration) ----
// Dota 2 envía el estado de la partida a POST /gsi/dota2 (ver src/gsi/dota2.js).
if (!cfg().games.dota2.token) { cfg().games.dota2.token = crypto.randomBytes(16).toString('hex'); store.save(); }
const dotaOpts = () => ({ port: PORT, token: cfg().games.dota2.token });
const dota = new Dota2Gsi({ token: () => cfg().games.dota2.token });
const dotaReact = new Dota2Reactions({
  cfg: () => cfg().games.dota2,
  setExpression,
  getExpression: id => expressions.get(id) || null
});
for (const ev of ['death', 'respawn', 'kill', 'matchStart', 'matchEnd']) {
  dota.on(ev, data => {
    dotaReact.on(ev, data);
    broadcast({ type: 'dota2Event', event: ev, data });
  });
}
const dotaFx = new Dota2Features({
  cfg: () => cfg().games.dota2, gsi: dota, pushAlert, reply, goals, twitch, broadcast,
  statsFile: path.join(DATA, 'dota2-matches.json'),
  fireThrow: id => fireThrow(findThrow(id), { user: 'Dota 2', platform: '' }),
  wheelSpin: (id, custom, onResult) => (custom ? wheelSpin(null, custom, onResult) : wheelAction('spin', id))
});
// ---- Juegos: Left 4 Dead 2 (script del juego que escribe un archivo; ver src/gsi/l4d2.js) ----
const l4d2 = new L4d2Watcher();
const l4d2React = new L4d2Reactions({ cfg: () => cfg().games.l4d2, setExpression, getExpression: id => expressions.get(id) || null });
let l4d2SetupCache = null;
async function l4d2Refresh(force = false) {
  if (!l4d2SetupCache || force) l4d2SetupCache = await l4d2Setup();
  l4d2.watch(cfg().games.l4d2.enabled ? l4d2SetupCache.eventFile : '');
  return l4d2SetupCache;
}
l4d2Refresh().catch(e => console.warn('[l4d2]', e.message));
function l4d2Event(key, test = false) {
  if (!cfg().games.l4d2.enabled) return;
  l4d2React.on(key);
  broadcast({ type: 'l4d2Event', key, test, at: Date.now() });
  gameActiveChanged();
}
l4d2.on('event', key => l4d2Event(key));
l4d2.on('hello', () => { broadcast({ type: 'l4d2Hello', at: Date.now() }); gameActiveChanged(); });
const l4d2Info = () => ({ setup: l4d2SetupCache, active: l4d2.active(), lastAt: l4d2.lastAt, watching: !!l4d2.timer });
app.get('/api/l4d2', wrap(async req => { await l4d2Refresh(!!req.query.refresh); return { ...l4d2Info(), script: L4D2_SCRIPT }; }));
app.post('/api/l4d2/install', wrap(async () => { l4d2SetupCache = await installL4d2(); await l4d2Refresh(); return l4d2Info(); }));
app.post('/api/l4d2/uninstall', wrap(async () => { l4d2SetupCache = await uninstallL4d2(); await l4d2Refresh(); return l4d2Info(); }));
app.post('/api/l4d2/simulate', wrap(req => {
  const key = String(req.body?.event || '');
  if (!cfg().games.l4d2.enabled) throw new Error('Activa primero Left 4 Dead 2.');
  if (key === 'reset') { l4d2React.on('stop'); broadcast({ type: 'l4d2Event', key: 'stop', test: true }); return; }
  if (!cfg().games.l4d2.events[key]) throw new Error('Evento desconocido.');
  l4d2Event(key, true);
}));

gameActive = () => {
  const s = dota.status;
  return (cfg().games.dota2.enabled && s.receiving && s.inMatch && !s.spectating) || l4d2.active();
};
// Partidas guardadas (estadísticas) y ruleta de héroes.
app.get('/api/dota2/matches', wrap(() => ({ matches: dotaFx.matches })));
app.delete('/api/dota2/matches/:at', wrap(req => dotaFx.removeMatch(req.params.at)));
app.post('/api/dota2/hero-wheel', wrap(() => dotaFx.heroWheel()));
// Stream Deck: GET /api/trigger/dota2/hero-wheel
app.get('/api/trigger/dota2/hero-wheel', wrap(() => dotaFx.heroWheel()));
chatFeatures.deps.dota = dotaFx;
games.deps.paused = () => dotaFx.playing(); // sin peleas automáticas mientras juegas
let dotaPlaying = false, lastGameActive = false;
const gameActiveChanged = () => {
  const now = gameActive();
  if (now !== lastGameActive) { lastGameActive = now; broadcast({ type: 'alertsState', state: alertsState() }); }
};
dota.on('status', s => {
  broadcast({ type: 'dota2Status', status: s });
  gameActiveChanged();
  if (dotaFx.playing() !== dotaPlaying) { dotaPlaying = !dotaPlaying; broadcast({ type: 'dota2Playing', playing: dotaPlaying }); }
  if (!s.receiving) dotaReact.on('stop'); // Dota cerrado: no dejar al avatar «muerto»
});
// Dota no manda Origin ni siempre Content-Type: aceptamos cualquier cuerpo JSON y respondemos al momento.
app.post('/gsi/dota2', express.json({ type: () => true, limit: '1mb' }), (req, res) => {
  const ok = dota.handle(req.body);
  res.status(ok ? 200 : 401).end();
});
let dotaSetupCache = null;
app.get('/api/dota2', wrap(async req => {
  if (!dotaSetupCache || req.query.refresh) dotaSetupCache = await dota2Setup(dotaOpts());
  return { status: dota.status, setup: dotaSetupCache, cfgText: dota2CfgText(dotaOpts()), prediction: dotaFx.predictionStatus, predictionProblem: dotaFx.canPredict() };
}));
app.post('/api/dota2/install', wrap(async () => (dotaSetupCache = await installDota2Cfg(dotaOpts()))));
// Simular eventos desde el panel, sin abrir Dota.
app.post('/api/dota2/simulate', wrap(req => {
  const ev = String(req.body?.event || '');
  const end = win => ({ win, kills: 12, deaths: 3, assists: 9, clock: 2300, hero: dota.status.hero || 'Juggernaut', heroId: dota.status.heroId || 'npc_dota_hero_juggernaut', gpm: 640, xpm: 710, lastHits: 280 });
  const map = { death: ['death', {}], respawn: ['respawn', {}], kill: ['kill', { multi: 1, count: 1 }], multikill: ['kill', { multi: 3, count: 1 }], win: ['matchEnd', end(true)], lose: ['matchEnd', end(false)], reset: ['stop', {}] };
  if (!map[ev]) throw new Error('Evento desconocido.');
  if (!cfg().games.dota2.enabled) throw new Error('Activa primero Dota 2.');
  dotaReact.on(...map[ev]);
  // Lo demás (alertas, metas, lanzamiento, ruleta, aviso en el chat) pasa igual que en una partida;
  // la predicción no: con una prueba no se toca nada en Twitch.
  dotaFx.testing = true;
  const pred = dotaFx.prediction; dotaFx.prediction = null;
  try {
    if (ev === 'death') dotaFx.onDeath();
    else if (ev === 'kill' || ev === 'multikill') dotaFx.onKill(map[ev][1]);
    else if (ev === 'win' || ev === 'lose') dotaFx.onMatchEnd(map[ev][1]);
  } finally { dotaFx.testing = false; dotaFx.prediction = pred; }
}));
// Predicción a mano (por si la partida empezó antes de activar la opción) y cancelarla.
app.post('/api/dota2/prediction/:action', wrap(async req => {
  const a = req.params.action;
  if (a === 'open') await dotaFx.openPrediction();
  else if (a === 'cancel') await dotaFx.cancelPrediction('Cancelada desde el panel');
  else throw new Error('Acción inválida.');
  return dotaFx.predictionStatus;
}));

// ---- Repeticiones (búfer de repetición de OBS) ----
const replay = new ReplayDirector({ obs, cfg: () => cfg().replay, broadcast });
const playReplay = opts => replay.play(opts).catch(e => { console.warn('[repetición]', e.message); throw e; });
app.get('/api/replay', wrap(async req => {
  const base = { status: replay.status, obs: obs.status.state === 'connected' };
  if (!base.obs) return base;
  try { return { ...base, ...(await replay.info(req.query.scene ?? undefined)) }; } catch (e) { return { ...base, error: e.message }; }
}));
app.put('/api/replay', wrap(req => {
  if (!isObj(req.body)) throw new Error('Datos inválidos.');
  cfg().replay = normalizeReplay({ ...cfg().replay, ...req.body });
  configChanged();
  return cfg().replay;
}));
app.post('/api/replay/buffer', wrap(async () => { await replay.startBuffer(); }));
app.post('/api/replay/play', wrap(async req => { await playReplay({ reason: String(req.body?.reason || '').slice(0, 60) }); }));
app.post('/api/replay/stop', wrap(() => replay.stop()));
// GET /api/trigger/replay (Stream Deck, macros…). ?reason=texto debajo de «REPETICIÓN».
app.get('/api/trigger/replay', wrap(async req => { await playReplay({ reason: String(req.query.reason || '').slice(0, 60), delaySec: 0 }); }));
// Jugadas de Dota 2 que piden repetición sola.
// Se espera saveDelaySec antes de guardar; si en ese rato llega otra jugada (de Triple a Ultra Kill),
// se vuelve a esperar y gana el texto de la última, así la repetición incluye la racha entera.
let dotaReplayTimer = null;
const dotaReplay = reason => {
  if (obs.status.state !== 'connected' || replay.busy || !cfg().replay.gameSource) return;
  clearTimeout(dotaReplayTimer);
  dotaReplayTimer = setTimeout(() => {
    dotaReplayTimer = null;
    replay.play({ reason }).catch(e => console.warn('[repetición]', e.message));
  }, cfg().replay.saveDelaySec * 1000);
};
const MULTI_NAMES = { 2: 'Double Kill', 3: 'Triple Kill', 4: 'Ultra Kill', 5: 'Rampage' };
dota.on('kill', d => {
  const r = cfg().replay.dota;
  if (cfg().games.dota2.enabled && r.multikill && (d.multi || 1) >= r.minMulti) dotaReplay(`${MULTI_NAMES[Math.min(d.multi, 5)]} · ${dota.status.hero}`);
});
dota.on('firstBlood', () => { if (cfg().games.dota2.enabled && cfg().replay.dota.firstBlood) dotaReplay(`First Blood · ${dota.status.hero}`); });
dota.on('roshan', d => { if (cfg().games.dota2.enabled && cfg().replay.dota.roshan && d.ours) dotaReplay('Roshan'); });

// Gestos de la mascota desde el panel.
app.post('/api/mascot/gesture', wrap(req => {
  const g = MASCOT_GESTURES.find(x => x.id === req.body?.gesture);
  if (!g) throw new Error('Gesto desconocido.');
  broadcast({ type: 'mascot', gesture: g.id });
}));

// ---- Pantalla de moderadores (chat-overlay) ----
// Solo el streamer (desde este PC) y las personas con enlace de moderador pueden escribir o poner stickers.
const board = new Board({ cfg: () => cfg().chat, uploads: UPLOADS, emotes: () => chatFeatures.recentEmotes });
const modRelay = new ModRelay();
const modConns = new Map(); // conexión del receptor -> { modId, name, sent: Set(urls ya enviadas como miniatura) }
const newToken = () => crypto.randomBytes(16).toString('hex');
if (!cfg().chat.mods.room) { cfg().chat.mods.room = newToken(); store.save(); }

function sameToken(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}
function boardInfo(name) {
  return {
    type: 'boardInfo', name,
    stickers: cfg().chat.board.stickers,
    emotes: [...chatFeatures.recentEmotes].slice(-40).reverse().map(([n, url]) => ({ name: n, url })),
    duration: cfg().chat.board.duration
  };
}
// Los moderadores de fuera no pueden abrir /uploads de este PC: se les manda una copia de cada imagen una vez.
function sendThumbs(conn, s, urls) {
  for (const url of urls) {
    if (s.sent.has(url) || !/^\/(uploads|samples)\//.test(url)) continue;
    s.sent.add(url);
    try {
      const base = url.startsWith('/uploads/') ? UPLOADS : path.join(ROOT, 'public', 'samples');
      const file = path.resolve(base, url.replace(/^\/(uploads|samples)\//, ''));
      if (!file.startsWith(base + path.sep)) continue;
      const st = fs.statSync(file);
      if (st.size > 700 * 1024) continue; // por el receptor caben mensajes de hasta 1 MiB
      const ext = path.extname(file).slice(1).toLowerCase();
      const mime = { svg: 'image/svg+xml', jpg: 'image/jpeg', jpeg: 'image/jpeg' }[ext] || `image/${ext}`;
      modRelay.send(conn, { type: 'thumb', url, data: `data:${mime};base64,${fs.readFileSync(file).toString('base64')}` });
    } catch { /* archivo borrado */ }
  }
}
function sendBoardRemote(conn, s) {
  sendThumbs(conn, s, board.items.filter(i => i.url).map(i => i.url));
  modRelay.send(conn, { type: 'board', items: board.items });
}
function modsOnline() {
  broadcast({ type: 'modsOnline', names: [...new Set([...modConns.values()].map(c => c.name))] });
}
board.on('change', items => {
  broadcast({ type: 'board', items });
  for (const [conn, st] of modConns) sendBoardRemote(conn, st);
});
modRelay.on('status', s => broadcast({ type: 'modRelayStatus', status: s }));
modRelay.on('message', async (conn, msg) => {
  if (msg.a === 'leave') { if (modConns.delete(conn)) modsOnline(); return; }
  if (msg.a === 'join') return;
  const user = cfg().chat.mods.users.find(u => sameToken(u.token, msg.t));
  if (!user) {
    modRelay.send(conn, { type: 'denied' });
    if (modConns.delete(conn)) modsOnline();
    return;
  }
  let st = modConns.get(conn);
  if (!st || st.modId !== user.id || st.token !== user.token) {
    st = { modId: user.id, token: user.token, name: user.name, sent: new Set() };
    modConns.set(conn, st);
    modsOnline();
  }
  if (msg.a === 'hello') {
    const info = boardInfo(user.name);
    sendThumbs(conn, st, info.stickers.map(x => x.url));
    modRelay.send(conn, info);
    sendBoardRemote(conn, st);
    modRelay.send(conn, wheelsPayload());
    modRelay.send(conn, videosPayload());
    modRelay.send(conn, musicPayload());
    return;
  }
  try {
    if (isWheelMsg(msg)) wheelModAct(msg, true, user.name);
    else if (isVideoMsg(msg)) await videoModAct(msg, true, user.name);
    else if (isMusicMsg(msg)) await musicModAct(msg, true, user.name);
    else board.act(msg, user.name);
    modRelay.send(conn, { type: 'ok', ref: msg.ref });
  } catch (e) {
    modRelay.send(conn, { type: 'error', ref: msg.ref, text: e.message });
  }
});
function connectModRelay() {
  const k = cfg().kick;
  if (k.relayUrl && k.relayKey) modRelay.connect({ url: k.relayUrl, key: k.relayKey, room: cfg().chat.mods.room });
  else modRelay.disconnect();
}
// Quitar a alguien o cambiar su enlace lo desconecta al momento.
function dropRevoked() {
  const valid = new Set(cfg().chat.mods.users.map(u => `${u.id}:${u.token}`));
  for (const [conn, st] of [...modConns]) {
    if (!valid.has(`${st.modId}:${st.token}`)) { modRelay.send(conn, { type: 'denied' }); modConns.delete(conn); }
  }
  modsOnline();
}
app.post('/api/mods', wrap(req => {
  const name = String(req.body?.name || '').trim().slice(0, 40);
  if (!name) throw new Error('Escribe el nombre del moderador.');
  const users = cfg().chat.mods.users;
  if (users.length >= 50) throw new Error('Máximo 50 moderadores.');
  const u = { id: uid(), name, token: newToken() };
  users.push(u);
  configChanged();
  return u;
}));
// Permisos de los moderadores con enlace.
app.put('/api/mods/settings', wrap(req => {
  const m = cfg().chat.mods;
  if (typeof req.body?.wheels === 'boolean') m.wheels = req.body.wheels;
  if (typeof req.body?.music === 'boolean') m.music = req.body.music;
  configChanged();
  wheelsToMods();
  musicToMods();
  return { wheels: m.wheels, music: m.music };
}));
app.post('/api/mods/:id/reset', wrap(req => {
  const u = cfg().chat.mods.users.find(x => x.id === req.params.id);
  if (!u) throw new Error('Ese moderador no existe.');
  u.token = newToken();
  configChanged();
  dropRevoked();
  return u;
}));
app.delete('/api/mods/:id', wrap(req => {
  cfg().chat.mods.users = cfg().chat.mods.users.filter(x => x.id !== req.params.id);
  configChanged();
  dropRevoked();
}));
app.get('/api/board/info', wrap(() => boardInfo('Streamer')));
app.post('/api/board', wrap(req => (isWheelMsg(req.body) ? wheelModAct(req.body, false) : isVideoMsg(req.body) ? videoModAct(req.body, false, 'Streamer')
  : isMusicMsg(req.body) ? musicModAct(req.body, false, 'Streamer') : board.act(req.body, 'Streamer'))));

// ---- Música ----
app.put('/api/music', wrap(req => {
  if (!isObj(req.body)) throw new Error('Datos inválidos.');
  cfg().music = normalizeMusic({ ...cfg().music, ...req.body });
  configChanged();
  music.changed();
  return cfg().music;
}));
app.post('/api/music/:action', wrap(async req => {
  const b = req.body || {};
  switch (req.params.action) {
    case 'add': return music.add(b.query);
    case 'skip': return music.skip();
    case 'pause': return music.setPaused(true);
    case 'resume': return music.setPaused(false);
    case 'clear': return music.clear();
    case 'remove': return music.remove(String(b.id));
    case 'up': return music.move(String(b.id), -1);
    case 'down': return music.move(String(b.id), 1);
    case 'ended': return music.ended(String(b.id));
    case 'error': return music.failed(String(b.id), Number(b.code));
    case 'duration': return music.duration(String(b.id), Number(b.seconds));
    default: throw new Error('Acción inválida.');
  }
}));

// ---- Versión y actualizaciones ----
const REPO = 'Erick-ZavS/pngtuber-studio';
let latest = { version: '', checkedAt: 0 };
const newer = (a, b) => {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
};
// Instalar la última versión desde GitHub y reiniciar.
let updating = false;
app.get('/api/update/changes', wrap(async () => {
  const r = await fetch(`https://api.github.com/repos/${REPO}/commits?per_page=8`, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(6000) });
  if (!r.ok) return { commits: [] };
  const list = await r.json();
  return { commits: list.map(c => ({ title: String(c.commit?.message || '').split('\n')[0], date: c.commit?.author?.date })) };
}));
app.post('/api/update', wrap(async () => {
  if (updating) throw new Error('Ya se está actualizando.');
  updating = true;
  const progress = text => broadcast({ type: 'updateProgress', text });
  try {
    const version = await updateApp({ root: ROOT, repo: REPO, progress });
    progress(`Listo: versión ${version}. Reiniciando…`);
    setTimeout(restartApp, 600);
    return { version };
  } catch (e) {
    broadcast({ type: 'updateProgress', text: e.message, error: true });
    throw e;
  } finally { updating = false; }
}));
function restartApp({ keepFiles = false } = {}) {
  // Tras importar una copia no se guarda la configuración en memoria (pisaría la importada).
  if (!keepFiles) store.flush(); else clearTimeout(store.timer);
  console.log('\n  Onda Studio se reinició en una ventana nueva. Ya puedes cerrar esta ventana.\n');
  twitch.disconnect(); kick.disconnect(); kickRelay.disconnect(); twitchChat.disconnect(); modRelay.disconnect();
  server.close();
  for (const c of wss.clients) c.terminate();
  relaunch(ROOT);
  setTimeout(() => process.exit(0), 400);
}

// ---- Copia de seguridad (pasar a otro PC) ----
// GET /api/backup/export?secrets=0 → .zip sin sesiones ni contraseñas
app.get('/api/backup/export', (req, res) => {
  try {
    store.flush();
    const zip = exportBackup(DATA, { config: store.config, secrets: req.query.secrets !== '0', version: VERSION });
    const day = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="onda-studio-copia-${day}.zip"`);
    res.end(zip);
  } catch (e) { res.status(500).json({ error: e.message }); }
});
const backupUpload = multer({
  dest: path.join(os.tmpdir(), 'onda-backup-upload'),
  limits: { fileSize: 1024 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, /\.zip$/i.test(file.originalname))
});
let importing = false;
app.post('/api/backup/import', backupUpload.single('file'), wrap(async req => {
  if (!req.file) throw new Error('Elige el .zip que exportaste desde Onda Studio.');
  if (importing) throw new Error('Ya se está importando una copia.');
  importing = true;
  try {
    const r = await importBackup(DATA, req.file.path, { currentConfig: store.config });
    // Desde aquí no se vuelve a escribir la configuración vieja encima de la importada.
    clearTimeout(store.timer);
    store.save = () => {}; store.flush = () => {};
    broadcast({ type: 'updateProgress', text: 'Copia importada. Reiniciando Onda Studio…' });
    setTimeout(() => restartApp({ keepFiles: true }), 800);
    return r;
  } finally {
    importing = false;
    fs.rm(req.file.path, { force: true }, () => {});
  }
}));

// Abre la carpeta de datos en el explorador de archivos (solo la de esta app, sin parámetros).
app.post('/api/data/open', wrap(() => {
  const cmd = process.platform === 'win32' ? 'explorer' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  spawn(cmd, [DATA], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
}));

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
    url: `https://github.com/${REPO}`,
    dataDir: DATA
  };
}));

// ---- Features (features/<nombre>/server.js) ----
// Se registran al final, cuando ya existe todo lo que pueden necesitar.
const featureHooks = registerFeatures(features, {
  app, wrap, upload, cfg, configChanged, broadcast,
  obs, twitch, kick, twitchChat, chatFeatures, discord, store,
  helpers: configHelpers, dataDir: DATA, baseUrl: BASE_URL
});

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
    kickAuthStatus: kickAuth.publicStatus(),
    alertHistory,
    alertsPaused,
    overlaysHidden,
    throwTarget: autoThrowTarget() || '',
    raids: raids.publicStatus(),
    alertsState: alertsState(),
    chatStatus: twitchChat.status,
    streamStatus: streamStatus.summary(),
    chatLog: chatFeatures.log.slice(-30),
    music: music.state(),
    videos: videos.state(),
    board: board.items,
    pinned,
    ttsPlayers: chatTts.players,
    wheel: wheelLive,
    timer: timerLive,
    now: Date.now(),
    dota2Status: dota.status,
    dota2Playing: dotaPlaying,
    dota2Prediction: dotaFx.predictionStatus,
    l4d2: l4d2Info(),
    replayStatus: replay.status,
    modRelayStatus: modRelay.status,
    modsOnline: [...new Set([...modConns.values()].map(c => c.name))],
    ttsAvailable: tts.available,
    version: VERSION,
    ...featureHooks.snapshot()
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
  ws.on('close', () => { if (ws.presence) { ws.presence = null; announceThrowTarget(); } });
  // Las páginas /music.html cuentan como reproductores (el panel avisa si no hay ninguno o hay varios).
  const isPlayer = new URL(req.url, 'http://x').searchParams.get('role') === 'music';
  if (isPlayer) {
    music.players++;
    music.changed();
    ws.on('close', () => { music.players--; music.changed(); });
  }
  // Las páginas /tts.html (voz del chat) también cuentan.
  if (new URL(req.url, 'http://x').searchParams.get('role') === 'tts') {
    chatTts.players++;
    ttsPlayers();
    ws.on('close', () => { chatTts.players--; ttsPlayers(); setState('tts', { speaking: false, shouting: false, level: 0 }); });
  }
  ws.on('message', raw => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (msg.type === 'musicProgress' && isPlayer) {
      // El reproductor informa por dónde va la canción (para las tarjetas «sonando ahora» sin audio).
      broadcast({ type: 'musicProgress', id: String(msg.id || ''), t: Number(msg.t) || 0, d: Number(msg.d) || 0 });
    } else if (msg.type === 'level' && typeof msg.source === 'string') {
      const patch = { speaking: !!msg.speaking, shouting: !!msg.shouting && !!msg.speaking, level: Math.max(0, Math.min(1, Number(msg.level) || 0)) };
      if (typeof msg.muted === 'boolean') patch.muted = msg.muted;
      setState(msg.source, patch);
    } else if (msg.type === 'expression') {
      try { setExpression(msg.avatarId, msg.expressionId); } catch { /* avatar inexistente */ }
    } else if (msg.type === 'presence' && Array.isArray(msg.avatars)) {
      const prev = ws.presence;
      const active = typeof msg.active === 'boolean' ? msg.active : null;
      // «at»: cuándo pasó a estar al aire (o se conectó), para preferir la última escena que se puso.
      ws.presence = { avatars: msg.avatars.slice(0, 40).map(String), active, at: prev && prev.active === active ? prev.at : Date.now() };
      announceThrowTarget();
    }
  });
});

// ---- Eventos de Discord / OBS -> navegadores ----
discord.on('status', s => broadcast({ type: 'discordStatus', status: { ...s, invite: discord.inviteUrl() } }));
discord.on('members', m => { discordMembers = m; broadcast({ type: 'discordMembers', members: m }); });
// Gritos en Discord: el bot mide lo fuerte que habla cada persona (si no puede, solo sabe quién habla).
const dcShout = new Map(); // userId -> hasta cuándo sigue «gritando» (ms)
discord.on('speaking', (id, speaking) => {
  if (!speaking) dcShout.delete(id);
  setState(`discord:${id}`, speaking ? { speaking, level: states.get(`discord:${id}`)?.level || 0.6 } : { speaking, shouting: false, level: 0 });
});
discord.on('level', (id, norm) => {
  const d = cfg().discord, now = Date.now();
  const thr = Math.min(1, Math.max(0.3, Number(d.shoutThreshold) || 0.8));
  if (d.shout !== false && norm >= thr) dcShout.set(id, now + Math.min(1500, Math.max(100, Number(d.shoutHoldMs) || 400)));
  const shouting = (dcShout.get(id) || 0) > now;
  // Misma escala que el micrófono: 0.2 al hablar bajito, 1 al hablar fuerte.
  const level = Math.round((0.2 + 0.8 * Math.min(1, Math.max(0, (norm - 0.35) / 0.55))) * 100) / 100;
  const prev = states.get(`discord:${id}`);
  if (prev && prev.shouting === shouting && Math.abs(prev.level - level) < 0.04) return; // sin cambios visibles
  setState(`discord:${id}`, { speaking: true, shouting, level });
});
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
  connectTwitchChat();
  connectModRelay();
  featureHooks.start();
  if (cfg().kick.autoConnect && cfg().kick.channel) kick.connect(cfg().kick.channel).catch(e => console.warn('[kick]', e.message)).finally(connectKickRelay);
});

let listenRetries = 0;
server.on('error', err => {
  // Tras una actualización, la copia anterior puede tardar un momento en liberar el puerto.
  if (err.code === 'EADDRINUSE' && process.env.ONDA_RESTARTED && listenRetries++ < 20) {
    setTimeout(() => server.listen(PORT, HOST), 500);
    return;
  }
  if (err.code === 'EADDRINUSE') console.error(`El puerto ${PORT} ya está en uso. ¿Ya hay otra copia abierta?`);
  else console.error(err);
  process.exit(1);
});

const shutdown = async () => {
  featureHooks.stop();
  store.flush();
  await discord.logout().catch(() => {});
  twitch.disconnect();
  kick.disconnect();
  kickRelay.disconnect();
  twitchChat.disconnect();
  modRelay.disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
