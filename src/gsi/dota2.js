// Dota 2 · Game State Integration (GSI).
// Dota 2 (abierto con la opción de lanzamiento «-gamestateintegration») envía un POST con JSON a
// http://127.0.0.1:<puerto>/gsi/dota2 cada vez que algo cambia en la partida. Aquí:
//   - Dota2Gsi: valida el token, compara con el envío anterior y emite eventos con significado
//     (death, respawn, kill, firstBlood, roshan, matchStart, matchEnd, matchAbort) y un resumen
//     del estado (status).
//   - Dota2Reactions: cambia la expresión del avatar con esos eventos y la devuelve al acabar.
//   - installDota2Cfg / dota2Setup: busca Dota 2 en las bibliotecas de Steam y escribe el .cfg.
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { execFile } from 'node:child_process';
import { findHero } from '../../public/shared/dota-heroes.js';

const STALE_MS = 35_000;        // sin envíos en este tiempo = Dota cerrado (el latido es cada 10 s)
const MULTIKILL_MS = 18_000;    // ventana entre asesinatos para contar como multi-kill
const PLAYING = new Set(['DOTA_GAMERULES_STATE_PRE_GAME', 'DOTA_GAMERULES_STATE_GAME_IN_PROGRESS']);

// Nombre del héroe («npc_dota_hero_nevermore» -> «Shadow Fiend»); si es nuevo y no está en la lista, se adivina.
export const heroLabel = id => findHero(id)?.name || String(id || '').replace(/^npc_dota_hero_/, '').split('_').filter(Boolean)
  .map(w => w[0].toUpperCase() + w.slice(1)).join(' ');

export class Dota2Gsi extends EventEmitter {
  constructor({ token }) {
    super();
    this.token = token;          // función: devuelve el token actual
    this.prev = null;
    this.lastAt = 0;
    this.kills = [];             // instantes de los últimos asesinatos (multi-kill)
    this.matchId = '';
    this.ended = false;
    this.seenEvents = new Set();
    this.status = { receiving: false, lastAt: 0, inMatch: false, spectating: false, gameState: '', hero: '', heroId: '', level: 0, alive: true, respawn: 0,
      kills: 0, deaths: 0, assists: 0, streak: 0, lastHits: 0, denies: 0, gpm: 0, xpm: 0, gold: 0, team: '', clock: 0, radiant: 0, dire: 0, matchId: '' };
    this.timer = setInterval(() => {
      if (this.status.receiving && Date.now() - this.lastAt > STALE_MS) {
        this.abort('Dota 2 dejó de enviar datos');
        this.setStatus({ receiving: false, inMatch: false });
      }
    }, 5000);
    this.timer.unref?.();
  }

  setStatus(patch) {
    const next = { ...this.status, ...patch };
    if (JSON.stringify(next) === JSON.stringify(this.status)) return;
    this.status = next;
    this.emit('status', next);
  }

  // Partida que se queda a medias (Dota cerrado, otra partida, abandono): para cancelar predicciones.
  abort(reason) {
    if (this.matchId && this.started && !this.ended) this.emit('matchAbort', { matchId: this.matchId, reason });
    this.started = false;
  }

