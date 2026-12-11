import { EventEmitter } from 'node:events';
import WebSocket from 'ws';

// Conexión con Twitch: inicio de sesión con «Device Code Flow» (no necesita secreto ni URL pública)
// y eventos en tiempo real por EventSub WebSocket. Requiere el Client ID de una aplicación
// «Pública» creada por el usuario en https://dev.twitch.tv/console/apps.
// chat:read y chat:edit permiten al bot de música leer y responder en el chat.
export const TWITCH_SCOPES = ['moderator:read:followers', 'channel:read:subscriptions', 'bits:read', 'channel:read:redemptions', 'chat:read', 'chat:edit', 'channel:manage:predictions', 'channel:manage:broadcast', 'channel:manage:raids', 'channel:manage:redemptions'];

const ID = 'https://id.twitch.tv/oauth2';
const HELIX = 'https://api.twitch.tv/helix';
const EVENTSUB = 'wss://eventsub.wss.twitch.tv/ws';

const form = obj => new URLSearchParams(obj).toString();
const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };

export class TwitchBridge extends EventEmitter {
  constructor() {
    super();
    this.status = { state: 'disconnected', login: '', error: '', missing: [] };
    this.auth = null;          // { clientId, accessToken, refreshToken, expiresAt, login, userId }
    this.device = null;        // inicio de sesión pendiente
    this.ws = null;
    this.stopped = true;
    this.retry = 0;
    this.timers = new Set();
    this.seen = new Map();
  }

  setStatus(patch) {
    Object.assign(this.status, patch);
    this.emit('status', this.publicStatus());
  }

  publicStatus() {
    const d = this.device;
    return { ...this.status, device: d ? { userCode: d.userCode, uri: d.uri, expiresAt: d.expiresAt } : null };
  }

