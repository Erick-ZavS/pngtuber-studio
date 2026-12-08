import { EventEmitter } from 'node:events';
import WebSocket from 'ws';

// Chat de Twitch por IRC (WebSocket). Para leer no hace falta cuenta (usuario anónimo «justinfan»).
// Si la sesión de Twitch tiene el permiso chat:edit, el bot también puede responder en el chat.
const IRC = 'wss://irc-ws.chat.twitch.tv:443';

export const twitchEmoteUrl = id => `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/3.0`;
export const kickEmoteUrl = id => `https://files.kick.com/emotes/${id}/fullsize`;

// Mensaje de chat normalizado:
// { id, platform, user, color, text, parts: [{ t: 'text', v } | { t: 'emote', name, url }], roles: { broadcaster, mod, vip, sub } }

function parseTags(raw) {
  const tags = {};
  for (const kv of raw.split(';')) {
    const i = kv.indexOf('=');
    tags[kv.slice(0, i)] = kv.slice(i + 1).replace(/\\s/g, ' ').replace(/\\:/g, ';').replace(/\\\\/g, '\\');
  }
  return tags;
}

// Twitch indica los emotes por posiciones (en caracteres Unicode, no en unidades UTF-16).
function twitchParts(text, emotesTag) {
  const chars = Array.from(text);
  const spans = [];
  for (const group of String(emotesTag || '').split('/')) {
    const [id, ranges] = group.split(':');
    if (!id || !ranges) continue;
    for (const r of ranges.split(',')) {
      const [a, b] = r.split('-').map(Number);
      if (Number.isFinite(a) && Number.isFinite(b)) spans.push({ a, b, id });
    }
  }
  spans.sort((x, y) => x.a - y.a);
  const parts = [];
  let pos = 0;
  for (const s of spans) {
    if (s.a > pos) parts.push({ t: 'text', v: chars.slice(pos, s.a).join('') });
    parts.push({ t: 'emote', name: chars.slice(s.a, s.b + 1).join(''), url: twitchEmoteUrl(s.id) });
    pos = s.b + 1;
  }
  if (pos < chars.length) parts.push({ t: 'text', v: chars.slice(pos).join('') });
  return parts;
}

// Kick escribe los emotes dentro del texto: [emote:37226:KEKW]
export function kickParts(content) {
  const parts = [];
  const re = /\[emote:(\d+):([^\]]{1,60})\]/g;
  let last = 0, m;
  while ((m = re.exec(content))) {
    if (m.index > last) parts.push({ t: 'text', v: content.slice(last, m.index) });
    parts.push({ t: 'emote', name: m[2], url: kickEmoteUrl(m[1]) });
    last = re.lastIndex;
  }
  if (last < content.length) parts.push({ t: 'text', v: content.slice(last) });
  return parts;
}

export const plainText = parts => parts.map(p => (p.t === 'text' ? p.v : p.name)).join('');

export class TwitchChat extends EventEmitter {
  constructor() {
    super();
    this.status = { state: 'disconnected', channel: '', canReply: false, error: '' };
    this.ws = null;
    this.stopped = true;
    this.retry = 0;
    this.timer = null;
  }

  setStatus(patch) {
    Object.assign(this.status, patch);
    this.emit('status', { ...this.status });
  }

  // auth: { login, accessToken, scopes } (opcional, para poder responder)
  connect(channel, auth) {
    channel = String(channel || '').toLowerCase().replace(/^#/, '');
    if (!/^[a-z0-9_]{2,25}$/.test(channel)) throw new Error('Canal de Twitch inválido para el chat.');
    this.disconnect();
    this.channel = channel;
    this.auth = auth?.accessToken && auth.scopes?.includes('chat:edit') && auth.login ? auth : null;
    this.stopped = false;
    this.retry = 0;
    this.open();
  }

  disconnect() {
    this.stopped = true;
    clearTimeout(this.timer);
    if (this.ws) { this.ws.removeAllListeners(); this.ws.on('error', () => {}); try { this.ws.close(); } catch { /* */ } this.ws = null; }
    this.setStatus({ state: 'disconnected', error: '' });
  }

  open() {
    if (this.stopped) return;
    this.setStatus({ state: 'connecting', channel: this.channel, canReply: !!this.auth, error: '' });
    const ws = new WebSocket(IRC);
    this.ws = ws;
    ws.on('open', () => {
      ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
      if (this.auth) { ws.send(`PASS oauth:${this.auth.accessToken}`); ws.send(`NICK ${this.auth.login}`); }
      else ws.send(`NICK justinfan${Math.floor(10000 + Math.random() * 80000)}`);
      ws.send(`JOIN #${this.channel}`);
    });
    ws.on('message', raw => {
      for (const line of String(raw).split('\r\n')) if (line) this.onLine(line);
    });
    ws.on('close', () => {
      if (this.ws !== ws || this.stopped) return;
      this.setStatus({ state: 'connecting', error: 'Reconectando…' });
      this.timer = setTimeout(() => this.open(), Math.min(60000, 2000 * 2 ** this.retry++));
    });
    ws.on('error', () => { /* se gestiona en 'close' */ });
  }

  onLine(line) {
    if (line.startsWith('PING')) { this.ws?.send(line.replace('PING', 'PONG')); return; }
    let tags = {}, rest = line;
    if (rest.startsWith('@')) {
      const i = rest.indexOf(' ');
      tags = parseTags(rest.slice(1, i));
      rest = rest.slice(i + 1);
    }
    const m = /^:(\S+) (\S+)(?: (\S+))?(?: :(.*))?$/.exec(rest);
    if (!m) return;
    const [, prefix, command, , trailing = ''] = m;
    if (command === 'JOIN' && prefix.startsWith(this.auth?.login || 'justinfan')) {
      this.retry = 0;
      this.setStatus({ state: 'connected', error: '' });
    } else if (command === 'NOTICE' && /authentication failed|improperly formatted auth/i.test(trailing)) {
      // El token no sirve para el chat: seguir solo leyendo.
      this.auth = null;
      this.setStatus({ canReply: false });
      this.ws?.close();
    } else if (command === 'PRIVMSG') {
      let text = trailing;
      if (text.startsWith('\u0001ACTION ')) text = text.slice(8, -1); // /me
      const badges = String(tags.badges || '');
      this.emit('message', {
        id: tags.id || `${Date.now()}`,
        platform: 'twitch',
        user: tags['display-name'] || prefix.split('!')[0],
        color: tags.color || '',
        text,
        parts: twitchParts(text, tags.emotes),
        roles: {
          broadcaster: badges.includes('broadcaster/'),
          mod: tags.mod === '1' || badges.includes('moderator/'),
          vip: badges.includes('vip/'),
          sub: tags.subscriber === '1' || badges.includes('subscriber/') || badges.includes('founder/')
        }
      });
    }
  }

  say(text) {
    if (!this.auth || this.ws?.readyState !== 1) return false;
    this.ws.send(`PRIVMSG #${this.channel} :${String(text).replace(/[\r\n]+/g, ' ').slice(0, 450)}`);
    return true;
  }
}