  // Devuelve false si el token no coincide (el envío no es de nuestro .cfg).
  handle(body) {
    if (!body || typeof body !== 'object') return false;
    const want = this.token();
    if (!want || body.auth?.token !== want) return false;
    const now = Date.now();
    this.lastAt = now;

    const map = body.map || {}, player = body.player || {}, hero = body.hero || {};
    // Observando una partida, «player» trae equipos con los 10 jugadores (team2/team3) en vez de los tuyos.
    const spectating = !!(player.team2 || player.team3);
    const gameState = String(map.game_state || '');
    const inMatch = !!map.matchid && map.matchid !== '0' && (PLAYING.has(gameState) || gameState === 'DOTA_GAMERULES_STATE_HERO_SELECTION' || gameState === 'DOTA_GAMERULES_STATE_STRATEGY_TIME');
    const own = !spectating && typeof player.team_name === 'string';

    // Partida nueva (otro matchid): olvidamos lo anterior.
    const matchId = String(map.matchid || '');
    if (matchId && matchId !== '0' && matchId !== this.matchId) {
      this.abort('Empezó otra partida');
      this.matchId = matchId; this.prev = null; this.kills = []; this.ended = false; this.seenEvents.clear();
      if (own) { this.started = true; this.emit('matchStart', { matchId, hero: heroLabel(hero.name) }); }
    }
    const score = (Number(map.radiant_score) || 0) + (Number(map.dire_score) || 0);

    if (own && this.prev) {
      const p = this.prev;
      // Muerte / reaparición (solo con la partida en marcha: en el draft el héroe no existe).
      if (PLAYING.has(gameState) && typeof hero.alive === 'boolean' && typeof p.alive === 'boolean' && hero.alive !== p.alive) {
        this.emit(hero.alive ? 'respawn' : 'death', { respawn: Number(hero.respawn_seconds) || 0 });
        if (!hero.alive) this.kills = [];
      }
      const k = Number(player.kills) || 0;
      if (k > p.kills) {
        for (let i = p.kills; i < k; i++) this.kills.push(now);
        this.kills = this.kills.slice(-6);
        // multi-kill: cada asesinato a menos de 18 s del anterior
        let n = 1;
        for (let i = this.kills.length - 1; i > 0 && this.kills[i] - this.kills[i - 1] <= MULTIKILL_MS; i--) n++;
        this.emit('kill', { count: k - p.kills, multi: n, streak: Number(player.kill_streak) || 0 });
        // First Blood: el primer asesinato de la partida (de nadie antes) es tuyo.
        if (p.kills === 0 && p.score === 0 && score >= 1) this.emit('firstBlood', {});
      }
    }
    // Eventos sueltos que manda Dota (Roshan, Aegis…). Llegan repetidos varios envíos: los recordamos.
    if (own && Array.isArray(body.events)) {
      for (const e of body.events) {
        const key = `${e?.event_type}:${e?.game_time}:${e?.team || ''}`;
        if (!e?.event_type || this.seenEvents.has(key)) continue;
        this.seenEvents.add(key);
        if (e.event_type === 'roshan_killed') this.emit('roshan', { ours: e.team === player.team_name, team: e.team || '' });
      }
    }

    // Fin de partida: win_team pasa a «radiant»/«dire».
    const win = String(map.win_team || 'none');
    if (own && !this.ended && win !== 'none' && player.team_name) {
      this.ended = true;
      this.emit('matchEnd', { win: win === player.team_name, kills: Number(player.kills) || 0, deaths: Number(player.deaths) || 0, assists: Number(player.assists) || 0, clock: Number(map.clock_time) || 0, hero: heroLabel(hero.name),
        heroId: String(hero.name || ''), level: Number(hero.level) || 0, lastHits: Number(player.last_hits) || 0, denies: Number(player.denies) || 0,
        gpm: Number(player.gpm) || 0, xpm: Number(player.xpm) || 0, matchId: this.matchId, mode: String(map.game_mode || '').replace(/^DOTA_GAMEMODE_/, '') });
    }

    if (own) this.prev = { alive: hero.alive, kills: Number(player.kills) || 0, score };
    this.setStatus({
      receiving: true, lastAt: now, inMatch, spectating, gameState,
      heroId: own ? String(hero.name || '') : '', hero: own ? heroLabel(hero.name) : '',
      alive: own ? hero.alive !== false : true, respawn: own ? Number(hero.respawn_seconds) || 0 : 0,
      kills: own ? Number(player.kills) || 0 : 0, deaths: own ? Number(player.deaths) || 0 : 0, assists: own ? Number(player.assists) || 0 : 0,
      streak: own ? Number(player.kill_streak) || 0 : 0, team: own ? String(player.team_name || '') : '',
      level: own ? Number(hero.level) || 0 : 0,
      lastHits: own ? Number(player.last_hits) || 0 : 0, denies: own ? Number(player.denies) || 0 : 0,
      gpm: own ? Number(player.gpm) || 0 : 0, xpm: own ? Number(player.xpm) || 0 : 0, gold: own ? Number(player.gold) || 0 : 0,
      clock: Number(map.clock_time) || 0, radiant: Number(map.radiant_score) || 0, dire: Number(map.dire_score) || 0, matchId: this.matchId
    });
    return true;
  }
}

