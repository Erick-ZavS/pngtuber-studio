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
    const { steps: script, theme } = makeScript(winner, { theme: c.theme, dark: c.darkHumor });
    const W0 = winner === 'a' ? A : B, L0 = winner === 'a' ? B : A;
    const fight = { id: crypto.randomUUID(), a: A, b: B, winner, script, theme, blood: !!c.blood, dark: !!c.darkHumor, koText: koLine(c.darkHumor, W0.name, L0.name),
      introMs: INTRO_MS, stepMs: STEP_MS, koMs: KO_MS, at: Date.now(), test: !!f.test };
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

// ---------------- arsenal (sin sentido a propósito) ----------------
// e = emoji que se dibuja · n = cómo se dice · s = onomatopeyas · dark = solo con humor negro
const MELEE = [
  { e: '🍳', n: 'una sartén', s: ['¡BONK!', '¡CLANG!'] }, { e: '🐟', n: 'un pescado', s: ['¡PLAF!', '¡SPLASH!'] },
  { e: '🥖', n: 'una baguette', s: ['¡CRUNCH!', '¡OH LÀ LÀ!'] }, { e: '🏏', n: 'un bate', s: ['¡CRACK!', '¡TOC!'] },
  { e: '🪑', n: 'una silla plegable', s: ['¡CATAPLÁN!', '¡CRASH!'] }, { e: '🎸', n: 'una guitarra', s: ['¡TWANG!', '¡DO RE MI!'] },
  { e: '🐔', n: 'un pollo de goma', s: ['¡CUAAAC!', '¡SQUEAK!'] }, { e: '🔨', n: 'un martillo', s: ['¡TOINK!', '¡PAM!'] },
  { e: '🧹', n: 'una escoba', s: ['¡FUSH!', '¡ZAS!'] }, { e: '🌵', n: 'un cactus', s: ['¡AUCH!', '¡PINCHA!'] },
  { e: '🦴', n: 'un hueso', s: ['¡CLONK!'] }, { e: '🪇', n: 'unas maracas', s: ['¡CHIKI CHIKI!'] },
  { e: '🔪', n: 'un cuchillo de untar', s: ['¡ÑACA!', '¡CHAS!'], dark: true }, { e: '🪚', n: 'una sierra', s: ['¡RIIIIIC!'], dark: true },
  { e: '🪓', n: 'un hacha', s: ['¡CHOP!'], dark: true }, { e: '💉', n: 'una jeringuilla sospechosa', s: ['¡PIQUETE!'], dark: true }
];
const THROWN = [
  { e: '🩴', n: 'la chancla', s: ['¡CHANCLAZO!'] }, { e: '🍅', n: 'un tomate', s: ['¡SPLAT!'] }, { e: '🥧', n: 'un pastel', s: ['¡PLOF!'] },
  { e: '📱', n: 'el móvil', s: ['¡RING RING!'] }, { e: '🧱', n: 'un ladrillo', s: ['¡TOC!'] }, { e: '🧦', n: 'un calcetín sucio', s: ['¡PUAJ!'] },
  { e: '🥚', n: 'un huevo', s: ['¡CRAC!'] }, { e: '🪃', n: 'un bumerán', s: ['¡FIU FIU!'] }, { e: '🦆', n: 'un pato', s: ['¡CUAC!'] },
  { e: '💩', n: 'algo marrón', s: ['¡PLOF!'], dark: true }, { e: '🧨', n: 'un petardo', s: ['¡BOOM!'], dark: true }
];
const FOOD = [
  { e: '🍅', n: 'un tomate', s: ['¡SPLAT!'] }, { e: '🥧', n: 'un pastel', s: ['¡PLOF!'] }, { e: '🍕', n: 'una pizza', s: ['¡ÑAM!'] },
  { e: '🥚', n: 'un huevo', s: ['¡CRAC!'] }, { e: '🌭', n: 'un perrito', s: ['¡FLOP!'] }, { e: '🍝', n: 'espaguetis', s: ['¡SLURP!'] },
  { e: '🥦', n: 'brócoli', s: ['¡PUAJ!'] }, { e: '🍉', n: 'una sandía', s: ['¡SPLOSH!'] }, { e: '🧀', n: 'un queso', s: ['¡OLÉ!'] }
];
const SKY = [
  { e: '🎹', n: 'un piano', s: ['¡PLONK!'] }, { e: '☄️', n: 'un meteorito', s: ['¡KABOOM!'] }, { e: '⚡', n: 'un rayo', s: ['¡ZZZAP!'] },
  { e: '🐄', n: 'una vaca', s: ['¡MUUU!'] }, { e: '🛒', n: 'un carrito', s: ['¡CRASH!'] }, { e: '🚽', n: 'un váter', s: ['¡GLU GLU!'] },
  { e: '🐋', n: 'una ballena', s: ['¡SPLASH!'] }, { e: '⚓', n: 'un ancla', s: ['¡CLONK!'] }
];
const OFFICE = [
  { e: '⌨️', n: 'un teclado', s: ['¡CLACK CLACK!', '¡CTRL+Z!'] }, { e: '☕', n: 'una taza de café', s: ['¡SLURP!', '¡QUEMA!'] },
  { e: '📎', n: 'un clip gigante', s: ['¡CLIC!'] }, { e: '🖨️', n: 'la impresora', s: ['¡ATASCO DE PAPEL!'] },
  { e: '📁', n: 'una carpeta de facturas', s: ['¡PAPELEO!'] }, { e: '🗂️', n: 'el archivador', s: ['¡CLONK!'] },
  { e: '📊', n: 'un PowerPoint de 80 diapositivas', s: ['¡ZZZ…!'] }, { e: '🖇️', n: 'la grapadora', s: ['¡CHAC!'] }
];
const OFFICE_THROWN = [
  { e: '📎', n: 'clips', s: ['¡TIC TIC!'] }, { e: '🗒️', n: 'un pósit', s: ['¡PEGADO!'] }, { e: '📧', n: 'un correo «urgente»', s: ['¡RE: RE: RE:!'] },
  { e: '🍩', n: 'la última dona', s: ['¡NOOO!'] }, { e: '🪴', n: 'la planta de la oficina', s: ['¡PLOF!'] }
];
const GAMER = [
  { e: '🎮', n: 'el mando', s: ['¡RAGE QUIT!', '¡GG EZ!'] }, { e: '🖱️', n: 'el ratón', s: ['¡CLIC CLIC CLIC!'] },
  { e: '⌨️', n: 'un teclado mecánico', s: ['¡CLACKATACK!'] }, { e: '🎧', n: 'los cascos', s: ['¡ESCUCHA ESTO!'] },
  { e: '🥤', n: 'una bebida energética', s: ['¡GLUP!'] }, { e: '🪑', n: 'la silla gamer', s: ['¡RGB!'] }
];
const GAMER_THROWN = [
  { e: '🎮', n: 'el mando', s: ['¡RAGE QUIT!'] }, { e: '🍕', n: 'pizza fría de ayer', s: ['¡PLOF!'] }, { e: '💿', n: 'un disco rayado', s: ['¡ZUUUM!'] },
  { e: '🔌', n: 'el cable del router', s: ['¡DESCONECTADO!'] }
];
const DRAMA = [
  { e: '👠', n: 'un tacón', s: ['¡DESGRACIADO!'] }, { e: '💐', n: 'el ramo de la boda', s: ['¡TRAIDOR!'] }, { e: '🍷', n: 'una copa de vino', s: ['¡SPLASH!'] },
  { e: '📸', n: 'la foto de su ex', s: ['¡LO SABÍA!'] }, { e: '💍', n: 'el anillo', s: ['¡TE LO DEVUELVO!'] }
];
const SPELLS = [
  { e: '🔮', n: 'una bola de cristal de segunda mano', s: ['¡ABRACADABRA!'] }, { e: '🐸', n: 'un hechizo de rana', s: ['¡CROAC!'] },
  { e: '❄️', n: 'un rayo congelador', s: ['¡BRRR!'] }, { e: '🔥', n: 'una bola de fuego (de mechero)', s: ['¡FUUUSH!'] },
  { e: '🌈', n: 'un arcoíris ofensivo', s: ['¡FABULOSO!'] }, { e: '🦄', n: 'un unicornio invocado', s: ['¡IIIHAAA!'] }, { e: '⭐', n: 'una estrella fugaz', s: ['¡PIDE UN DESEO!'] }
];
const SNACKS = [
  { e: '🍗', n: 'un muslito de pollo' }, { e: '🧃', n: 'un juguito' }, { e: '🍌', n: 'un plátano' }, { e: '🌮', n: 'un taco' },
  { e: '💊', n: 'una aspirina' }, { e: '🍩', n: 'una dona' }, { e: '🧉', n: 'un mate' }, { e: '☕', n: 'un cafecito' }
];
const POISON = [
  { e: '🧪', n: 'un frasco verde', s: ['¡GLU GLU!'] }, { e: '🍄', n: 'un hongo sospechoso', s: ['¡ÑAM!'] }, { e: '🧀', n: 'queso caducado', s: ['¡PUAJ!'] },
  { e: '🌯', n: 'un burrito de gasolinera', s: ['¡OH NO!'] }
];
// Modos de pelea: cada uno con sus movimientos (peso) y su arsenal.
const THEMES = {
  brawl: { name: 'Pelea de bar', icon: '🍺', moves: { punch: 3, kick: 3, melee: 3, throw: 1, special: 1, combo: 1, heal: 1 } },
  armory: { name: 'Armería de chiste', icon: '🔨', moves: { melee: 7, throw: 2, special: 1, counter: 1 } },
  food: { name: 'Guerra de comida', icon: '🍅', moves: { throw: 7, melee: 1, trip: 1, heal: 1, poison: 1 }, thrown: FOOD },
  chaos: { name: 'Caos absoluto', icon: '🌪️', moves: { sky: 4, melee: 2, throw: 2, trip: 1, spell: 1, poison: 1 } },
  kungfu: { name: 'Kung-fu de mercadillo', icon: '🥋', moves: { punch: 3, kick: 4, special: 3, combo: 3, counter: 2 } },
  wrestling: { name: 'Lucha libre', icon: '🤼', moves: { slam: 4, punch: 2, melee: 2, special: 2, combo: 1 }, melee: [{ e: '🪑', n: 'una silla plegable', s: ['¡SILLAZO!'] }, { e: '🪜', n: 'una escalera', s: ['¡CLANG!'] }, { e: '🏆', n: 'el cinturón de campeón', s: ['¡CAMPEÓN!'] }] },
  wizard: { name: 'Duelo de magos de oferta', icon: '🧙', moves: { spell: 7, heal: 2, poison: 1, sky: 1 } },
  office: { name: 'Oficina en llamas', icon: '🖨️', moves: { melee: 5, throw: 3, lag: 1, poison: 1, heal: 1 }, melee: OFFICE, thrown: OFFICE_THROWN },
  gamer: { name: 'Rage gamer', icon: '🎮', moves: { melee: 3, throw: 2, lag: 3, combo: 2, special: 1 }, melee: GAMER, thrown: GAMER_THROWN },
  drama: { name: 'Drama de telenovela', icon: '💅', moves: { slap: 6, throw: 2, melee: 1, counter: 1 }, melee: DRAMA, thrown: DRAMA }
};
export const FIGHT_THEMES = Object.keys(THEMES);
const QUIPS = {
  hit: ['¡Mi peinado!', '¿¡Eso era necesario!?', 'Llamaré a mi abogado', '¡Eso no vale!', 'Mamá, ¡ven!', 'Lo he visto venir… tarde', '¡Que me lo grabe alguien!',
    'Esto va al clip', '¡Árbitro!', 'Me dolió hasta el wifi', 'Voy a reportarte', 'Eso fue lag', 'Ni lo sentí… mentira'],
  hitDark: ['Veo una luz blanca…', 'Dile a mi gato que le quiero', 'Mi seguro no cubre esto', 'Creo que eso era un órgano', 'Siento las piernas… ah no', 'Firmé el testamento, ¿verdad?'],
  drama: ['¡Eres un malagradecido!', '¡Yo te di los mejores años de mi vida!', '¡Esto no se va a quedar así!', '¡Me engañaste con mi gemela!', '¡Yo soy tu madre!'],
  heal: ['Momento de merendar', 'Pausa técnica', 'Esto me lo receta mi abuela', 'Recargando energía…', '¡Volví!'],
  lag: ['¡LAG!', 'Ping 999', 'Desync', 'Se me congeló el internet'],
  poison: ['Algo no me cayó bien…', 'Necesito un baño', 'Me siento verde', 'Eso estaba caducado'],
  ko: ['{l} se fue a dormir la siesta', '{l} pidió el libro de reclamaciones', 'Eso dolió hasta en Kick', '{l} vuelve a casa en ambulancia de juguete', '{w} no se ha despeinado', '{l} ha sido enviado al lobby'],
  koDark: ['Hora del fallecimiento de {l}: {time}', '{l} ha donado sus órganos al chat', 'La familia de {l} ya ha sido notificada', '{l} se fue a vivir a una granja muy lejos',
    '{w} ya busca dónde esconder el cuerpo', 'Descanse en paz, {l}. Nadie le echará de menos', '{l} ahora es un fantasma que hace lurk', 'El funeral de {l} será patrocinado por {w}'],
  counter: ['¡Nop!', '¡Leído!', '¡Contraataque!', 'Te vi venir']
};
const rnd = list => list[crypto.randomInt(list.length)];
function weighted(w) {
  const all = Object.entries(w), total = all.reduce((a, [, n]) => a + n, 0);
  let r = Math.random() * total;
  for (const [k, n] of all) if ((r -= n) < 0) return k;
  return all[0][0];
}
const pool = (list, dark) => list.filter(x => dark || !x.dark);

