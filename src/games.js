// Juego de peleas: dos espectadores (muñequitos con su foto de perfil) pelean en /games.html.
// El ganador se elige al azar y el servidor prepara toda la pelea (golpes y daño) para que todas las
// fuentes de OBS vean exactamente lo mismo. Guarda victorias y peleas de cada persona en fights.json.
//
// Cómo empieza una pelea:
//   - Canje de puntos «Forzar pelea»: quien canjea contra un espectador al azar del chat.
//   - Comando «!pelea» (al azar) o «!pelea @nombre».
//   - Desde el panel (prueba) o automáticas cada X minutos entre gente del chat.
// «!victorias» / «!victorias @nombre»: cuántas ganó y cuántas peleó.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const INTRO_MS = 4300;   // presentación (1,3 s) + cuenta atrás 3-2-1 (3 s)
const STEP_MS = 950;     // cada golpe
const KO_MS = 2600;      // caída y celebración
const RECENT_MS = 30 * 60 * 1000;
const FAKE = ['Luna_Gamer', 'pixel_pro', 'ElModerador', 'Novato123', 'VipVanessa', 'GatoNinja'];
const COLORS = ['#ff6b8b', '#ffb547', '#5ee08f', '#4fd2e0', '#6ea8ff', '#a98bff', '#ff8be0', '#ffd23f'];
const keyOf = (platform, name) => `${platform || 'twitch'}:${String(name || '').toLowerCase()}`;
const cleanName = s => String(s || '').trim().replace(/^@+/, '').replace(/[^\p{L}\p{N}_.-]/gu, '').slice(0, 25);
const colorFor = name => { let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };

export class FightGame {
  // deps: { cfg: () => config.games.fight, chatCfg: () => config.chat, broadcast, reply(platform, text), dataDir, twitchUsers(logins) }
  constructor(deps) {
    this.deps = deps;
    this.file = path.join(deps.dataDir, 'fights.json');
    this.stats = { users: {} };
    try { this.stats = JSON.parse(fs.readFileSync(this.file, 'utf8')); if (!this.stats.users) this.stats.users = {}; } catch { /* primera vez */ }
    this.recent = new Map();   // clave -> { name, platform, color, at }
    this.pfp = new Map();      // clave -> url de la foto (o '' si no hay)
    this.queue = [];
    this.current = null;
    this.cooldowns = new Map();
    this.saveTimer = null;
    this.autoTimer = setInterval(() => this.autoTick(), 30_000);
    this.lastAuto = Date.now();
  }

