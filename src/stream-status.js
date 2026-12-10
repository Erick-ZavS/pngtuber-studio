// Estado del directo: si estás en directo, desde cuándo y en qué categoría (Twitch y Kick).
// Se consulta cada minuto (Twitch con tu sesión; Kick con la página pública del canal).
// Sirve para esconder la mascota mientras juegas y para retrasar las peleas automáticas al empezar.
import { EventEmitter } from 'node:events';
import { isGameCategory } from '../public/shared/defaults.js';

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36',
  Accept: 'application/json'
};
const EVERY_MS = 60_000;

export class StreamStatus extends EventEmitter {
  // deps: { twitch (con helix y auth), kickSlug: () => string, cfg: () => config.stream }
  constructor(deps) {
    super();
    this.deps = deps;
    this.state = { twitch: null, kick: null }; // { live, category, startedAt, at }
    this.timer = setInterval(() => this.poll(), EVERY_MS);
    setTimeout(() => this.poll(), 4000);
  }

  async pollTwitch() {
    const t = this.deps.twitch;
    if (!t.auth?.userId) return null;
    const id = t.auth.userId;
    const s = (await t.helix('GET', `/streams?user_id=${id}`)).data?.[0];
    if (s) return { live: true, category: s.game_name || '', startedAt: Date.parse(s.started_at) || Date.now() };
    const c = (await t.helix('GET', `/channels?broadcaster_id=${id}`)).data?.[0];
    return { live: false, category: c?.game_name || '', startedAt: 0 };
  }

  async pollKick() {
    const slug = this.deps.kickSlug();
    if (!slug) return null;
    const r = await fetch(`https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`, { headers: HEADERS, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`Kick ${r.status}`);
    const ch = await r.json();
    const ls = ch.livestream;
    if (ls?.is_live) {
      return { live: true, category: ls.categories?.[0]?.name || '', startedAt: Date.parse(String(ls.start_time || ls.created_at || '').replace(' ', 'T') + (/[Z+]/.test(ls.start_time || '') ? '' : 'Z')) || Date.now() };
    }
    return { live: false, category: ch.recent_categories?.[0]?.name || '', startedAt: 0 };
  }

  async poll() {
    const before = JSON.stringify(this.summary());
    for (const [k, fn] of [['twitch', () => this.pollTwitch()], ['kick', () => this.pollKick()]]) {
      try {
        const s = await fn();
        // Si ya estaba en directo, se respeta la hora de inicio que teníamos.
        if (s?.live && this.state[k]?.live && this.state[k].startedAt) s.startedAt = Math.min(s.startedAt, this.state[k].startedAt);
        this.state[k] = s ? { ...s, at: Date.now() } : null;
      } catch (err) {
        // Un fallo de red no cambia el estado (se vuelve a probar en un minuto).
        if (this.state[k]) this.state[k].error = err.message;
      }
    }
    const now = this.summary();
    if (JSON.stringify(now) !== before) this.emit('change', now);
  }

  // Lo que importa al resto de la app: en directo (en alguna plataforma), desde cuándo y si es un juego.
  summary() {
    const c = this.deps.cfg();
    const list = [this.state.twitch, this.state.kick].filter(Boolean);
    const live = list.filter(s => s.live);
    const main = live[0] || list[0] || null;
    const category = main?.category || '';
    const auto = isGameCategory(category, c.nonGameCategories);
    return {
      live: live.length > 0,
      startedAt: live.length ? Math.min(...live.map(s => s.startedAt || Date.now())) : 0,
      category,
      isGame: c.forceGame === 'game' ? true : c.forceGame === 'chat' ? false : auto,
      autoIsGame: auto,
      forced: c.forceGame,
      twitch: this.state.twitch ? { live: this.state.twitch.live, category: this.state.twitch.category } : null,
      kick: this.state.kick ? { live: this.state.kick.live, category: this.state.kick.category } : null
    };
  }

  liveForMs() {
    const s = this.summary();
    return s.live ? Date.now() - s.startedAt : 0;
  }

  stop() { clearInterval(this.timer); }
}