  later(fn, ms) {
    const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms);
    this.timers.add(t);
    return t;
  }

  // ---------- inicio de sesión ----------
  async startLogin(clientId) {
    clientId = String(clientId || '').trim();
    if (!/^[a-z0-9]{20,40}$/i.test(clientId)) throw new Error('El Client ID de Twitch no parece válido.');
    this.cancelLogin();
    const r = await fetch(`${ID}/device`, { method: 'POST', headers: FORM, body: form({ client_id: clientId, scopes: TWITCH_SCOPES.join(' ') }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Twitch rechazó el Client ID (${j.message || r.status}). ¿Creaste la app como «Pública»?`);
    this.device = {
      clientId, code: j.device_code, userCode: j.user_code,
      uri: j.verification_uri, interval: Math.max(1, j.interval || 5),
      expiresAt: Date.now() + (j.expires_in || 1800) * 1000
    };
    this.setStatus({ state: 'login', error: '' });
    this.pollLogin(this.device);
    return this.publicStatus().device;
  }

  cancelLogin() {
    if (!this.device) return;
    this.device = null;
    if (this.status.state === 'login') this.setStatus({ state: 'disconnected' });
  }

  async pollLogin(dev) {
    if (this.device !== dev) return;
    if (Date.now() > dev.expiresAt) {
      this.device = null;
      this.setStatus({ state: 'error', error: 'El código de Twitch caducó. Vuelve a intentarlo.' });
      return;
    }
    try {
      const r = await fetch(`${ID}/token`, {
        method: 'POST', headers: FORM,
        body: form({ client_id: dev.clientId, scopes: TWITCH_SCOPES.join(' '), device_code: dev.code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' })
      });
      const j = await r.json().catch(() => ({}));
      if (this.device !== dev) return;
      if (r.ok && j.access_token) {
        this.device = null;
        await this.useTokens(dev.clientId, j);
        await this.connect();
        return;
      }
      if (j.message === 'authorization_pending' || j.message === 'slow_down') {
        if (j.message === 'slow_down') dev.interval += 2;
      } else {
        this.device = null;
        this.setStatus({ state: 'error', error: `Twitch no autorizó el acceso (${j.message || r.status}).` });
        return;
      }
    } catch { /* red caída: reintentar */ }
    this.later(() => this.pollLogin(dev), dev.interval * 1000);
  }

  async useTokens(clientId, j) {
    this.auth = {
      clientId,
      accessToken: j.access_token,
      refreshToken: j.refresh_token || this.auth?.refreshToken || '',
      expiresAt: Date.now() + (j.expires_in || 3600) * 1000
    };
    const v = await this.validate();
    this.auth.login = v.login;
    this.auth.userId = v.user_id;
    this.auth.scopes = v.scopes || [];
    this.emit('tokens', { ...this.auth });
  }

  async validate() {
    const r = await fetch(`${ID}/validate`, { headers: { Authorization: `OAuth ${this.auth.accessToken}` } });
    if (r.status === 401) throw Object.assign(new Error('Token caducado'), { expired: true });
    if (!r.ok) throw new Error(`Twitch respondió ${r.status} al validar la sesión.`);
    return r.json();
  }

  async refresh() {
    const a = this.auth;
    if (!a?.refreshToken) throw new Error('La sesión de Twitch caducó: vuelve a iniciar sesión.');
    const r = await fetch(`${ID}/token`, { method: 'POST', headers: FORM, body: form({ client_id: a.clientId, grant_type: 'refresh_token', refresh_token: a.refreshToken }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) {
      this.auth = null;
      this.emit('tokens', null);
      throw new Error('La sesión de Twitch caducó: vuelve a iniciar sesión.');
    }
    await this.useTokens(a.clientId, j);
  }

  async ensureToken() {
    if (!this.auth) throw new Error('Inicia sesión con Twitch primero.');
    if (Date.now() > this.auth.expiresAt - 120000) await this.refresh();
  }

  // Foto de perfil y nombre visible de varios usuarios: Map(login -> { avatar, displayName }).
  async users(logins) {
    const list = [...new Set(logins.map(l => String(l || '').toLowerCase().replace(/[^a-z0-9_]/g, '')).filter(Boolean))].slice(0, 100);
    const out = new Map();
    if (!list.length || !this.auth) return out;
    const j = await this.helix('GET', `/users?${list.map(l => `login=${l}`).join('&')}`);
    for (const u of j.data || []) out.set(u.login, { avatar: u.profile_image_url || '', displayName: u.display_name || u.login });
    return out;
  }

  async helix(method, pathname, body, retried = false) {
    await this.ensureToken();
    const r = await fetch(HELIX + pathname, {
      method,
      headers: { Authorization: `Bearer ${this.auth.accessToken}`, 'Client-Id': this.auth.clientId, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
    if (r.status === 401 && !retried) { await this.refresh(); return this.helix(method, pathname, body, true); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.message || `Twitch ${r.status}`), { status: r.status });
    return j;
  }

  // ---------- EventSub ----------
  async connect(auth) {
    if (auth) this.auth = { ...auth };
    if (!this.auth?.accessToken) throw new Error('Inicia sesión con Twitch primero.');
    this.closeSocket();
    this.stopped = false;
    this.retry = 0;
    this.setStatus({ state: 'connecting', login: this.auth.login || '', error: '' });
    try {
      try {
        const v = await this.validate();
        if (JSON.stringify(v.scopes || []) !== JSON.stringify(this.auth.scopes || [])) {
          this.auth.scopes = v.scopes || [];
          this.emit('tokens', { ...this.auth });
        }
      } catch (e) { if (e.expired) await this.refresh(); else throw e; }
    } catch (err) {
      this.stopped = true;
      this.setStatus({ state: 'error', error: err.message });
      throw err;
    }
    this.openSocket(EVENTSUB);
  }

  disconnect() {
    this.stopped = true;
    this.cancelLogin();
    this.closeSocket();
    this.setStatus({ state: 'disconnected', error: '' });
  }

  logout() {
    this.disconnect();
    this.auth = null;
    this.setStatus({ login: '' });
    this.emit('tokens', null);
  }

  closeSocket() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    for (const ws of [this.ws, this.oldWs]) {
      if (!ws) continue;
      ws.removeAllListeners();
      ws.on('error', () => {});
      try { ws.close(); } catch { /* */ }
    }
    this.ws = this.oldWs = null;
  }

  openSocket(url, reconnecting = false) {
    const ws = new WebSocket(url);
    if (reconnecting) this.oldWs = this.ws;
    this.ws = ws;
    let keepalive = 10;
    const arm = () => {
      clearTimeout(ws.watchdog);
      ws.watchdog = setTimeout(() => ws.terminate(), (keepalive + 5) * 1000);
    };
    ws.on('message', raw => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      const type = m.metadata?.message_type;
      arm();
      if (type === 'session_welcome') {
        keepalive = m.payload.session.keepalive_timeout_seconds || 10;
        arm();
        this.retry = 0;
        if (reconnecting) {
          // Las suscripciones pasan solas a la nueva sesión.
          const old = this.oldWs;
          this.oldWs = null;
          if (old) { old.removeAllListeners(); old.on('error', () => {}); clearTimeout(old.watchdog); old.close(); }
          this.setStatus({ state: 'connected', error: '' });
        } else {
          this.subscribeAll(m.payload.session.id).catch(err => this.setStatus({ state: 'error', error: err.message }));
        }
      } else if (type === 'session_reconnect') {
        this.openSocket(m.payload.session.reconnect_url, true);
      } else if (type === 'notification') {
        if (this.dedupe(m.metadata.message_id)) return;
        this.onEvent(m.payload.subscription.type, m.payload.event);
      } else if (type === 'revocation') {
        this.setStatus({ error: `Twitch canceló el evento ${m.payload.subscription.type} (${m.payload.subscription.status}).` });
      }
    });
    ws.on('close', () => {
      clearTimeout(ws.watchdog);
      if (this.ws !== ws || this.stopped) return;
      this.setStatus({ state: 'connecting', error: 'Reconectando…' });
      const ms = Math.min(60000, 2000 * 2 ** this.retry++);
      this.later(() => { if (!this.stopped) this.openSocket(EVENTSUB); }, ms);
    });
    ws.on('error', () => { /* se gestiona en 'close' */ });
  }

  async subscribeAll(sessionId) {
    const me = this.auth.userId;
    const subs = [
      ['channel.follow', '2', { broadcaster_user_id: me, moderator_user_id: me }, 'follows'],
      ['channel.subscribe', '1', { broadcaster_user_id: me }, 'subs'],
      ['channel.subscription.message', '1', { broadcaster_user_id: me }, 'resubs'],
      ['channel.subscription.gift', '1', { broadcaster_user_id: me }, 'regalos'],
      ['channel.cheer', '1', { broadcaster_user_id: me }, 'bits'],
      ['channel.raid', '1', { to_broadcaster_user_id: me }, 'raids'],
      ['channel.channel_points_custom_reward_redemption.add', '1', { broadcaster_user_id: me }, 'puntos de canal']
    ];
    const missing = [];
    let ok = 0;
    for (const [type, version, condition, label] of subs) {
      try {
        await this.helix('POST', '/eventsub/subscriptions', { type, version, condition, transport: { method: 'websocket', session_id: sessionId } });
        ok++;
      } catch (err) {
        // Las cuentas sin afiliado/partner no tienen subs, bits ni puntos de canal.
        missing.push(label);
        if (err.status !== 403 && err.status !== 400) console.warn('[twitch]', type, err.message);
      }
    }
    if (!ok) throw new Error('Twitch no permitió ningún evento. Vuelve a iniciar sesión.');
    this.setStatus({ state: 'connected', login: this.auth.login, error: '', missing });
  }

  dedupe(key) {
    const now = Date.now();
    for (const [k, t] of this.seen) if (now - t > 600000) this.seen.delete(k);
    if (this.seen.has(key)) return true;
    this.seen.set(key, now);
    return false;
  }

  onEvent(type, e) {
    const tier = e.tier ? String(Number(e.tier) / 1000 || 1) : '';
    let alert = null;
    switch (type) {
      case 'channel.follow':
        alert = { type: 'follow', user: e.user_name }; break;
      case 'channel.subscribe':
        if (e.is_gift) return; // los regalos se anuncian una sola vez con channel.subscription.gift
        alert = { type: 'sub', user: e.user_name, amount: 1, tier }; break;
      case 'channel.subscription.message':
        alert = { type: 'sub', user: e.user_name, amount: e.cumulative_months || 1, tier, message: e.message?.text || '' }; break;
      case 'channel.subscription.gift':
        alert = { type: 'gift', user: e.is_anonymous ? 'Anónimo' : e.user_name, amount: e.total || 1, tier }; break;
      case 'channel.cheer':
        alert = { type: 'cheer', user: e.is_anonymous ? 'Anónimo' : e.user_name, amount: e.bits || 0, message: e.message || '' }; break;
      case 'channel.raid':
        alert = { type: 'raid', user: e.from_broadcaster_user_name, amount: e.viewers || 0 }; break;
      case 'channel.channel_points_custom_reward_redemption.add':
        alert = { type: 'redeem', user: e.user_name, amount: e.reward?.cost || 0, message: e.user_input || '', reward: e.reward?.title || '', rewardId: e.reward?.id || '' }; break;
    }
    if (alert?.user) this.emit('alert', { platform: 'twitch', ...alert });
  }
}