  // ---------------- datos ----------------
  save() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      try { const tmp = this.file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(this.stats)); fs.renameSync(tmp, this.file); } catch (e) { console.warn('[peleas]', e.message); }
    }, 500);
  }
  user(platform, name) {
    const k = keyOf(platform, name);
    return this.stats.users[k] ||= { name, platform: platform || 'twitch', wins: 0, fights: 0 };
  }
  ranking(n = this.deps.cfg().rankingSize) {
    return Object.values(this.stats.users).filter(u => u.fights > 0)
      .sort((a, b) => b.wins - a.wins || (b.wins / b.fights) - (a.wins / a.fights) || b.fights - a.fights)
      .slice(0, n).map(u => ({ name: u.name, platform: u.platform, wins: u.wins, fights: u.fights, avatar: this.pfp.get(keyOf(u.platform, u.name)) || u.avatar || '' }));
  }
  resetStats() { this.stats = { users: {} }; this.save(); this.deps.broadcast({ type: 'fightRanking', ranking: [] }); }

  // ---------------- chat ----------------
  onChat(m) {
    if (!m?.user) return;
    const ignore = String(this.deps.chatCfg().tts?.ignore || '').toLowerCase().split(/[\s,]+/).filter(Boolean);
    if (ignore.includes(String(m.user).toLowerCase())) return;
    this.recent.set(keyOf(m.platform, m.user), { name: m.user, platform: m.platform || 'twitch', color: m.color || '', at: Date.now() });
    if (this.recent.size > 400) this.recent.delete(this.recent.keys().next().value);
  }
  // Devuelve true si el mensaje era un comando de juegos.
  onCommand(command, args, m) {
    const c = this.deps.cfg();
    if (!c.enabled) return false;
    if (command === c.statsCommand) {
      const name = cleanName(args[0]) || m.user;
      const u = this.stats.users[keyOf(m.platform, name)];
      if (!u?.fights) this.deps.reply(m.platform, `@${m.user} ${name === m.user ? 'todavía no has peleado' : `${name} todavía no ha peleado`}. ¡Prueba con ${c.command}!`);
      else {
        const pos = Object.values(this.stats.users).filter(x => x.fights).sort((a, b) => b.wins - a.wins).findIndex(x => x === u) + 1;
        this.deps.reply(m.platform, `🥊 ${u.name}: ${u.wins} ${u.wins === 1 ? 'victoria' : 'victorias'} en ${u.fights} ${u.fights === 1 ? 'pelea' : 'peleas'} (${Math.round((u.wins / u.fights) * 100)} %) · puesto #${pos}`);
      }
      return true;
    }
    if (command === c.command && c.chatChallenge) {
      const now = Date.now(), who = keyOf(m.platform, m.user);
      const isBoss = m.roles?.broadcaster || m.roles?.mod;
      if (!isBoss && now - (this.cooldowns.get(who) || 0) < c.cooldownSec * 1000) return true;
      this.cooldowns.set(who, now);
      const target = cleanName(args[0]);
      this.challenge({ name: m.user, platform: m.platform, color: m.color }, target ? { name: target, platform: m.platform } : null);
      return true;
    }
    return false;
  }
  // Canje de puntos: devuelve true si era el de «Forzar pelea».
  onRedeem(ev, sameReward) {
    const c = this.deps.cfg();
    if (!c.enabled || !c.reward || !sameReward(ev.reward, c.reward)) return false;
    const target = cleanName(String(ev.message || '').split(/\s+/)[0]);
    this.challenge({ name: ev.user, platform: ev.platform }, target && /^@/.test(String(ev.message || '').trim()) ? { name: target, platform: ev.platform } : null);
    return true;
  }

  // ---------------- peleas ----------------
  pickOpponent(me) {
    const now = Date.now(), mine = keyOf(me.platform, me.name);
    const pool = [...this.recent.entries()].filter(([k, r]) => k !== mine && now - r.at < RECENT_MS).map(([, r]) => r);
    if (pool.length) return pool[crypto.randomInt(pool.length)];
    const known = Object.values(this.stats.users).filter(u => keyOf(u.platform, u.name) !== mine);
    if (known.length) return known[crypto.randomInt(known.length)];
    return null;
  }
  challenge(a, b) {
    const opp = b?.name ? b : this.pickOpponent(a);
    if (!opp) { this.deps.reply(a.platform, `@${a.name} no hay nadie más en el chat para pelear 😅`); return null; }
    if (keyOf(opp.platform, opp.name) === keyOf(a.platform, a.name)) return null;
    return this.enqueue(a, opp);
  }
  // Prueba del panel: dos del chat (o nombres inventados si el chat está vacío).
  test(aName, bName) {
    const recent = [...this.recent.values()].sort((x, y) => y.at - x.at);
    const a = cleanName(aName) ? { name: cleanName(aName), platform: 'twitch' } : recent[0] || { name: FAKE[crypto.randomInt(3)], platform: 'twitch', test: true };
    let b = cleanName(bName) ? { name: cleanName(bName), platform: 'twitch' } : recent.find(r => keyOf(r.platform, r.name) !== keyOf(a.platform, a.name));
    if (!b) b = { name: FAKE[3 + crypto.randomInt(3)], platform: 'twitch', test: true };
    return this.enqueue(a, b, { test: !!(a.test || b.test) });
  }
  enqueue(a, b, extra = {}) {
    if (this.queue.length >= 6) return null;
    const f = { a, b, ...extra };
    this.queue.push(f);
    if (!this.current) this.next();
    return { queued: this.queue.length + (this.current ? 1 : 0) };
  }
  async next() {
    const f = this.queue.shift();
    if (!f) { this.current = null; return; }
    this.current = f;
    try { await this.play(f); } catch (e) { console.warn('[peleas]', e.message); }
    setTimeout(() => this.next(), 1500);
  }
  async fighter(p) {
    const k = keyOf(p.platform, p.name);
    if (!this.pfp.has(k) && p.platform === 'twitch' && !p.test) {
      try {
        const map = await this.deps.twitchUsers([p.name]);
        const u = map.get(String(p.name).toLowerCase());
        this.pfp.set(k, u?.avatar || '');
        if (u?.displayName) p.name = u.displayName;
        if (u?.avatar) { const s = this.stats.users[k]; if (s) s.avatar = u.avatar; }
      } catch { this.pfp.set(k, ''); }
    }
    return { name: p.name, platform: p.platform || 'twitch', color: /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : colorFor(p.name), avatar: this.pfp.get(k) || this.stats.users[k]?.avatar || '' };
  }
  async play(f) {
    const c = this.deps.cfg();
    const [A, B] = await Promise.all([this.fighter(f.a), this.fighter(f.b)]);
    const winner = crypto.randomInt(2) ? 'a' : 'b';
    const script = makeScript(winner);
    const fight = { id: crypto.randomUUID(), a: A, b: B, winner, script, introMs: INTRO_MS, stepMs: STEP_MS, koMs: KO_MS, at: Date.now(), test: !!f.test };
    const duration = INTRO_MS + script.length * STEP_MS + KO_MS;
    this.deps.broadcast({ type: 'fight', fight });
    await new Promise(r => setTimeout(r, duration));
    const W = winner === 'a' ? A : B, L = winner === 'a' ? B : A;
    if (!f.test) {
      const uw = this.user(W.platform, W.name), ul = this.user(L.platform, L.name);
      uw.name = W.name; ul.name = L.name;
      uw.wins++; uw.fights++; ul.fights++;
      if (W.avatar) uw.avatar = W.avatar;
      if (L.avatar) ul.avatar = L.avatar;
      this.save();
      // Se anuncia siempre en el chat de Twitch (en Kick no se puede escribir), gane quien gane.
      if (c.announce) this.announce(`🥊 ¡${W.name} le ganó a ${L.name}! Lleva ${uw.wins} ${uw.wins === 1 ? 'victoria' : 'victorias'}.`);
    } else if (c.announce) this.announce(`🥊 ¡${W.name} le ganó a ${L.name}! (pelea de prueba, no cuenta)`);
    const rk = this.ranking();
    this.deps.broadcast({ type: 'fightEnd', id: fight.id, winner, ranking: f.test && !rk.length ? demoRanking(W, L) : rk, rankingSec: c.rankingSec });
  }
  announce(text) {
    const ok = this.deps.reply('twitch', text);
    if (ok === false) console.warn('[peleas] No se pudo anunciar en Twitch: inicia sesión en Conexiones → Twitch con permiso de chat.');
    this.deps.broadcast({ type: 'gamesAnnounce', ok: ok !== false, text });
  }
  // Cuánto falta para la próxima automática (entre «cada» y «hasta», al azar si son distintos).
  nextGapMs(c) {
    const lo = c.autoEveryMin, hi = Math.max(lo, c.autoMaxMin || 0);
    return (lo + (hi > lo ? Math.random() * (hi - lo) : 0)) * 60_000;
  }
  // Por qué no hay peleas automáticas ahora mismo ('' = sí puede haber).
  autoBlock(c = this.deps.cfg()) {
    if (!c.enabled || !c.autoEveryMin) return 'off';
    if (this.deps.paused?.()) return 'paused';    // p. ej. jugando una partida de Dota 2
    const l = this.deps.live?.();
    if (c.onlyLive && l?.known) {
      if (!l.live) return 'offline';
      if (l.forMs < c.liveDelayMin * 60_000) return 'starting';
    }
    return '';
  }
  autoTick() {
    const c = this.deps.cfg();
    const block = this.autoBlock(c);
    // Mientras no se puede (apagado, sin directo o recién empezado) el reloj vuelve a empezar.
    if (block) { this.lastAuto = Date.now(); this.gap = 0; this.waited = block !== 'off'; return; }
    // Al terminar la espera del inicio del directo, la primera pelea llega en un minuto más o menos.
    if (this.waited) { this.waited = false; this.lastAuto = Date.now(); this.gap = 60_000; }
    if (this.current) return;
    this.gap ||= this.nextGapMs(c);
    if (Date.now() - this.lastAuto < this.gap) return;
    const now = Date.now(), pool = [...this.recent.values()].filter(r => now - r.at < 15 * 60_000);
    if (pool.length < 2) return;
    this.lastAuto = now;
    this.gap = this.nextGapMs(c);
    const i = crypto.randomInt(pool.length);
    let j = crypto.randomInt(pool.length - 1); if (j >= i) j++;
    this.enqueue(pool[i], pool[j]);
  }
  stop() { clearInterval(this.autoTimer); }
}

