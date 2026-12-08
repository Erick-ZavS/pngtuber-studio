// Onda Studio (PNGTuber) — versión en internet (varios usuarios, login con Discord, bot compartido).
// Configuración por variables de entorno o archivo .env (ver .env.example).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { WebSocketServer } from 'ws';
import { UserStore } from './src/users.js';
import { Auth } from './src/auth.js';
import { DiscordHub } from './src/discord-hub.js';
import { newAvatar, normalizeAvatar, uid, isObj, newScene, normalizeScene } from './public/shared/defaults.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* sin .env: se usan las variables del sistema */ }

const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const env = process.env;
const PORT = Number(env.PORT) || 7480;
const PUBLIC_URL = (env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const DATA = path.resolve(env.DATA_DIR || path.join(ROOT, 'data-cloud'));
const UPLOADS = path.join(DATA, 'uploads');
const ALLOWED = (env.ALLOWED_USERS || '').split(',').map(s => s.trim()).filter(Boolean);
const DEV_LOGIN = env.DEV_LOGIN === '1' && /^http:\/\/(localhost|127\.0\.0\.1)/.test(PUBLIC_URL);
const MAX_FILES = Number(env.MAX_FILES_PER_USER) || 60;
const MAX_FILE_MB = Number(env.MAX_FILE_MB) || 5;

if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 24) {
  console.error('Falta SESSION_SECRET (mínimo 24 caracteres) en .env');
  process.exit(1);
}
if (!DEV_LOGIN && (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET)) {
  console.error('Faltan DISCORD_CLIENT_ID y DISCORD_CLIENT_SECRET en .env');
  process.exit(1);
}
fs.mkdirSync(UPLOADS, { recursive: true });

const users = new UserStore(DATA);
const auth = new Auth({ secret: env.SESSION_SECRET, clientId: env.DISCORD_CLIENT_ID, clientSecret: env.DISCORD_CLIENT_SECRET, publicUrl: PUBLIC_URL });
const hub = new DiscordHub();
let hubError = '';

// ---------------- salas en tiempo real ----------------
// Cada usuario tiene su sala: su panel y sus overlays.
const rooms = new Map(); // userId -> { sockets:Set, states:Map, exprs:Map }
const guildStates = new Map(); // guildId -> Map('discord:<id>' -> state)

const room = id => {
  if (!rooms.has(id)) rooms.set(id, { sockets: new Set(), states: new Map(), exprs: new Map() });
  return rooms.get(id);
};
const followedGuild = u => u?.config.discord.guildId || '';

function send(ws, msg) { if (ws.readyState === 1) ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); }
function toUser(userId, msg) {
  const r = rooms.get(userId);
  if (!r) return;
  const data = JSON.stringify(msg);
  for (const ws of r.sockets) send(ws, data);
}
function toGuild(guildId, msgOrFn) {
  for (const [userId] of rooms) {
    const u = users.get(userId);
    if (followedGuild(u) === guildId) toUser(userId, typeof msgOrFn === 'function' ? msgOrFn(u) : msgOrFn);
  }
}

function setRoomState(userId, source, patch) {
  const r = room(userId);
  const next = { speaking: false, level: 0, muted: false, ...r.states.get(source), ...patch };
  r.states.set(source, next);
  toUser(userId, { type: 'state', source, ...next });
}

function publicConfig(u) {
  const c = structuredClone(u.config);
  delete c.discord.token;
  // Las alertas y conexiones con Twitch/Kick solo existen en la versión local.
  delete c.twitch; delete c.kick; delete c.alerts; delete c.chat; delete c.music;
  return c;
}

function discordStatus(u) {
  const gid = followedGuild(u);
  const v = gid ? hub.voiceInfo(gid) : null;
  return {
    state: !hub.ready ? (hubError ? 'error' : 'disconnected') : v?.state === 'ready' ? 'in-voice' : v?.state === 'connecting' ? 'connecting' : 'ready',
    user: hub.client?.user?.tag || null,
    guildId: gid,
    channelId: v?.channelId || '',
    channelName: v?.channelName || '',
    error: hub.ready ? '' : hubError || 'El bot de Discord no está configurado en el servidor.',
    invite: hub.inviteUrl(),
    shared: true
  };
}

