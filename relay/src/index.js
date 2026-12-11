// Onda Studio — receptor de webhooks de Kick en Cloudflare Workers (plan gratuito).
//
// Kick solo envía seguidores, KICKs y otros eventos oficiales a una URL pública por webhook.
// Este Worker los recibe, comprueba que vienen de Kick (firma RSA) y los reenvía por WebSocket
// a la app local de quien sea dueño del canal. No guarda eventos: si la app no está abierta,
// el evento se descarta (igual que una alerta que llega con OBS cerrado).
//
// Variables (secretos de Cloudflare):
//   KICK_CLIENT_ID, KICK_CLIENT_SECRET  credenciales de tu app de Kick (kick.com/settings/developer)
//   RELAY_KEY                           clave que pegan en Onda Studio quienes pueden usar el receptor
//
// También aloja la «pantalla de moderadores»: /mod es la página que abren los moderadores con su
// enlace privado y /room/<sala> conecta esa página con la app del streamer (el receptor solo
// reenvía mensajes; la app comprueba la clave de cada moderador).
// Solo para pruebas locales (.dev.vars): KICK_PUBLIC_KEY_PEM, DEV_SKIP_KICK_API=1
import { DurableObject } from 'cloudflare:workers';
// Página de la pantalla de moderadores (la misma que sirve la app en /mod.html).
import MOD_PAGE from '../../public/mod.html';

const KICK_API = 'https://api.kick.com/public/v1';
const KICK_ID = 'https://id.kick.com';
export const EVENTS = [
  'channel.followed',
  'channel.subscription.new',
  'channel.subscription.renewal',
  'channel.subscription.gifts',
  'kicks.gifted',
  'channel.reward.redemption.updated'
];

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const enc = new TextEncoder();

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/kick/webhook' && request.method === 'POST') return await onWebhook(request, env);
      if (url.pathname === '/ws') return await onConnect(request, env, url);
      if (url.pathname === '/kick/oauth' && request.method === 'POST') return await onOauth(request, env);
      if (url.pathname === '/mod' || url.pathname === '/mod.html') return modPage();
      const room = /^\/room\/([a-f0-9]{32})$/.exec(url.pathname);
      if (room) return await onRoom(request, env, url, room[1]);
      if (url.pathname === '/' || url.pathname === '/health') {
        return json({ ok: true, app: 'onda-studio-relay', configured: !!(env.KICK_CLIENT_ID && env.KICK_CLIENT_SECRET && env.RELAY_KEY) });
      }
      return json({ error: 'not found' }, 404);
    } catch (err) {
      console.error(err);
      return json({ error: err.message }, err.status || 500);
    }
  }
};

// ---------------- webhooks de Kick ----------------
let publicKey = null; // se guarda mientras el Worker siga vivo

async function kickKey(env, refresh = false) {
  if (publicKey && !refresh) return publicKey;
  let pem = env.KICK_PUBLIC_KEY_PEM;
  if (!pem) {
    const r = await fetch(`${KICK_API}/public-key`);
    pem = (await r.json())?.data?.public_key;
    if (!pem) throw new Error('No se pudo leer la clave pública de Kick');
  }
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s+/g, '')), c => c.charCodeAt(0));
  publicKey = await crypto.subtle.importKey('spki', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  return publicKey;
}

async function verify(env, id, ts, body, signature) {
  let sig;
  try { sig = Uint8Array.from(atob(signature), c => c.charCodeAt(0)); } catch { return false; }
  const data = enc.encode(`${id}.${ts}.${body}`);
  if (await crypto.subtle.verify('RSASSA-PKCS1-v1_5', await kickKey(env), sig, data)) return true;
  // Kick puede rotar la clave: probar una vez con la actual.
  return crypto.subtle.verify('RSASSA-PKCS1-v1_5', await kickKey(env, true), sig, data);
}