// Golpes de la pelea: el perdedor llega a 0 con el último golpe del ganador.
function makeScript(winner) {
  const loser = winner === 'a' ? 'b' : 'a';
  const hp = { a: 100, b: 100 };
  const steps = [], total = 6 + crypto.randomInt(4);
  let who = crypto.randomInt(2) ? 'a' : 'b';
  for (let i = 0; i < total - 1; i++) {
    const target = who === 'a' ? 'b' : 'a';
    const r = Math.random();
    const move = r < 0.15 ? 'miss' : r < 0.55 ? 'punch' : r < 0.88 ? 'kick' : 'special';
    let dmg = move === 'miss' ? 0 : move === 'punch' ? 8 + crypto.randomInt(8) : move === 'kick' ? 11 + crypto.randomInt(9) : 20 + crypto.randomInt(8);
    // nadie cae antes de tiempo: el ganador se queda con vida y el perdedor con algo para el golpe final
    dmg = Math.min(dmg, hp[target] - (target === winner ? 12 : 6));
    if (dmg <= 0 && move !== 'miss') dmg = 0;
    hp[target] -= Math.max(0, dmg);
    steps.push({ by: who, move: dmg > 0 ? move : 'miss', dmg: Math.max(0, dmg), hp: { ...hp }, crit: move === 'special' && dmg > 0 });
    who = Math.random() < 0.7 ? target : who;
  }
  const last = hp[loser];
  hp[loser] = 0;
  steps.push({ by: winner, move: 'special', dmg: last, hp: { ...hp }, crit: true, ko: true });
  return steps;
}
// Para la prueba con nombres inventados: un ranking de ejemplo.
function demoRanking(W, L) {
  const [x, y] = FAKE.filter(n => n !== W.name && n !== L.name);
  return [{ name: W.name, platform: W.platform, wins: 7, fights: 9, avatar: W.avatar }, { name: x, platform: 'twitch', wins: 5, fights: 8, avatar: '' },
    { name: L.name, platform: L.platform, wins: 3, fights: 6, avatar: L.avatar }, { name: y, platform: 'kick', wins: 2, fights: 5, avatar: '' }];
}