// ---------------- Reacciones del avatar ----------------
// La muerte se mantiene hasta reaparecer; un asesinato, multi-kill o el final de partida duran unos
// segundos y luego vuelve a lo que hubiera (muerte si sigues muerto, o la expresión de antes).
// Si alguien cambia la expresión a mano mientras tanto, no se la pisamos al volver.
export class Dota2Reactions {
  // deps: { cfg: () => config.games.dota2, setExpression(avatarId, exprId|null), getExpression(avatarId) }
  constructor(deps) {
    this.deps = deps;
    this.dead = false;
    this.temp = null;      // temporizador de una reacción corta
    this.applied = null;   // expresión que pusimos nosotros
    this.base = undefined; // la que había antes de que tocáramos nada
    this.avatar = '';
  }
  ok() { const c = this.deps.cfg(); return c.enabled && c.avatarId ? c : null; }

  show(exprId) {
    const c = this.ok();
    if (!c || !exprId) return false;
    if (this.avatar && this.avatar !== c.avatarId) this.forget();
    this.avatar = c.avatarId;
    const cur = this.deps.getExpression(c.avatarId) || null;
    if (this.base === undefined) this.base = cur;
    else if (cur !== this.applied) this.base = cur; // la cambiaron a mano: esa es la nueva «de antes»
    try { this.deps.setExpression(c.avatarId, exprId); this.applied = exprId; return true; } catch { return false; }
  }
  settle() {
    const c = this.deps.cfg();
    if (this.dead && c.enabled && c.death && c.avatarId === this.avatar && this.show(c.death)) return;
    this.restore();
  }
  restore() {
    if (this.avatar && this.applied && this.deps.getExpression(this.avatar) === this.applied) {
      try { this.deps.setExpression(this.avatar, this.base || null); } catch { /* avatar borrado */ }
    }
    this.forget();
  }
  forget() { this.applied = null; this.base = undefined; this.avatar = ''; }
  brief(exprId, sec) {
    if (!this.show(exprId)) return false;
    clearTimeout(this.temp);
    this.temp = setTimeout(() => { this.temp = null; this.settle(); }, Math.max(1, sec) * 1000);
    return true;
  }

  on(event, data = {}) {
    const c = this.deps.cfg();
    if (event === 'death') {
      this.dead = true; clearTimeout(this.temp); this.temp = null;
      if (c.enabled && c.death) this.show(c.death);
    } else if (event === 'respawn') {
      this.dead = false;
      if (!this.temp) this.settle();
    } else if (event === 'kill') {
      if (this.dead) return;
      const multi = (data.multi || 1) >= 2;
      this.brief((multi && c.multikill) || c.kill, c.reactSec);
    } else if (event === 'matchEnd') {
      this.dead = false;
      if (!this.brief(data.win ? c.win : c.lose, c.endSec)) this.settle();
    } else if (event === 'matchStart' || event === 'stop') {
      this.dead = false; clearTimeout(this.temp); this.temp = null;
      this.restore();
    }
  }
}

// ---------------- Instalación del .cfg ----------------
const regQuery = (key, value) => new Promise(resolve => {
  if (process.platform !== 'win32') return resolve('');
  execFile('reg', ['query', key, '/v', value], { windowsHide: true }, (err, out) => {
    if (err) return resolve('');
    const m = String(out).match(new RegExp(`${value}\\s+REG_\\w+\\s+(.+)`, 'i'));
    resolve(m ? m[1].trim() : '');
  });
});

// Lector mínimo de VDF (formato de texto de Valve: "clave" "valor" y bloques { }).
export function parseVdf(text) {
  const root = {}, stack = [root];
  const re = /"((?:[^"\\]|\\.)*)"|([{}])/g;
  let key = null, m;
  while ((m = re.exec(text))) {
    const top = stack[stack.length - 1];
    if (m[2] === '{') { const o = {}; if (key !== null) top[key] = o; stack.push(o); key = null; }
    else if (m[2] === '}') { if (stack.length > 1) stack.pop(); key = null; }
    else if (key === null) key = m[1].replace(/\\\\/g, '\\');
    else { top[key] = m[1].replace(/\\\\/g, '\\'); key = null; }
  }
  return root;
}