function snapshot(u) {
  const r = room(u.id);
  const gid = followedGuild(u);
  const v = gid && hub.ready ? hub.voiceInfo(gid) : null;
  return {
    type: 'snapshot',
    mode: 'cloud',
    user: { id: u.id, name: u.name, avatar: u.avatar },
    overlayKey: u.overlayKey,
    config: publicConfig(u),
    states: { ...Object.fromEntries(guildStates.get(gid) || []), ...Object.fromEntries(r.states) },
    expressions: Object.fromEntries(r.exprs),
    discordMembers: v?.members || [],
    discordStatus: discordStatus(u),
    obsStatus: { state: 'disconnected' },
    version: VERSION
  };
}

function configChanged(u) {
  users.save(u);
  toUser(u.id, { type: 'config', config: publicConfig(u) });
}

function setExpression(u, avatarId, exprId) {
  const a = u.config.avatars.find(x => x.id === avatarId);
  if (!a) throw new Error('Avatar no encontrado.');
  const valid = exprId && exprId !== 'none' && a.expressions.some(e => e.id === exprId);
  const r = room(u.id);
  if (valid) r.exprs.set(avatarId, exprId); else r.exprs.delete(avatarId);
  toUser(u.id, { type: 'expression', avatarId, expressionId: valid ? exprId : null });
}

// ---------------- HTTP ----------------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

const currentUser = req => {
  const id = auth.userIdFrom(req);
  const u = id ? users.get(id) : null;
  return u && (!ALLOWED.length || ALLOWED.includes(u.id) || u.id.startsWith('dev-')) ? u : null;
};

// Página principal: si no hay sesión, a la página de entrada.
app.get(['/', '/index.html'], (req, res, next) => (currentUser(req) ? next() : res.redirect('/login.html')));

app.get('/auth/login', (_req, res) => auth.loginRedirect(res));
app.get('/auth/callback', async (req, res) => {
  try {
    const info = await auth.handleCallback(req);
    if (ALLOWED.length && !ALLOWED.includes(info.id)) {
      return res.redirect(`/login.html?denied=${encodeURIComponent(info.id)}`);
    }
    const u = users.upsertFromDiscord(info);
    res.setHeader('Set-Cookie', [auth.sessionCookie(u.id), auth.cookie('oauth_state', '', 0)]);
    res.redirect('/');
  } catch (e) {
    res.redirect(`/login.html?error=${encodeURIComponent(e.message)}`);
  }
});
app.get('/auth/logout', (_req, res) => {
  res.setHeader('Set-Cookie', auth.clearCookie());
  res.redirect('/login.html');
});
app.get('/auth/mode', (_req, res) => res.json({ dev: DEV_LOGIN, restricted: ALLOWED.length > 0 }));
if (DEV_LOGIN) {
  // Solo para pruebas locales: entra sin Discord.
  app.get('/auth/dev', (req, res) => {
    const name = String(req.query.name || 'tester').replace(/[^\w-]/g, '').slice(0, 20) || 'tester';
    const u = users.upsertFromDiscord({ id: `dev-${name}`, username: name, globalName: name, avatar: '', guildIds: [] });
    res.setHeader('Set-Cookie', auth.sessionCookie(u.id));
    res.redirect('/');
  });
}

app.use(express.static(path.join(ROOT, 'public'), { extensions: ['html'] }));
app.use('/u', express.static(UPLOADS, { maxAge: '7d', immutable: true }));

const wrap = fn => async (req, res) => {
  try { res.json((await fn(req, res)) ?? { ok: true }); } catch (err) { res.status(400).json({ error: err.message }); }
};

