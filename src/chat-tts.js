import { allowed } from './chat-features.js';

// Voz del chat: lee en voz alta los mensajes de Twitch y Kick.
// El servidor limpia cada mensaje (sin comandos, enlaces, emotes, risas infinitas…), genera el audio
// con las voces de Windows y lo manda a las páginas /tts.html (fuente de navegador en OBS), que lo
// reproducen en orden y mueven a la mascota (el avatar con la fuente «Voz del chat»).

const URL_RE = /\b(?:https?:\/\/|www\.)\S+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|tv|gg|io|me|co|es|mx|ar|cl|pe|ly|be|link|xyz|app|dev|live|stream|info|store|shop)(?:\/\S*)?/gi;
const EMOJI_RE = /\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier}|‍\p{Extended_Pictographic}️?)*|[\u{1F1E6}-\u{1F1FF}]{2}|️|\p{Emoji_Modifier}/gu;

const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
export const ignoredList = text => String(text || '').split(/[\s,;]+/).map(x => fold(x).replace(/^@/, '')).filter(Boolean);

// Nombre de usuario legible: «el_pepe_123» -> «el pepe»
export function speakableName(user) {
  const n = String(user || '').replace(/[_.\-]+/g, ' ').replace(/\d{3,}$/, '').replace(/\s+/g, ' ').trim();
  return n || String(user || '');
}

// Texto que se lee de un mensaje, o '' si no hay que leerlo.
export function ttsMessageText(m, c) {
  const raw = m.parts.map(p => (p.t === 'text' ? p.v : ` ${p.name} `)).join('').trim();
  if (!raw) return '';
  if (c.skipCommands && /^[!/]/.test(raw)) return '';
  let text = m.parts.map(p => (p.t === 'text' ? p.v : c.readEmotes ? ` ${p.name} ` : ' ')).join('');
  text = text.replace(URL_RE, c.skipLinks ? ' ' : ' enlace ');
  if (!c.readEmojis) text = text.replace(EMOJI_RE, ' ');
  text = text
    .replace(/@(\w+)/g, (_, u) => speakableName(u))                     // @usuario -> usuario
    .replace(/(\p{L}{1,4}?)\1{3,}/gu, '$1$1$1')                        // jajajajajaja -> jajaja
    .replace(/(.)\1{3,}/gu, '$1$1$1')                                  // siiiiiii -> siii
    .replace(/([!?¡¿.,])\1+/g, '$1')                                    // !!!! -> !
    .replace(/\s+/g, ' ')
    .trim();
  if (!/[\p{L}\p{N}]/u.test(text)) return '';                           // solo símbolos o nada
  if (text.length > c.maxChars) text = text.slice(0, c.maxChars).replace(/\s+\S*$/, '') + '…';
  if (!c.readNames) return text;
  return String(c.template || '{user} dice: {message}').replace(/\{(\w+)\}/g, (_, k) => ({
    user: speakableName(m.user), message: text, platform: m.platform === 'kick' ? 'Kick' : 'Twitch'
  })[k] ?? '').trim();
}

export class ChatTts {
  // deps: { cfg: () => config.chat.tts, tts: Tts, broadcast(msg) }
  constructor(deps) {
    this.deps = deps;
    this.pending = [];   // mensajes esperando su audio
    this.busy = false;
    this.players = 0;    // páginas /tts.html abiertas
    this.seq = 0;
    this.last = [];      // últimos leídos (para el panel)
  }

  // ¿Hay que leer este mensaje del chat?
  wants(m) {
    const c = this.deps.cfg();
    if (!c.enabled) return false;
    if (c.platforms[m.platform] === false) return false;
    if (!allowed(c.who, m.roles || {})) return false;
    if (ignoredList(c.ignore).includes(fold(m.user))) return false;
    return true;
  }

  onMessage(m) {
    if (!this.wants(m)) return;
    const text = ttsMessageText(m, this.deps.cfg());
    if (text) this.enqueue({ text, user: m.user, platform: m.platform, color: m.color || '' });
  }

  enqueue(item) {
    const c = this.deps.cfg();
    item.id = `t${++this.seq}`;
    this.pending.push(item);
    // Si el chat va muy rápido se descartan los más viejos (no tiene sentido leer con un minuto de retraso).
    while (this.pending.length > c.maxQueue) this.pending.shift();
    this.pump();
    return item;
  }

  async pump() {
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.pending.length) {
        const item = this.pending.shift();
        const c = this.deps.cfg();
        let url = null;
        if (this.deps.tts.available) {
          const file = await this.deps.tts.speak(item.text, { voice: c.voice, rate: c.rate }).catch(e => { console.warn('[voz del chat]', e.message); return null; });
          url = file ? `/tts/${file}` : null;
        }
        const out = { ...item, url, at: Date.now() };
        this.last.push(out);
        if (this.last.length > 20) this.last.shift();
        this.deps.broadcast({ type: 'chatTts', item: out });
      }
    } finally { this.busy = false; }
  }

  skip() { this.deps.broadcast({ type: 'chatTtsControl', action: 'skip' }); }
  clear() { this.pending = []; this.deps.broadcast({ type: 'chatTtsControl', action: 'clear' }); }
}