// Golpes de la pelea: el perdedor llega a 0 con el último golpe del ganador.
// Cada paso dice cómo baja (o sube) la barra de vida: bar = chip | chunk | drain | shatter | heal.
// opts: { theme: 'random'|id, dark, blood }
export function makeScript(winner, opts = {}) {
  const loser = winner === 'a' ? 'b' : 'a';
  const themeId = THEMES[opts.theme] ? opts.theme : rnd(FIGHT_THEMES);
  const T = THEMES[themeId], dark = !!opts.dark;
  const arms = { melee: pool(T.melee || MELEE, dark), throw: pool(T.thrown || THROWN, dark), sky: SKY, spell: SPELLS, poison: POISON };
  const hp = { a: 100, b: 100 };
  const steps = [], total = 6 + crypto.randomInt(4);
  let who = crypto.randomInt(2) ? 'a' : 'b';
  const base = { punch: [8, 8], kick: [11, 9], special: [20, 8], melee: [12, 10], throw: [9, 8], sky: [18, 10], trip: [10, 6], slam: [16, 10], spell: [10, 12], slap: [7, 8], lag: [12, 8], combo: [15, 10], poison: [10, 8], counter: [9, 7] };
  // nadie cae antes de tiempo: el ganador se queda con vida y el perdedor con algo para el golpe final
  const cap = (target, d) => Math.max(0, Math.min(d, hp[target] - (target === winner ? 12 : 6)));
  const weaponFor = move => (move === 'melee' || move === 'self' || move === 'slam' && Math.random() < 0.4 ? rnd(arms.melee)
    : move === 'throw' ? rnd(arms.throw) : move === 'sky' ? rnd(arms.sky) : move === 'spell' ? rnd(arms.spell) : move === 'poison' ? rnd(arms.poison)
      : move === 'trip' ? { e: '🍌', n: 'una cáscara de plátano', s: ['¡RESBALÓN!'] } : move === 'slap' ? { e: '🖐️', n: 'una cachetada', s: ['¡PLAS!', '¡ZAS!', '¡CACHETADA!'] } : null);
  for (let i = 0; i < total - 1; i++) {
    const target = who === 'a' ? 'b' : 'a';
    let move = Math.random() < 0.11 ? (Math.random() < 0.4 ? 'self' : 'miss') : weighted(T.moves);
    // curarse solo tiene gracia si ya le han dado
    if (move === 'heal' && hp[who] > 80) move = weighted({ ...T.moves, heal: 0 });
    const weapon = weaponFor(move);
    const st = { by: who, move };
    if (move === 'heal') {
      const snack = rnd(SNACKS), gain = Math.min(100 - hp[who], 8 + crypto.randomInt(10));
      hp[who] += gain;
      Object.assign(st, { dmg: 0, heal: gain, bar: 'heal', weapon: { e: snack.e, n: snack.n, s: '¡ÑAM!' }, quip: rnd(QUIPS.heal) });
    } else if (move === 'counter') {
      // El otro lo para y le devuelve el golpe: baja la barra del que atacaba.
      const d = cap(who, base.counter[0] + crypto.randomInt(base.counter[1]));
      hp[who] -= d;
      Object.assign(st, { dmg: d, bar: d ? 'chip' : 'chip', quip: rnd(QUIPS.counter) });
      if (!d) st.move = 'miss';
    } else {
      let dmg = move === 'miss' || move === 'self' ? 0 : base[move][0] + crypto.randomInt(base[move][1]);
      dmg = cap(target, dmg);
      if (dmg === 0 && move !== 'self') move = st.move = 'miss';
      hp[target] -= dmg;
      st.dmg = dmg;
      st.crit = (move === 'special' || move === 'sky' || move === 'slam') && dmg > 0;
      st.bar = move === 'combo' ? 'chunk' : move === 'poison' ? 'drain' : st.crit && dmg >= 20 ? 'shatter' : 'chip';
      if (move === 'combo' && dmg > 0) { const h1 = Math.ceil(dmg * 0.3), h2 = Math.ceil(dmg * 0.3); st.hits = [h1, h2, dmg - h1 - h2]; }
      if (dmg > 0 && Math.random() < 0.3) st.quip = rnd(move === 'poison' ? QUIPS.poison : themeId === 'drama' ? QUIPS.drama : dark && Math.random() < 0.6 ? QUIPS.hitDark : QUIPS.hit);
      if (move === 'lag') st.quip = rnd(QUIPS.lag);
    }
    st.hp = { ...hp };
    if (weapon && st.move !== 'miss' && !st.weapon) st.weapon = { e: weapon.e, n: weapon.n, s: rnd(weapon.s) };
    steps.push(st);
    who = Math.random() < 0.7 ? target : who;
  }
  // Golpe final y cómo cae el perdedor
  const finals = { melee: 4, sky: 3, special: 2, throw: 1 };
  if (T.moves.slam) finals.slam = 5;
  if (T.moves.spell) finals.spell = 5;
  if (T.moves.slap) finals.slap = 5;
  const fm = weighted(finals);
  const fw = weaponFor(fm);
  const finishers = fm === 'sky' ? ['squash', 'explode'] : fm === 'melee' ? ['homerun', 'classic', 'squash'] : fm === 'throw' ? ['classic', 'explode']
    : fm === 'spell' ? ['frog', 'frog', 'explode'] : fm === 'slam' ? ['squash', 'classic', 'orbit'] : fm === 'slap' ? ['spin', 'spin', 'classic'] : ['homerun', 'classic', 'explode', 'orbit'];
  if (dark) finishers.push('tomb', 'tomb', 'ghost');
  const last = hp[loser];
  hp[loser] = 0;
  const end = { by: winner, move: fm, dmg: last, hp: { ...hp }, crit: true, ko: true, finisher: rnd(finishers), bar: rnd(['shatter', 'shatter', 'chip', 'chunk']) };
  if (end.bar === 'chunk') { const h1 = Math.ceil(last * 0.3), h2 = Math.ceil(last * 0.3); end.hits = [h1, h2, last - h1 - h2]; }
  if (fw) end.weapon = { e: fw.e, n: fw.n, s: rnd(fw.s) };
  steps.push(end);
  return { steps, theme: { id: themeId, name: T.name, icon: T.icon } };
}
const koLine = (dark, w, l) => rnd(dark && Math.random() < 0.75 ? QUIPS.koDark : QUIPS.ko)
  .replace(/\{w\}/g, w).replace(/\{l\}/g, l).replace(/\{time\}/g, new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }));
// Para la prueba con nombres inventados: un ranking de ejemplo.
function demoRanking(W, L) {
  const [x, y] = FAKE.filter(n => n !== W.name && n !== L.name);
  return [{ name: W.name, platform: W.platform, wins: 7, fights: 9, avatar: W.avatar }, { name: x, platform: 'twitch', wins: 5, fights: 8, avatar: '' },
    { name: L.name, platform: L.platform, wins: 3, fights: 6, avatar: L.avatar }, { name: y, platform: 'kick', wins: 2, fights: 5, avatar: '' }];
}
