import { plainText } from './chat.js';

// Funciones que reaccionan al chat de Twitch y Kick:
//  - Comandos del bot de música
//  - Rachas: cuando varios mensajes seguidos llevan el mismo emote, aparece un contador animado
//  - Guarda los emotes recientes (para la lluvia de emotes de las alertas y la pantalla de moderadores)
// El chat normal NO puede escribir ni poner stickers en pantalla: eso es solo para moderadores con enlace.
export function allowed(who, roles) {
  if (roles.broadcaster || roles.mod) return true;
  if (who === 'mods') return false;
  if (who === 'subs') return roles.sub || roles.vip;
  return true;
}

// Emojis de texto (😂, 🔥, 👍🏽, 🏳️‍🌈…) como «emotes» para las rachas: se dibujan con la fuente de emojis del sistema.
const EMOJI_RE = /\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic}\uFE0F?)*|[\u{1F1E6}-\u{1F1FF}]{2}/gu;
export const emojiUrl = ch => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="50" y="56" font-size="80" text-anchor="middle" dominant-baseline="middle" font-family="Segoe UI Emoji,Apple Color Emoji,Noto Color Emoji,sans-serif">${ch}</text></svg>`)}`;
function streakTokens(parts, emojis) {
  const out = [];
  for (const p of parts) {
    if (p.t === 'emote') out.push({ name: p.name, url: p.url });
    else if (emojis) for (const ch of String(p.v || '').match(EMOJI_RE) || []) out.push({ name: ch, url: emojiUrl(ch) });
  }
  return out;
}

export class ChatFeatures {
  // deps: { cfg: () => config, broadcast(msg), reply(platform, text), music }
  constructor(deps) {
    this.deps = deps;
    this.recentEmotes = new Map(); // nombre -> url (los últimos vistos)
    this.streak = null;          // { name, url, count, users, last, shown }
    this.streakTimer = null;
    this.log = [];               // últimos mensajes para el panel
  }

  onMessage(m) {
    const c = this.deps.cfg().chat;
    this.log.push({ platform: m.platform, user: m.user, color: m.color, parts: m.parts, at: Date.now() });
    if (this.log.length > 60) this.log.shift();
    this.deps.broadcast({ type: 'chatMessage', message: this.log[this.log.length - 1] });
    for (const p of m.parts) {
      if (p.t !== 'emote') continue;
      this.recentEmotes.delete(p.name);
      this.recentEmotes.set(p.name, p.url);
      if (this.recentEmotes.size > 60) this.recentEmotes.delete(this.recentEmotes.keys().next().value);
    }
    if (!c.enabled) return;
    this.deps.tts?.onMessage(m); // voz del chat (decide ella si lo lee)

    const text = plainText(m.parts).trim();
    const [first = '', ...rest] = text.split(/\s+/);
    const command = first.toLowerCase();
    if (command.startsWith('!') && this.deps.music?.onCommand(command, rest.join(' '), m)) return;
    if (c.streak.enabled) this.trackStreak(m, c.streak);
  }

  trackStreak(m, cfg) {
    // Cuenta cada emote (y emoji) del mensaje: «Kappa Kappa Kappa» suma 3 (con un tope por mensaje).
    const found = new Map(); // nombre -> { url, n }
    for (const e of streakTokens(m.parts, cfg.emojis)) {
      const f = found.get(e.name);
      if (f) f.n++; else found.set(e.name, { url: e.url, n: 1 });
    }
    const add = name => Math.min(cfg.perMessage, found.get(name).n);
    const st = this.streak;
    if (st && found.has(st.name)) {
      st.count += add(st.name);
      st.users.add(m.user.toLowerCase());
      st.last = Date.now();
    } else if (found.size) {
      this.endStreak();
      // Empieza con el que más se repite en el mensaje (el primero si empatan).
      let best = null;
      for (const [name, f] of found) if (!best || f.n > best.n) best = { name, ...f };
      this.streak = { name: best.name, url: best.url, count: add(best.name), users: new Set([m.user.toLowerCase()]), last: Date.now(), shown: false };
    } else if (st && cfg.strict) {
      this.endStreak();
      return;
    } else return;
    const s = this.streak;
    if (s.count >= cfg.min) {
      s.shown = true;
      this.deps.broadcast({ type: 'chatOverlay', item: { kind: 'streak', name: s.name, url: s.url, count: s.count, users: s.users.size } });
    }
    clearTimeout(this.streakTimer);
    this.streakTimer = setTimeout(() => this.endStreak(), cfg.gapSec * 1000);
  }

  endStreak() {
    clearTimeout(this.streakTimer);
    const s = this.streak;
    this.streak = null;
    if (s?.shown) this.deps.broadcast({ type: 'chatOverlay', item: { kind: 'streakEnd', name: s.name, url: s.url, count: s.count } });
  }

  // Emotes para la lluvia de una alerta: los del mensaje y, si no hay, los más recientes del chat.
  emotesFor(message) {
    const fromMsg = [];
    const re = /\[emote:(\d+):([^\]]+)\]/g;
    let mm;
    while ((mm = re.exec(message || ''))) fromMsg.push(`https://files.kick.com/emotes/${mm[1]}/fullsize`);
    for (const w of String(message || '').split(/\s+/)) if (this.recentEmotes.has(w)) fromMsg.push(this.recentEmotes.get(w));
    if (fromMsg.length) return [...new Set(fromMsg)].slice(0, 8);
    return [...this.recentEmotes.values()].slice(-8);
  }
}
