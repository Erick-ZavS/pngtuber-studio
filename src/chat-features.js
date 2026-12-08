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

    const text = plainText(m.parts).trim();
    const [first = '', ...rest] = text.split(/\s+/);
    const command = first.toLowerCase();
    if (command.startsWith('!') && this.deps.music?.onCommand(command, rest.join(' '), m)) return;
    if (c.streak.enabled) this.trackStreak(m, c.streak);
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