// Atajos para Stream Deck & co. (autenticados con la clave del overlay)
app.get('/api/trigger/:key/expression/:avatarId/:exprId', wrap(req => {
  const u = users.byOverlayKey(req.params.key);
  if (!u) throw new Error('Clave no válida.');
  setExpression(u, req.params.avatarId, req.params.exprId);
  return { ok: true };
}));
app.get('/api/trigger/:key/mute/:mode', wrap(req => {
  const u = users.byOverlayKey(req.params.key);
  if (!u) throw new Error('Clave no válida.');
  const cur = room(u.id).states.get('mic')?.muted || false;
  const muted = req.params.mode === 'toggle' ? !cur : req.params.mode === 'on';
  setRoomState(u.id, 'mic', { muted, ...(muted ? { speaking: false, level: 0 } : {}) });
  return { muted };
}));

// Todo lo demás de /api necesita sesión.
app.use('/api', (req, res, next) => {
  const u = currentUser(req);
  if (!u) return res.status(401).json({ error: 'Sesión caducada. Vuelve a iniciar sesión.' });
  // Protección CSRF: las peticiones que cambian datos deben venir de nuestra web.
  if (req.method !== 'GET') {
    const origin = req.headers.origin;
    if (origin && origin !== new URL(PUBLIC_URL).origin) return res.status(403).json({ error: 'Origen no permitido.' });
  }
  req.user = u;
  next();
});

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) => {
      const dir = path.join(UPLOADS, req.user.id);
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, file, cb) => {
      const ext = (path.extname(file.originalname).toLowerCase().match(/^\.(png|gif|webp|jpe?g|apng|avif)$/) || ['.png'])[0];
      cb(null, `${Date.now().toString(36)}-${uid()}${ext}`);
    }
  }),
  limits: { fileSize: MAX_FILE_MB * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const dir = path.join(UPLOADS, req.user.id);
    const count = fs.existsSync(dir) ? fs.readdirSync(dir).length : 0;
    if (count >= MAX_FILES) return cb(new Error(`Límite de ${MAX_FILES} imágenes alcanzado. Borra avatares que no uses.`));
    cb(null, /^image\/(png|gif|webp|jpeg|apng|avif)$/.test(file.mimetype));
  }
});

app.get('/api/config', wrap(req => publicConfig(req.user)));

app.post('/api/upload', (req, res) => {
  upload.single('file')(req, res, err => {
    if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? `La imagen supera ${MAX_FILE_MB} MB.` : err.message });
    if (!req.file) return res.status(400).json({ error: 'Formato no soportado (usa PNG, GIF, WEBP o JPG).' });
    res.json({ url: `/u/${req.user.id}/${req.file.filename}` });
  });
});

// Solo se aceptan imágenes propias, de los ejemplos o del CDN de Discord.
function cleanImages(u, a) {
  const ok = v => typeof v === 'string' && (v === '' || v.startsWith(`/u/${u.id}/`) || v.startsWith('/samples/') || v.startsWith('https://cdn.discordapp.com/'));
  for (const k of Object.keys(a.images)) if (!ok(a.images[k])) a.images[k] = '';
  for (const e of a.expressions) { if (!ok(e.idle)) e.idle = ''; if (!ok(e.talking)) e.talking = ''; }
  return a;
}

