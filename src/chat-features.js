import { plainText } from './chat.js';
import { MASCOT_GESTURES, fillCommandText } from '../public/shared/defaults.js';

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
    this.deps.games?.onChat(m);
    this.log.push({ platform: m.platform, user: m.user, color: m.color, parts: m.parts, roles: m.roles || {}, at: Date.now() });
    if (this.log.length > 60) this.log.shift();
    this.deps.broadcast({ type: 'chatMessage', message: this.log[this.log.length - 1] });
    for (const p of m.parts) {
      if (p.t !== 'emote') continue;
      this.recentEmotes.delete(p.name);
      this.recentEmotes.set(p.name, p.url);
      if (this.recentEmotes.size > 60) this.recentEmotes.delete(this.recentEmotes.keys().next().value);
    }
    if (!c.enabled) return;
    const text = plainText(m.parts).trim();
    // Una respuesta del propio bot que vuelve por el chat: ni se lee en voz alta ni es un comando.
    if (this.deps.isEcho?.(m, text)) return;
    this.deps.tts?.onMessage(m); // voz del chat (decide ella si lo lee)

    const [first = '', ...rest] = text.split(/\s+/);
    const command = first.toLowerCase();
    if (command.startsWith('!') && this.deps.music?.onCommand(command, rest.join(' '), m)) return;
    if (command.startsWith('!') && this.deps.games?.onCommand(command, rest, m)) return;
    if (command.startsWith('!') && this.deps.dota?.onCommand(command, m, rest)) return;
    // Otros módulos (título del directo, alertas, Left 4 Dead 2…): cada uno devuelve true si era suyo.
    if (command.startsWith('!') && (this.deps.handlers || []).some(h => h(command, rest, m))) return;
    if (command.startsWith('!') && this.customCommand(command, rest, m)) return;
    if (c.mascot.enabled && command === c.mascot.command) { this.mascotCommand(rest[0], m, c.mascot); return; }
    if (c.streak.enabled) this.trackStreak(m, c.streak);
  }

  // Comandos propios («!redes», «!dado»…). Devuelve true si era uno de ellos.
  // Con {count} en la respuesta: cada uso suma 1; tú y los mods podéis usar «!cmd +», «!cmd -», «!cmd = 5» o «!cmd reset».
  customCommand(command, args, m) {
    const list = this.deps.cfg().chat.commands || [];
    const cmd = list.find(x => x.enabled && (x.command === command || x.aliases.split(' ').includes(command)));
    if (!cmd) return false;
    const roles = m.roles || {}, boss = roles.broadcaster || roles.mod;
    if (!allowed(cmd.who, roles)) return true;
    const counts = /\{count\}/.test(cmd.response);
    const a0 = String(args[0] || '').toLowerCase();
    if (counts && boss && /^(\+|-|=|reset)$/.test(a0)) {
      const n = a0 === '+' ? cmd.count + 1 : a0 === '-' ? Math.max(0, cmd.count - 1) : a0 === 'reset' ? 0 : Math.max(0, Math.round(Number(args[1]) || 0));
      this.deps.setCommandCount?.(cmd.id, n);
      this.deps.reply(m.platform, fillCommandText(cmd.response, { user: m.user, args: [], count: n }));
      return true;
    }
    const now = Date.now();
    this.cmdCd ??= new Map();
    if (!boss) {
      if (now - (this.cmdCd.get(cmd.id) || 0) < cmd.cooldownSec * 1000) return true;
      const uk = `${cmd.id}:${String(m.user).toLowerCase()}`;
      if (cmd.userCooldownSec && now - (this.cmdCd.get(uk) || 0) < cmd.userCooldownSec * 1000) return true;
      this.cmdCd.set(uk, now);
    }
    this.cmdCd.set(cmd.id, now);
    let count = cmd.count;
    if (counts) { count++; this.deps.setCommandCount?.(cmd.id, count); }
    const text = fillCommandText(cmd.response, { user: m.user, args, count });
    if (text.trim()) this.deps.reply(m.platform, text);
    this.deps.broadcast({ type: 'commandUsed', id: cmd.id, user: m.user, platform: m.platform, text });
    return true;
  }

  // «!mascota baila»: la mascota hace ese gesto (sin nombre, uno al azar). Con espera por persona.
  mascotCommand(word, m, cfg) {
    const now = Date.now(), who = String(m.user || '').toLowerCase();
    this.mascotCd ??= new Map();
    if (now - (this.mascotCd.get(who) || 0) < cfg.cooldownSec * 1000) return;
    if (now - (this.mascotCd.get('*') || 0) < 1500) return;
    const plain = s => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
    const w = plain(word);
    const g = w ? MASCOT_GESTURES.find(x => x.names.some(n => plain(n) === w)) : MASCOT_GESTURES[Math.floor(Math.random() * MASCOT_GESTURES.length)];
    if (!g) {
      if (!this.mascotHelpAt || now - this.mascotHelpAt > 60000) {
        this.mascotHelpAt = now;
        this.deps.reply(m.platform, `Gestos: ${MASCOT_GESTURES.map(x => x.names[0]).join(', ')}`);
      }
      return;
    }
    this.mascotCd.set(who, now); this.mascotCd.set('*', now);
    this.deps.broadcast({ type: 'mascot', gesture: g.id, user: m.user });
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