export async function steamRoot() {
  const p = await regQuery('HKCU\\Software\\Valve\\Steam', 'SteamPath')
    || await regQuery('HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath');
  if (p && fs.existsSync(p)) return path.normalize(p);
  for (const d of ['C:\\Program Files (x86)\\Steam', 'C:\\Program Files\\Steam']) if (fs.existsSync(d)) return d;
  return '';
}

// Carpetas de bibliotecas de Steam (la principal y las de otros discos).
export function steamLibraries(root) {
  const libs = new Set([root]);
  try {
    const v = parseVdf(fs.readFileSync(path.join(root, 'steamapps', 'libraryfolders.vdf'), 'utf8'));
    for (const lib of Object.values(v.libraryfolders || {})) if (lib?.path) libs.add(path.normalize(lib.path));
  } catch { /* solo la biblioteca principal */ }
  return [...libs];
}

async function findDota(root) {
  const libs = new Set([root]);
  try {
    const v = parseVdf(fs.readFileSync(path.join(root, 'steamapps', 'libraryfolders.vdf'), 'utf8'));
    for (const lib of Object.values(v.libraryfolders || {})) if (lib?.path) libs.add(path.normalize(lib.path));
  } catch { /* solo la biblioteca principal */ }
  for (const lib of libs) {
    const dir = path.join(lib, 'steamapps', 'common', 'dota 2 beta', 'game', 'dota');
    if (fs.existsSync(dir)) return dir;
  }
  return '';
}

// ¿Tiene Dota 2 (app 570) la opción «-gamestateintegration»? null = no se pudo saber.
function launchOptionSet(root) {
  let found = null;
  try {
    for (const id of fs.readdirSync(path.join(root, 'userdata'))) {
      const f = path.join(root, 'userdata', id, 'config', 'localconfig.vdf');
      if (!fs.existsSync(f)) continue;
      const v = parseVdf(fs.readFileSync(f, 'utf8'));
      const apps = v.UserLocalConfigStore?.Software?.Valve?.Steam?.apps || v.UserLocalConfigStore?.Software?.valve?.Steam?.apps;
      const app = apps?.['570'];
      if (!app) continue;
      if (/-gamestateintegration\b/i.test(app.LaunchOptions || '')) return true;
      found = false;
    }
  } catch { /* sin acceso */ }
  return found;
}

export const CFG_NAME = 'gamestate_integration_onda.cfg';
export function dota2CfgText({ port, token }) {
  return `"Onda Studio"
{
  "uri"       "http://127.0.0.1:${port}/gsi/dota2"
  "timeout"   "5.0"
  "buffer"    "0.1"
  "throttle"  "0.1"
  "heartbeat" "10.0"
  "auth"
  {
    "token" "${token}"
  }
  "data"
  {
    "provider"  "1"
    "map"       "1"
    "player"    "1"
    "hero"      "1"
    "abilities" "1"
    "items"     "1"
    "buildings" "1"
    "draft"     "1"
    "events"    "1"
  }
}
`;
}

// Estado de la instalación: dónde está Dota, si el .cfg está al día y si falta la opción de lanzamiento.
export async function dota2Setup({ port, token }) {
  const root = await steamRoot();
  if (!root) return { steam: false, dota: '', cfg: 'missing', launchOption: null };
  const dota = await findDota(root);
  let cfg = 'missing';
  if (dota) {
    const f = path.join(dota, 'cfg', 'gamestate_integration', CFG_NAME);
    try { cfg = fs.readFileSync(f, 'utf8') === dota2CfgText({ port, token }) ? 'ok' : 'outdated'; } catch { /* no existe */ }
  }
  return { steam: true, dota, cfg, launchOption: launchOptionSet(root) };
}

export async function installDota2Cfg({ port, token }) {
  const s = await dota2Setup({ port, token });
  if (!s.steam) throw new Error('No se encontró Steam en este PC.');
  if (!s.dota) throw new Error('No se encontró Dota 2 en tus bibliotecas de Steam.');
  const dir = path.join(s.dota, 'cfg', 'gamestate_integration');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, CFG_NAME), dota2CfgText({ port, token }));
  return { ...s, cfg: 'ok', file: path.join(dir, CFG_NAME) };
}
