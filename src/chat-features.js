import { plainText } from './chat.js';

// Funciones que reaccionan al chat de Twitch y Kick:
//  - !sticker <emote|nombre> [arriba|abajo|izquierda|derecha|centro]: pone un emote o sticker en pantalla
//  - !decir <texto>: muestra un globo de texto con el nombre de quien lo escribe
//  - Rachas: cuando varios mensajes seguidos llevan el mismo emote, aparece un contador animado
//  - Guarda los emotes recientes para la «lluvia de emotes» de las alertas
const POSITIONS = { arriba: 'top', abajo: 'bottom', izquierda: 'left', derecha: 'right', centro: 'center', top: 'top', bottom: 'bottom', left: 'left', right: 'right', center: 'center' };

export function allowed(who, roles) {
  if (roles.broadcaster || roles.mod) return true;
  if (who === 'mods') return false;
  if (who === 'subs') return roles.sub || roles.vip;
  return true;
}

export class ChatFeatures {
  // deps: { cfg: () => config, broadcast(msg), reply(platform, text), music }
  constructor(deps) {
    this.deps = deps;
    this.cooldowns = new Map(); // `${platform}:${user}:${cmd}` -> hora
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

    const text = plainText(m.parts).trim();
    const [first = '', ...rest] = text.split(/\s+/);
    const command = first.toLowerCase();
    if (command.startsWith('!')) {
      if (this.deps.music?.onCommand(command, rest.join(' '), m)) return;
      const s = c.stickers;
      if (s.enabled && command === s.command) return this.sticker(m, s);
      if (s.enabled && command === s.textCommand) return this.say(m, s, text.slice(first.length).trim());
    }
    if (c.streak.enabled) this.trackStreak(m, c.streak);
  }

  // Devuelve true si el usuario aún está en espera para ese comando.
  coolingDown(m, key, seconds) {
    if (m.roles.broadcaster || m.roles.mod || !seconds) return false;
    const k = `${m.platform}:${m.user.toLowerCase()}:${key}`;
    const now = Date.now();
    if (now - (this.cooldowns.get(k) || 0) < seconds * 1000) return true;
    this.cooldowns.set(k, now);
    if (this.cooldowns.size > 2000) this.cooldowns.clear();
    return false;
  }

  sticker(m, s) {
    if (!allowed(s.who, m.roles) || this.coolingDown(m, 'sticker', s.cooldown)) return;
    const words = plainText(m.parts).trim().split(/\s+/).slice(1);
    const place = POSITIONS[words.at(-1)?.toLowerCase()] || 'random';
    let url = m.parts.find(p => p.t === 'emote')?.url;
    let name = m.parts.find(p => p.t === 'emote')?.name;
    if (!url) {
      const want = (words[0] || '').toLowerCase();
      const found = s.custom.find(x => x.name === want);
      if (found) ({ url, name } = found);
      else if (want && this.recentEmotes.has(want)) url = this.recentEmotes.get(name = want);
    }
    if (!url) {
      if (s.custom.length) this.deps.reply(m.platform, `@${m.user} usa ${s.command} con un emote o uno de estos stickers: ${s.custom.slice(0, 15).map(x => x.name).join(', ')}`);
      return;
    }
    this.deps.broadcast({ type: 'chatOverlay', item: { kind: 'sticker', id: `${Date.now()}${Math.random()}`, url, name, user: m.user, platform: m.platform, place, size: s.size, duration: s.duration, max: s.max } });
  }

  say(m, s, rawText) {
    if (!rawText || !allowed(s.who, m.roles) || this.coolingDown(m, 'text', s.cooldown)) return;
    // Quitar el comando de las partes y los enlaces.
    const parts = structuredClone(m.parts);
    const head = parts[0];
    if (head?.t === 'text') head.v = head.v.replace(/^\s*\S+\s*/, '');
    for (const p of parts) if (p.t === 'text') p.v = p.v.replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, '[enlace]');
    let n = 0;
    const cut = [];
    for (const p of parts) {
      if (n >= 140) break;
      if (p.t === 'text') { cut.push({ t: 'text', v: p.v.slice(0, 140 - n) }); n += p.v.length; } else { cut.push(p); n += 2; }
    }
    this.deps.broadcast({ type: 'chatOverlay', item: { kind: 'text', id: `${Date.now()}${Math.random()}`, parts: cut, user: m.user, color: m.color, platform: m.platform, duration: s.duration + 2, max: s.max } });
  }

  trackStreak(m, cfg) {
    const names = [...new Set(m.parts.filter(p => p.t === 'emote').map(p => p.name))];
    const st = this.streak;
    if (st && names.includes(st.name)) {
      st.count++;
      st.users.add(m.user.toLowerCase());
      st.last = Date.now();
    } else if (names.length) {
      this.endStreak();
      const first = m.parts.find(p => p.t === 'emote');
      this.streak = { name: first.name, url: first.url, count: 1, users: new Set([m.user.toLowerCase()]), last: Date.now(), shown: false };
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