app.post('/api/avatars', wrap(req => {
  const u = req.user;
  if (u.config.avatars.length >= 30) throw new Error('Máximo 30 avatares por cuenta.');
  const a = cleanImages(u, req.body?.template ? normalizeAvatar({ ...req.body.template, id: uid() }) : newAvatar(`Avatar ${u.config.avatars.length + 1}`));
  u.config.avatars.push(a);
  configChanged(u);
  return a;
}));
app.put('/api/avatars/:id', wrap(req => {
  const u = req.user;
  const i = u.config.avatars.findIndex(x => x.id === req.params.id);
  if (i < 0) throw new Error('Avatar no encontrado.');
  if (!isObj(req.body)) throw new Error('Datos inválidos.');
  u.config.avatars[i] = cleanImages(u, normalizeAvatar({ ...req.body, id: req.params.id }));
  configChanged(u);
  return u.config.avatars[i];
}));
app.post('/api/avatars/:id/duplicate', wrap(req => {
  const u = req.user;
  const src = u.config.avatars.find(x => x.id === req.params.id);
  if (!src) throw new Error('Avatar no encontrado.');
  const copy = normalizeAvatar({ ...structuredClone(src), id: uid(), name: `${src.name} (copia)` });
  u.config.avatars.push(copy);
  configChanged(u);
  return copy;
}));
app.delete('/api/avatars/:id', wrap(req => {
  const u = req.user;
  u.config.avatars = u.config.avatars.filter(x => x.id !== req.params.id);
  for (const s of u.config.scenes) s.items = s.items.filter(i => i.avatarId !== req.params.id);
  room(u.id).exprs.delete(req.params.id);
  configChanged(u);
}));

// ---- Escenas (varios avatares en el mismo lienzo) ----
app.post('/api/scenes', wrap(req => {
  const u = req.user;
  if (u.config.scenes.length >= 10) throw new Error('Máximo 10 escenas por cuenta.');
  const { name, auto, width, height } = req.body || {};
  const s = newScene(String(name || `Escena ${u.config.scenes.length + 1}`), auto ? u.config.avatars : [], width || 1920, height || 1080);
  u.config.scenes.push(s);
  configChanged(u);
  return s;
}));
app.put('/api/scenes/:id', wrap(req => {
  const u = req.user;
  const i = u.config.scenes.findIndex(s => s.id === req.params.id);
  if (i < 0) throw new Error('Escena no encontrada.');
  u.config.scenes[i] = normalizeScene({ ...req.body, id: req.params.id });
  configChanged(u);
  return u.config.scenes[i];
}));
app.delete('/api/scenes/:id', wrap(req => {
  const u = req.user;
  u.config.scenes = u.config.scenes.filter(s => s.id !== req.params.id);
  configChanged(u);
}));

app.put('/api/settings/:section', wrap(req => {
  const u = req.user;
  const s = req.params.section;
  if (!isObj(req.body)) throw new Error('Datos inválidos.');
  const allowed = { mic: ['deviceId', 'threshold', 'holdMs', 'shoutThreshold', 'shoutHoldMs', 'gain', 'noiseSuppression', 'autoStart'], obs: ['width', 'height'] }[s];
  if (!allowed) throw new Error('Sección inválida.');
  for (const k of allowed) if (k in req.body) u.config[s][k] = req.body[k];
  configChanged(u);
}));

app.post('/api/key/rotate', wrap(req => {
  users.rotateKey(req.user);
  // Los overlays con la clave vieja dejan de recibir datos.
  for (const ws of room(req.user.id).sockets) if (ws.isOverlay) ws.close(4001, 'clave cambiada');
  return { overlayKey: req.user.overlayKey };
}));

// ---- Discord (bot compartido) ----
const userGuilds = u => (u.id.startsWith('dev-') ? hub.client?.guilds.cache.map(g => g.id) || [] : u.guildIds);

app.get('/api/discord/channels', wrap(req => ({ guilds: hub.listChannels(userGuilds(req.user)), invite: hub.inviteUrl() })));

function follow(u, guildId, channelId = '') {
  const prev = followedGuild(u);
  u.config.discord.guildId = guildId;
  u.config.discord.channelId = channelId;
  configChanged(u);
  if (prev !== guildId) {
    // Al cambiar de servidor, se envía de nuevo el estado completo.
    const snap = JSON.stringify(snapshot(u));
    for (const ws of room(u.id).sockets) send(ws, snap);
  }
}