async function onWebhook(request, env) {
  const h = request.headers;
  const id = h.get('Kick-Event-Message-Id');
  const ts = h.get('Kick-Event-Message-Timestamp');
  const type = h.get('Kick-Event-Type');
  const signature = h.get('Kick-Event-Signature');
  const body = await request.text();
  if (!id || !ts || !type || !signature) return json({ error: 'faltan cabeceras' }, 400);
  if (!(await verify(env, id, ts, body, signature))) return json({ error: 'firma inválida' }, 401);
  const age = Math.abs(Date.now() - Date.parse(ts));
  if (!(age < 10 * 60 * 1000)) return json({ error: 'evento demasiado viejo' }, 400);

  let data;
  try { data = JSON.parse(body); } catch { return json({ error: 'JSON inválido' }, 400); }
  const broadcaster = data?.broadcaster?.user_id;
  // Responder 200 aunque no haya nadie conectado: si Kick ve errores durante un día, cancela la suscripción.
  if (!broadcaster) return json({ ok: true, ignored: true });
  const stub = env.CHANNELS.get(env.CHANNELS.idFromName(String(broadcaster)));
  await stub.deliver({ id, type, version: h.get('Kick-Event-Version') || '1', data });
  return json({ ok: true });
}

// ---------------- conexión de la app local ----------------
async function sameKey(a, b) {
  const x = enc.encode(String(a || '')), y = enc.encode(String(b || ''));
  if (!y.length || x.length !== y.length) return false;
  return crypto.subtle.timingSafeEqual(x, y);
}

let appToken = null; // { token, expires }

