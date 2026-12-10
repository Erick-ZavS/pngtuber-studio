// Metas: barras que suman donaciones (bits de Twitch, KICKs de Kick, subs, seguidores) o se llenan a mano.
// Al llegar a la meta se avisa al overlay para la celebración.
import { normalizeGoal } from '../public/shared/defaults.js';

export class Goals {
  // deps: { cfg: () => config.goals, save(), broadcast(msg) }
  constructor(deps) {
    this.deps = deps;
  }

  get items() { return this.deps.cfg().items; }
  find(id) { return this.items.find(g => g.id === id) || null; }
  payload() { return { type: 'goals', goals: this.items, now: Date.now() }; }

  // Cuánto suma una alerta a una meta según su fuente (0 = nada).
  static amountFor(goal, ev) {
    const n = Number(ev.amount) || 0;
    switch (goal.source) {
      case 'donations': return ev.type === 'cheer' ? n : 0;
      case 'bits': return ev.type === 'cheer' && ev.platform === 'twitch' ? n : 0;
      case 'kicks': return ev.type === 'cheer' && ev.platform === 'kick' ? n : 0;
      case 'subs': return ev.type === 'gift' ? Math.max(1, n) : ev.type === 'sub' ? 1 : 0;
      case 'follows': return ev.type === 'follow' ? 1 : 0;
      default: return 0;
    }
  }

  // Alerta real de Twitch o Kick (las pruebas de alertas no cuentan).
  onAlert(ev) {
    if (ev.test) return;
    for (const g of this.items) {
      const n = Goals.amountFor(g, ev);
      if (n > 0) this.add(g.id, n, ev.user, false);
    }
  }

  add(id, amount, user = '', manual = true) {
    const g = this.find(id);
    if (!g) throw new Error('Esa meta no existe.');
    const n = Number(amount);
    if (!Number.isFinite(n) || n === 0) throw new Error('Cantidad inválida.');
    const before = g.current;
    g.current = Math.max(-1e9, Math.min(1e9, Math.round((g.current + n) * 100) / 100));
    g.last = { user: String(user || (manual ? '' : 'Anónimo')).slice(0, 40), amount: n, at: Date.now() };
    const reached = before < g.target && g.current >= g.target;
    if (reached) g.reachedAt = Date.now();
    if (g.current < g.target && g.reachedAt) g.reachedAt = 0; // si se resta por debajo, vuelve a estar pendiente
    this.changed({ id, amount: n, user: g.last.user, reached });
    if (reached && g.whenReached === 'reset') {
      // Empieza de nuevo cuando termina la celebración (lo que sobró pasa a la nueva vuelta).
      setTimeout(() => { const x = this.find(id); if (x && x.current >= x.target) { x.current -= x.target; x.reachedAt = 0; x.last = null; this.changed(null); } }, (g.celebrateSec + 2) * 1000);
    }
    return g;
  }

  set(id, value) {
    const g = this.find(id);
    if (!g) throw new Error('Esa meta no existe.');
    const n = Number(value);
    if (!Number.isFinite(n)) throw new Error('Cantidad inválida.');
    const before = g.current;
    g.current = Math.round(n * 100) / 100;
    const reached = before < g.target && g.current >= g.target;
    g.reachedAt = g.current >= g.target ? (reached ? Date.now() : g.reachedAt || Date.now()) : 0;
    this.changed({ id, amount: g.current - before, user: '', reached });
    return g;
  }

  reset(id) {
    const g = this.find(id);
    if (!g) throw new Error('Esa meta no existe.');
    g.current = 0; g.reachedAt = 0; g.last = null;
    this.changed(null);
    return g;
  }

  // Probar la celebración sin tocar la cantidad.
  celebrate(id) {
    const g = this.find(id);
    if (!g) throw new Error('Esa meta no existe.');
    this.deps.broadcast({ ...this.payload(), event: { id, amount: 0, user: '', reached: true, test: true } });
  }

  replaceAll(items) {
    const old = new Map(this.items.map(g => [g.id, g]));
    // La cantidad y el historial los manda el servidor: el panel solo cambia el diseño y la meta.
    this.deps.cfg().items = (Array.isArray(items) ? items : []).slice(0, 12).map(x => {
      const prev = old.get(x?.id);
      const g = normalizeGoal({ ...x, ...(prev ? { current: prev.current, last: prev.last, reachedAt: prev.reachedAt } : {}) });
      if (g.current < g.target) g.reachedAt = 0;
      return g;
    });
    this.changed(null);
    return this.items;
  }

  changed(event) {
    this.deps.save();
    this.deps.broadcast(event ? { ...this.payload(), event } : this.payload());
  }
}