app.post('/api/discord/join', wrap(async req => {
  const u = req.user;
  const { guildId, channelId } = req.body || {};
  if (!userGuilds(u).includes(guildId) || !hub.hasGuild(guildId)) throw new Error('No tienes acceso a ese servidor, o el bot no está en él.');
  follow(u, guildId, channelId);
  await hub.join(guildId, channelId);
}));
app.post('/api/discord/leave', wrap(req => {
  const gid = followedGuild(req.user);
  if (gid) hub.leave(gid);
}));

// ---------------- WebSocket ----------------
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
const publicOrigin = new URL(PUBLIC_URL).origin;

wss.on('connection', (ws, req) => {
  const key = new URL(req.url, PUBLIC_URL).searchParams.get('key');
  let u;
  if (key) {
    u = users.byOverlayKey(key); // overlay de OBS: solo lectura
    ws.isOverlay = true;
  } else {
    const origin = req.headers.origin;
    if (origin && origin !== publicOrigin) return ws.close(4003, 'origen');
    u = currentUser(req);
  }
  if (!u) return ws.close(4001, 'sin autorización');

  const r = room(u.id);
  r.sockets.add(ws);
  ws.userId = u.id;
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  send(ws, snapshot(u));

  ws.on('message', raw => {
    if (ws.isOverlay) return;
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (msg.type === 'level' && (msg.source === 'mic' || /^discord:\d{5,25}$/.test(msg.source))) {
      const patch = { speaking: !!msg.speaking, shouting: !!msg.shouting && !!msg.speaking, level: Math.max(0, Math.min(1, Number(msg.level) || 0)) };
      if (typeof msg.muted === 'boolean') patch.muted = msg.muted;
      setRoomState(u.id, msg.source, patch);
    } else if (msg.type === 'expression') {
      try { setExpression(u, msg.avatarId, msg.expressionId); } catch { /* ignorar */ }
    }
  });
  ws.on('close', () => {
    r.sockets.delete(ws);
    if (!r.sockets.size) rooms.delete(u.id);
  });
});

// Mantener vivas las conexiones a través de proxies (y limpiar las muertas).
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

// ---------------- eventos del bot -> salas ----------------
const gState = gid => { if (!guildStates.has(gid)) guildStates.set(gid, new Map()); return guildStates.get(gid); };
function setGuildState(gid, uidStr, patch) {
  const src = `discord:${uidStr}`;
  const m = gState(gid);
  const next = { speaking: false, level: 0, muted: false, ...m.get(src), ...patch };
  m.set(src, next);
  toGuild(gid, { type: 'state', source: src, ...next });
}
hub.on('speaking', (gid, id, speaking) => setGuildState(gid, id, { speaking, level: speaking ? 1 : 0 }));
hub.on('mute', (gid, id, muted) => setGuildState(gid, id, { muted }));
hub.on('members', (gid, members) => {
  if (!members.length) guildStates.delete(gid);
  toGuild(gid, { type: 'discordMembers', members });
});
hub.on('voice', gid => toGuild(gid, u => ({ type: 'discordStatus', status: discordStatus(u) })));

server.listen(PORT, async () => {
  console.log(`\n  Onda Studio (en internet) escuchando en el puerto ${PORT}`);
  console.log(`  URL pública: ${PUBLIC_URL}`);
  if (DEV_LOGIN) console.log(`  Modo de pruebas: entra sin Discord en ${PUBLIC_URL}/auth/dev?name=tester`);
  if (ALLOWED.length) console.log(`  Acceso restringido a ${ALLOWED.length} usuario(s).`);
  if (env.DISCORD_BOT_TOKEN) {
    try { await hub.login(env.DISCORD_BOT_TOKEN); } catch (e) { hubError = `El bot no pudo conectarse: ${e.message}`; console.error('[discord]', e.message); }
  } else {
    hubError = 'Falta DISCORD_BOT_TOKEN en el servidor.';
    console.warn('[discord] Sin DISCORD_BOT_TOKEN: la función de Discord queda desactivada.');
  }
});

const shutdown = () => { users.flushAll(); process.exit(0); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