async function kickAppToken(env) {
  if (appToken && Date.now() < appToken.expires - 60000) return appToken.token;
  const r = await fetch(`${KICK_ID}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: env.KICK_CLIENT_ID, client_secret: env.KICK_CLIENT_SECRET })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw Object.assign(new Error('Kick rechazó las credenciales de la app (revisa KICK_CLIENT_ID y KICK_CLIENT_SECRET).'), { status: 502 });
  appToken = { token: j.access_token, expires: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
  return appToken.token;
}

async function kickApi(env, path, init = {}) {
  const token = await kickAppToken(env);
  const r = await fetch(KICK_API + path, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`Kick ${r.status}: ${j.message || 'error'}`), { status: 502 });
  return j;
}

async function resolveChannel(env, slug) {
  if (env.DEV_SKIP_KICK_API === '1') return { id: 1000 + [...slug].reduce((a, c) => a + c.charCodeAt(0), 0), slug };
  const j = await kickApi(env, `/channels?slug=${encodeURIComponent(slug)}`);
  const ch = j.data?.[0];
  if (!ch?.broadcaster_user_id) throw Object.assign(new Error(`El canal «${slug}» no existe en Kick.`), { status: 404 });
  return { id: ch.broadcaster_user_id, slug: ch.slug || slug };
}

// Se asegura de que la app esté suscrita a los eventos del canal (las suscripciones duran
// hasta que se cancelen, así que normalmente esto no crea nada nuevo).
async function ensureSubscriptions(env, broadcasterId) {
  if (env.DEV_SKIP_KICK_API === '1') return { events: EVENTS, errors: [] };
  const cur = await kickApi(env, `/events/subscriptions?broadcaster_user_id=${broadcasterId}`);
  const have = new Set((cur.data || []).filter(s => s.broadcaster_user_id === broadcasterId).map(s => s.event));
  const missing = EVENTS.filter(e => !have.has(e));
  const errors = [];
  if (missing.length) {
    const r = await kickApi(env, '/events/subscriptions', {
      method: 'POST',
      body: JSON.stringify({ broadcaster_user_id: broadcasterId, method: 'webhook', events: missing.map(name => ({ name, version: 1 })) })
    });
    for (const s of r.data || []) if (s.error) errors.push(`${s.name}: ${s.error}`);
  }
  return { events: EVENTS.filter(e => !errors.some(x => x.startsWith(e + ':'))), errors };
}

async function onConnect(request, env, url) {
  if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'se esperaba un WebSocket' }, 426);
  if (!env.RELAY_KEY || !env.KICK_CLIENT_ID || !env.KICK_CLIENT_SECRET) return json({ error: 'El receptor no está configurado.' }, 503);
  if (!(await sameKey(url.searchParams.get('key'), env.RELAY_KEY))) return json({ error: 'Clave incorrecta.' }, 401);
  const slug = String(url.searchParams.get('channel') || '').toLowerCase();
  if (!/^[a-z0-9_-]{2,25}$/.test(slug)) return json({ error: 'Canal inválido.' }, 400);

  const channel = await resolveChannel(env, slug);
  const subs = await ensureSubscriptions(env, channel.id);
  const stub = env.CHANNELS.get(env.CHANNELS.idFromName(String(channel.id)));
  const fwd = new Request(request);
  fwd.headers.set('X-Onda-Hello', JSON.stringify({ type: 'hello', channel: channel.slug, broadcasterId: channel.id, ...subs }));
  return stub.fetch(fwd);
}

// ---------------- inicio de sesión de streamers con Kick ----------------
// La app local de cada streamer abre la página de Kick y recibe el código en
// http://localhost:<puerto>/api/kick/callback. El intercambio del código (y la renovación del token)
// necesita el Client Secret de la app de Kick, que solo vive aquí: la app manda el código con la
// clave del receptor y recibe el token del propio streamer. El receptor no guarda nada.
const LOCAL_REDIRECT = /^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}\/api\/kick\/callback$/;
async function onOauth(request, env) {
  if (!env.RELAY_KEY || !env.KICK_CLIENT_ID || !env.KICK_CLIENT_SECRET) return json({ error: 'El receptor no está configurado.' }, 503);
  let b;
  try { b = await request.json(); } catch { return json({ error: 'JSON inválido' }, 400); }
  if (!(await sameKey(b?.key, env.RELAY_KEY))) return json({ error: 'Clave incorrecta.' }, 401);
  if (b.grant === 'config') return json({ clientId: env.KICK_CLIENT_ID });
  const form = { client_id: env.KICK_CLIENT_ID, client_secret: env.KICK_CLIENT_SECRET };
  if (b.grant === 'code') {
    const redirect = String(b.redirect_uri || '');
    if (!LOCAL_REDIRECT.test(redirect)) return json({ error: 'Dirección de retorno inválida.' }, 400);
    Object.assign(form, { grant_type: 'authorization_code', code: String(b.code || ''), code_verifier: String(b.code_verifier || ''), redirect_uri: redirect });
  } else if (b.grant === 'refresh') {
    Object.assign(form, { grant_type: 'refresh_token', refresh_token: String(b.refresh_token || '') });
  } else return json({ error: 'grant inválido' }, 400);
  const r = await fetch(`${KICK_ID}/oauth/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) return json({ error: j.error_description || j.message || j.error || `Kick respondió ${r.status}` }, r.status === 400 || r.status === 401 ? 400 : 502);
  return json({ access_token: j.access_token, refresh_token: j.refresh_token || '', expires_in: j.expires_in, scope: j.scope || '' });
}

// ---------------- pantalla de moderadores ----------------
function modPage() {
  return new Response(MOD_PAGE, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https://static-cdn.jtvnw.net https://files.kick.com https://i.ytimg.com https://*.tiktokcdn.com https://*.tiktokcdn-us.com https://clips-media-assets2.twitch.tv; connect-src 'self'"
    }
  });
}

async function onRoom(request, env, url, room) {
  if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'se esperaba un WebSocket' }, 426);
  if (!env.RELAY_KEY) return json({ error: 'El receptor no está configurado.' }, 503);
  const role = url.searchParams.get('role') === 'app' ? 'app' : 'mod';
  // Solo la app del streamer (con la clave del receptor) puede ocupar el lado «app» de la sala.
  if (role === 'app' && !(await sameKey(url.searchParams.get('key'), env.RELAY_KEY))) return json({ error: 'Clave incorrecta.' }, 401);
  const stub = env.ROOMS.get(env.ROOMS.idFromName(room));
  const fwd = new Request(request);
  fwd.headers.set('X-Onda-Role', role);
  return stub.fetch(fwd);
}

