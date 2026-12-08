import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import WebSocket from 'ws';
import { kickParts } from './chat.js';

// Conexión con Kick usando el canal público en tiempo real que usa la propia web de kick.com
// (Centrifugo con token de invitado). No necesita cuenta ni claves, pero es una API no oficial:
// si Kick la cambia, puede dejar de funcionar. Los follows y los KICKs no se publican aquí
// (solo llegan por webhooks oficiales, que necesitan una URL pública).
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36',
  'Content-Type': 'application/json',
  Accept: 'application/json'
};

const parse = d => {
  if (typeof d !== 'string') return d;
  try { return JSON.parse(d); } catch { return d; }
};

export class KickBridge extends EventEmitter {
  constructor() {
    super();
    this.status = { state: 'disconnected', channel: '', error: '' };
    this.ws = null;
    this.slug = '';
    this.stopped = true;
    this.retry = 0;
    this.timers = new Set();
    this.seen = new Map(); // evita duplicados (el mismo evento llega por dos canales)
  }

  setStatus(patch) {
    Object.assign(this.status, patch);
    this.emit('status', { ...this.status });
  }

  later(fn, ms) {
    const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms);
    this.timers.add(t);
    return t;
  }

  async connect(slug) {
    slug = String(slug || '').trim().toLowerCase().replace(/^https?:\/\/(www\.)?kick\.com\//, '').replace(/[/?#].*$/, '');
    if (!/^[a-z0-9_-]{2,40}$/.test(slug)) throw new Error('Nombre de canal de Kick inválido.');
    this.disconnect();
    this.stopped = false;
    this.slug = slug;
    this.retry = 0;
    await this.open(true);
  }

  disconnect() {
    this.stopped = true;
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    if (this.ws) { this.ws.removeAllListeners(); try { this.ws.close(); } catch { /* */ } this.ws = null; }
    this.setStatus({ state: 'disconnected', error: '' });
  }

  async open(first = false) {
    if (this.stopped) return;
    this.setStatus({ state: 'connecting', channel: this.slug, error: '' });
    try {
      if (!this.chatroomId || first) {
        const r = await fetch(`https://kick.com/api/v2/channels/${this.slug}`, { headers: HEADERS });
        if (r.status === 404) throw new Error(`El canal “${this.slug}” no existe en Kick.`);
        if (!r.ok) throw new Error(`Kick respondió ${r.status} al buscar el canal.`);
        const ch = await r.json();
        this.chatroomId = ch.chatroom?.id;
        this.channelId = ch.id;
        this.displayName = ch.user?.username || this.slug;
        if (!this.chatroomId) throw new Error('No se encontró el chat del canal.');
      }
      const clientId = crypto.randomUUID();
      const connRes = await fetch('https://web.kick.com/api/v1/realtime/connection', {
        method: 'POST', headers: HEADERS,
        body: JSON.stringify({ client: { id: clientId, type: 'web' }, capabilities: { accepted_providers: [{ provider: 'centrifugo' }] } })
      });
      const conn = await connRes.json().catch(() => ({}));
      const url = conn?.data?.connections?.find(c => c.provider === 'centrifugo')?.credentials?.url;
      if (!url) throw new Error('Kick no ofreció un servidor en tiempo real.');
      const token = await this.guestToken(clientId);
      this.clientId = clientId;
      this.startSocket(url, token);
    } catch (err) {
      this.setStatus({ state: 'error', error: err.message });
      if (first) { this.stopped = true; throw err; }
      this.scheduleReconnect();
    }
  }

  async guestToken(clientId) {
    const r = await fetch('https://web.kick.com/api/v1/realtime/auth/connection', {
      method: 'POST', headers: HEADERS, body: JSON.stringify({ client_id: clientId })
    });
    const j = await r.json().catch(() => ({}));
    if (!j?.data?.token) throw new Error(`No se pudo obtener acceso al tiempo real de Kick (${r.status}).`);
    return j.data.token;
  }

  startSocket(url, token) {
    const ws = new WebSocket(url);
    this.ws = ws;
    let id = 0;
    const send = o => ws.readyState === 1 && ws.send(JSON.stringify({ id: ++id, ...o }));
    ws.on('open', () => send({ connect: { token, name: 'js' } }));
    ws.on('message', raw => {
      for (const line of String(raw).split('\n')) {
        if (!line.trim()) continue;
        let m;
        try { m = JSON.parse(line); } catch { continue; }
        if (Object.keys(m).length === 0) { ws.send('{}'); continue; } // ping del servidor
        if (m.connect) {
          this.retry = 0;
          send({ subscribe: { channel: `chatrooms.${this.chatroomId}.v2` } });
          send({ subscribe: { channel: `chatroom_${this.chatroomId}` } });
          this.setStatus({ state: 'connected', channel: this.displayName, error: '' });
          // Renovar el token antes de que caduque (dura ~45 min).
          const ttl = Number(m.connect.ttl) || 2700;
          if (m.connect.expires) this.later(() => this.refresh(send), Math.max(60, ttl * 0.75) * 1000);
          continue;
        }
        if (m.error && m.id === 1) this.setStatus({ state: 'error', error: `Kick rechazó la conexión: ${m.error.message || m.error.code}` });
        const pub = m.push?.pub;
        if (pub) this.onEvent(parse(pub.data));
      }
    });
    ws.on('close', () => {
      if (this.ws !== ws || this.stopped) return;
      this.setStatus({ state: 'connecting', error: 'Reconectando…' });
      this.scheduleReconnect();
    });
    ws.on('error', () => { /* el cierre se gestiona en 'close' */ });
  }

  async refresh(send) {
    try {
      const token = await this.guestToken(this.clientId);
      send({ refresh: { token } });
    } catch { this.ws?.close(); }
  }

  scheduleReconnect() {
    if (this.stopped) return;
    const ms = Math.min(60000, 2000 * 2 ** this.retry++);
    this.later(() => this.open(false), ms);
  }

  dedupe(key) {
    const now = Date.now();
    for (const [k, t] of this.seen) if (now - t > 60000) this.seen.delete(k);
    if (this.seen.has(key)) return true;
    this.seen.set(key, now);
    return false;
  }

  onEvent(msg) {
    const ev = String(msg?.event || '').replace(/^App\\Events\\/, '');
    const d = parse(msg?.data) || {};
    let alert = null;
    if (ev === 'ChatMessageEvent') {
      const s = d.sender || {};
      const badges = (s.identity?.badges || []).map(b => b.type);
      const content = String(d.content || '');
      if (!content || this.dedupe(`chat:${d.id}`)) return;
      this.emit('chat', {
        id: d.id, platform: 'kick', user: s.username || '', color: s.identity?.color || '',
        text: content.replace(/\[emote:\d+:([^\]]+)\]/g, '$1'), parts: kickParts(content),
        roles: {
          broadcaster: badges.includes('broadcaster'), mod: badges.includes('moderator'),
          vip: badges.includes('vip'), sub: badges.includes('subscriber') || badges.includes('og') || badges.includes('founder')
        }
      });
      return;
    }
    if (ev === 'SubscriptionEvent') {
      alert = { type: 'sub', user: d.username, amount: Number(d.months) || 1 };
    } else if (ev === 'GiftedSubscriptionsEvent') {
      if (d.chunk_details && Number(d.chunk_details.chunk_index) > 0) return; // los regalos grandes llegan en trozos
      const n = Number(d.gifted_total) || (Array.isArray(d.gifted_usernames) ? d.gifted_usernames.length : 1);
      alert = { type: 'gift', user: d.gifter_username || 'Anónimo', amount: n };
    } else if (ev === 'StreamHostEvent') {
      alert = { type: 'raid', user: d.host_username, amount: Number(d.number_viewers) || 0, message: d.optional_message || '' };
    }
    if (!alert?.user) return;
    if (this.dedupe(`${ev}:${alert.user}:${alert.amount}`)) return;
    this.emit('alert', { platform: 'kick', ...alert });
  }
}
