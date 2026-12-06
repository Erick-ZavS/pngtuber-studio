import { EventEmitter } from 'node:events';
import WebSocket from 'ws';

// Conexión con el receptor de Onda Studio en Cloudflare (carpeta relay/), que recibe los webhooks
// oficiales de Kick: seguidores, suscripciones, regalos, KICKs y canjes de recompensas.
export class KickRelay extends EventEmitter {
  constructor() {
    super();
    this.status = { state: 'off', error: '', events: [] };
    this.ws = null;
    this.stopped = true;
    this.retry = 0;
    this.timers = new Set();
    this.redeemed = new Map(); // un canje se anuncia una sola vez aunque cambie de estado
  }

  get connected() { return this.status.state === 'connected'; }

  setStatus(patch) {
    Object.assign(this.status, patch);
    this.emit('status', { ...this.status });
  }

  later(fn, ms) {
    const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms);
    this.timers.add(t);
    return t;
  }

  static normalizeUrl(url) {
    let u = String(url || '').trim().replace(/\/+$/, '');
    if (!u) return '';
    if (!/^[a-z]+:\/\//i.test(u)) u = 'https://' + u;
    const parsed = new URL(u);
    const local = /^(localhost|127\.0\.0\.1)$/.test(parsed.hostname);
    if (parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:')) throw new Error('La URL del receptor debe empezar por https://');
    return parsed.origin;
  }

  connect({ url, key, channel }) {
    this.disconnect();
    if (!url || !key || !channel) return;
    this.cfg = { url: KickRelay.normalizeUrl(url), key, channel };
    this.stopped = false;
    this.retry = 0;
    this.open();
  }

  disconnect() {
    this.stopped = true;
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    if (this.ws) { this.ws.removeAllListeners(); this.ws.on('error', () => {}); try { this.ws.close(); } catch { /* */ } this.ws = null; }
    this.setStatus({ state: 'off', error: '', events: [] });
  }

  open() {
    if (this.stopped) return;
    const { url, key, channel } = this.cfg;
    this.setStatus({ state: 'connecting' });
    const wsUrl = `${url.replace(/^http/, 'ws')}/ws?channel=${encodeURIComponent(channel)}&key=${encodeURIComponent(key)}`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;
    let alive = true;
    ws.on('open', () => {
      // Latido: si el receptor deja de contestar, reconectar.
      const beat = () => {
        if (this.ws !== ws) return;
        if (!alive) { ws.terminate(); return; }
        alive = false;
        ws.send('ping');
        ws.beat = setTimeout(beat, 30000);
      };
      beat();
    });
    ws.on('unexpected-response', (_req, res) => {
      let body = '';
      res.on('data', c => { body += c; });
      res.on('end', () => {
        let msg = `El receptor respondió ${res.statusCode}`;
        try { msg = JSON.parse(body).error || msg; } catch { /* */ }
        // Clave o canal incorrectos: no tiene sentido reintentar en bucle.
        const fatal = [400, 401, 404, 503].includes(res.statusCode);
        this.setStatus({ state: 'error', error: msg });
        if (fatal) { this.stopped = true; this.ws = null; } else this.scheduleReconnect();
      });
    });
    ws.on('message', raw => {
      alive = true;
      const text = String(raw);
      if (text === 'pong') return;
      let m;
      try { m = JSON.parse(text); } catch { return; }
      if (m.type === 'hello') {
        this.retry = 0;
        this.setStatus({
          state: 'connected', channel: m.channel || channel, events: m.events || [],
          error: m.errors?.length ? `Kick no permitió: ${m.errors.join('; ')}` : ''
        });
      } else if (m.type === 'event') {
        this.onEvent(m);
      }
    });
    ws.on('close', () => {
      clearTimeout(ws.beat);
      if (this.ws !== ws || this.stopped) return;
      this.setStatus({ state: 'connecting', error: 'Reconectando con el receptor…' });
      this.scheduleReconnect();
    });
    ws.on('error', err => {
      if (this.ws === ws && ws.readyState !== WebSocket.OPEN && !this.stopped) this.setStatus({ error: `No se pudo conectar con el receptor (${err.code || err.message}).` });
    });
  }

  scheduleReconnect() {
    if (this.stopped) return;
    const ms = Math.min(60000, 2000 * 2 ** this.retry++);
    this.later(() => this.open(), ms);
  }

  onEvent({ event: type, data: d }) {
    const name = u => (u?.is_anonymous || !u?.username ? 'Anónimo' : u.username);
    let alert = null;
    switch (type) {
      case 'channel.followed':
        alert = { type: 'follow', user: name(d.follower) }; break;
      case 'channel.subscription.new':
      case 'channel.subscription.renewal':
        alert = { type: 'sub', user: name(d.subscriber), amount: Number(d.duration) || 1 }; break;
      case 'channel.subscription.gifts':
        alert = { type: 'gift', user: name(d.gifter), amount: Array.isArray(d.giftees) ? d.giftees.length : 1 }; break;
      case 'kicks.gifted':
        alert = { type: 'cheer', user: name(d.sender), amount: Number(d.gift?.amount) || 0, message: d.gift?.message || '', reward: d.gift?.name || '' }; break;
      case 'channel.reward.redemption.updated': {
        if (d.status === 'rejected' || !d.id) return;
        const now = Date.now();
        for (const [k, t] of this.redeemed) if (now - t > 3600000) this.redeemed.delete(k);
        if (this.redeemed.has(d.id)) return;
        this.redeemed.set(d.id, now);
        alert = { type: 'redeem', user: name(d.redeemer), amount: Number(d.reward?.cost) || 0, message: d.user_input || '', reward: d.reward?.title || '' };
        break;
      }
    }
    if (alert) this.emit('alert', { platform: 'kick', ...alert });
  }
}