// Una sala por streamer. Mensajes de un moderador -> app: { from, msg } · app -> moderador: { to, msg }
const MAX_MSG = 1_000_000;   // Cloudflare no acepta mensajes de más de 1 MiB (una imagen de 700 KB en base64 cabe)
const RATE = { n: 40, ms: 10000 };
export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  apps() { return this.ctx.getWebSockets('app'); }
  mods() { return this.ctx.getWebSockets('mod'); }
  toApps(obj) { const m = JSON.stringify(obj); for (const ws of this.apps()) { try { ws.send(m); } catch { /* */ } } }
  toMods(obj) { const m = JSON.stringify(obj); for (const ws of this.mods()) { try { ws.send(m); } catch { /* */ } } }

  async fetch(request) {
    const role = request.headers.get('X-Onda-Role');
    const pair = new WebSocketPair();
    const ws = pair[1];
    if (role === 'app') {
      this.ctx.acceptWebSocket(ws, ['app']);
      this.toMods({ type: 'status', online: true });
    } else {
      if (this.mods().length >= 60) return json({ error: 'Sala llena.' }, 429);
      const id = crypto.randomUUID();
      this.ctx.acceptWebSocket(ws, ['mod', id]);
      ws.serializeAttachment({ id, hits: [] });
      ws.send(JSON.stringify({ type: 'status', online: this.apps().length > 0 }));
    }
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws, raw) {
    const text = typeof raw === 'string' ? raw : new TextDecoder().decode(raw);
    if (text.length > MAX_MSG) { ws.close(1009, 'Mensaje demasiado grande'); return; }
    let m;
    try { m = JSON.parse(text); } catch { return; }
    const tags = this.ctx.getTags(ws);
    if (tags.includes('app')) {
      if (!m || typeof m.to !== 'string') return;
      const out = JSON.stringify(m.msg);
      const targets = m.to === '*' ? this.mods() : this.ctx.getWebSockets(m.to);
      for (const t of targets) { try { t.send(out); } catch { /* */ } }
      return;
    }
    // Moderador: límite de ritmo por conexión.
    const att = ws.deserializeAttachment() || { id: tags[1], hits: [] };
    const now = Date.now();
    att.hits = att.hits.filter(t => now - t < RATE.ms);
    if (att.hits.length >= RATE.n) { ws.send(JSON.stringify({ type: 'error', text: 'Vas muy rápido; espera unos segundos.' })); return; }
    att.hits.push(now);
    ws.serializeAttachment(att);
    if (!this.apps().length) { ws.send(JSON.stringify({ type: 'status', online: false })); return; }
    this.toApps({ from: att.id, msg: m });
  }

  async webSocketClose(ws, code) {
    const tags = this.ctx.getTags(ws);
    try { ws.close(code === 1005 ? 1000 : code); } catch { /* ya cerrado */ }
    if (tags.includes('app')) { if (!this.apps().some(x => x !== ws)) this.toMods({ type: 'status', online: false }); }
    else this.toApps({ from: tags[1], msg: { a: 'leave' } });
  }
}

// ---------------- un objeto por canal: guarda los WebSockets abiertos ----------------
export class Channel extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Responde a los «ping» sin despertar al objeto (más barato con la hibernación).
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].send(request.headers.get('X-Onda-Hello') || '{"type":"hello"}');
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async deliver(event) {
    // Kick puede reenviar el mismo mensaje: ignorar repetidos durante una hora.
    const key = `m:${event.id}`;
    if (await this.ctx.storage.get(key)) return;
    await this.ctx.storage.put(key, Date.now());
    const old = await this.ctx.storage.list({ prefix: 'm:' });
    const cutoff = Date.now() - 3600 * 1000;
    const stale = [...old].filter(([, t]) => t < cutoff).map(([k]) => k);
    if (stale.length) await this.ctx.storage.delete(stale);

    const msg = JSON.stringify({ type: 'event', event: event.type, id: event.id, version: event.version, data: event.data });
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.send(msg); } catch { /* socket cerrado */ }
    }
  }

  async webSocketMessage() { /* la app solo envía «ping» */ }

  async webSocketClose(ws, code) {
    try { ws.close(code === 1005 ? 1000 : code); } catch { /* ya cerrado */ }
  }
}
