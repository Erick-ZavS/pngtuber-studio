// Left 4 Dead 2.
// L4D2 no tiene Game State Integration como Dota 2, pero sí VScript: un script del juego puede
// escuchar los eventos de la partida y guardar texto en un archivo (StringToFile → left4dead2/ems/).
//   - El script va en un addon (onda_studio.vpk) que se instala en left4dead2/addons. Se ejecuta en
//     cada mapa como «director_base_addon.nut».
//   - Escribe las últimas líneas «sesión|número|evento|hora» en ems/onda_studio_events.txt.
//   - Aquí se vigila ese archivo y se emite cada evento nuevo (death, incap, tank…).
// Solo funciona cuando la partida corre en tu PC: campaña en solitario, partida local o un servidor
// creado por ti. En servidores dedicados de otros, los scripts de tu PC no se ejecutan.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { EventEmitter } from 'node:events';
import { steamRoot, steamLibraries } from './dota2.js';
import { L4D2_EVENTS } from '../../public/shared/defaults.js';

export const L4D2_EVENT_FILE = 'onda_studio_events.txt';
const KEYS = new Set(L4D2_EVENTS.map(e => e.key));
const ACTIVE_MS = 20 * 60_000; // sin noticias del juego en este tiempo = ya no estás jugando

// ---------------- El script del juego (Squirrel) ----------------
export const L4D2_SCRIPT = `// Onda Studio · Left 4 Dead 2
// Avisa a Onda Studio (la app de PNGTuber) de lo que te pasa en la partida.
// Guarda las últimas líneas en left4dead2/ems/${L4D2_EVENT_FILE}; la app lee ese archivo.
if (!("OndaStudio" in getroottable())) {
  ::OndaStudio <- { sid = RandomInt(1, 2147483646), seq = 0, lines = [] };
}
::OndaStudio.Emit <- function(type) {
  this.seq++;
  this.lines.push(this.sid.tostring() + "|" + this.seq.tostring() + "|" + type + "|" + Time().tostring());
  while (this.lines.len() > 30) this.lines.remove(0);
  local s = "";
  foreach (l in this.lines) s += l + "\\n";
  StringToFile("${L4D2_EVENT_FILE}", s);
}
// ¿Es tu jugador? (el anfitrión de la partida)
::OndaStudio.IsMe <- function(p) {
  if (p == null) return false;
  if ("GetListenServerHost" in getroottable()) {
    local h = GetListenServerHost();
    if (h != null) return p == h;
  }
  return p.IsSurvivor() && !IsPlayerABot(p);
}
::OndaStudio.Who <- function(params, key) {
  if (!(key in params)) return null;
  return GetPlayerFromUserID(params[key]);
}
if (!("OndaStudioHooked" in getroottable())) {
  ::OndaStudioHooked <- true;
  ::OndaStudioEvents <- {
    function OnGameEvent_player_death(p) { if (::OndaStudio.IsMe(::OndaStudio.Who(p, "userid"))) ::OndaStudio.Emit("death"); }
    function OnGameEvent_player_incapacitated(p) { if (::OndaStudio.IsMe(::OndaStudio.Who(p, "userid"))) ::OndaStudio.Emit("incap"); }
    function OnGameEvent_revive_success(p) { if (::OndaStudio.IsMe(::OndaStudio.Who(p, "subject"))) ::OndaStudio.Emit("revived"); }
    function OnGameEvent_defibrillator_used(p) { if (::OndaStudio.IsMe(::OndaStudio.Who(p, "subject"))) ::OndaStudio.Emit("revived"); }
    function OnGameEvent_heal_success(p) { if (::OndaStudio.IsMe(::OndaStudio.Who(p, "subject"))) ::OndaStudio.Emit("healed"); }
    function OnGameEvent_player_now_it(p) { if (::OndaStudio.IsMe(::OndaStudio.Who(p, "userid"))) ::OndaStudio.Emit("vomit"); }
    function OnGameEvent_lunge_pounce(p) { if (::OndaStudio.IsMe(::OndaStudio.Who(p, "victim"))) ::OndaStudio.Emit("pinned"); }
    function OnGameEvent_tongue_grab(p) { if (::OndaStudio.IsMe(::OndaStudio.Who(p, "victim"))) ::OndaStudio.Emit("pinned"); }
    function OnGameEvent_jockey_ride(p) { if (::OndaStudio.IsMe(::OndaStudio.Who(p, "victim"))) ::OndaStudio.Emit("pinned"); }
    function OnGameEvent_charger_carry_start(p) { if (::OndaStudio.IsMe(::OndaStudio.Who(p, "victim"))) ::OndaStudio.Emit("pinned"); }
    function OnGameEvent_witch_harasser_set(p) { if (::OndaStudio.IsMe(::OndaStudio.Who(p, "userid"))) ::OndaStudio.Emit("witch"); }
    function OnGameEvent_tank_spawn(p) { ::OndaStudio.Emit("tank"); }
    function OnGameEvent_tank_killed(p) { ::OndaStudio.Emit("tankDead"); }
    function OnGameEvent_finale_start(p) { ::OndaStudio.Emit("finale"); }
    function OnGameEvent_finale_win(p) { ::OndaStudio.Emit("win"); }
    function OnGameEvent_mission_lost(p) { ::OndaStudio.Emit("lost"); }
    function OnGameEvent_map_transition(p) { ::OndaStudio.Emit("safe"); }
    function OnGameEvent_round_start(p) { ::OndaStudio.Emit("round"); }
  };
  __CollectGameEventCallbacks(::OndaStudioEvents);
}
::OndaStudio.Emit("hello");
`;

const ADDONINFO = `"AddonInfo"
{
  addonSteamAppID 550
  addontitle "Onda Studio"
  addonversion 1
  addonauthor "Onda Studio"
  addonDescription "Avisa a Onda Studio (app para streamers) de lo que pasa en tu partida: muertes, Tank, Witch, final... Solo escribe un archivo de texto en left4dead2/ems."
  addonContent_Script 1
}
`;

// ---------------- VPK (versión 1, un solo archivo con los datos dentro) ----------------
// files: [{ path: 'scripts/vscripts/x.nut', data: Buffer }]
export function buildVpk(files) {
  const byExt = new Map();
  for (const f of files) {
    const base = path.posix.basename(f.path), dir = path.posix.dirname(f.path);
    const dot = base.lastIndexOf('.');
    const ext = dot > 0 ? base.slice(dot + 1) : ' ', name = dot > 0 ? base.slice(0, dot) : base;
    if (!byExt.has(ext)) byExt.set(ext, new Map());
    const dirs = byExt.get(ext), d = dir === '.' ? ' ' : dir;
    if (!dirs.has(d)) dirs.set(d, []);
    dirs.get(d).push({ name, data: f.data });
  }
  const tree = [], datas = [];
  const str = s => tree.push(Buffer.from(s + '\0', 'utf8'));
  let offset = 0;
  for (const [ext, dirs] of byExt) {
    str(ext);
    for (const [dir, list] of dirs) {
      str(dir);
      for (const f of list) {
        str(f.name);
        const e = Buffer.alloc(18);
        e.writeUInt32LE(zlib.crc32(f.data) >>> 0, 0);
        e.writeUInt16LE(0, 4);          // bytes precargados
        e.writeUInt16LE(0x7fff, 6);     // los datos van en este mismo archivo, tras el árbol
        e.writeUInt32LE(offset, 8);
        e.writeUInt32LE(f.data.length, 12);
        e.writeUInt16LE(0xffff, 16);    // fin de la entrada
        tree.push(e);
        datas.push(f.data);
        offset += f.data.length;
      }
      str('');
    }
    str('');
  }
  str('');
  const treeBuf = Buffer.concat(tree);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x55aa1234, 0);
  header.writeUInt32LE(1, 4);
  header.writeUInt32LE(treeBuf.length, 8);
  return Buffer.concat([header, treeBuf, ...datas]);
}
export const l4d2Vpk = () => buildVpk([
  { path: 'addoninfo.txt', data: Buffer.from(ADDONINFO, 'utf8') },
  { path: 'scripts/vscripts/director_base_addon.nut', data: Buffer.from(L4D2_SCRIPT, 'utf8') }
]);

// ---------------- Instalación ----------------
async function findL4d2() {
  const root = await steamRoot();
  if (!root) return { steam: false, dir: '' };
  for (const lib of steamLibraries(root)) {
    const dir = path.join(lib, 'steamapps', 'common', 'Left 4 Dead 2', 'left4dead2');
    if (fs.existsSync(dir)) return { steam: true, dir };
  }
  return { steam: true, dir: '' };
}
const VPK_NAME = 'onda_studio.vpk';
export async function l4d2Setup() {
  const { steam, dir } = await findL4d2();
  let addon = 'missing';
  if (dir) {
    try { addon = fs.readFileSync(path.join(dir, 'addons', VPK_NAME)).equals(l4d2Vpk()) ? 'ok' : 'outdated'; } catch { /* no está */ }
  }
  return { steam, dir, addon, eventFile: dir ? path.join(dir, 'ems', L4D2_EVENT_FILE) : '' };
}
export async function installL4d2() {
  const s = await l4d2Setup();
  if (!s.steam) throw new Error('No se encontró Steam en este PC.');
  if (!s.dir) throw new Error('No se encontró Left 4 Dead 2 en tus bibliotecas de Steam.');
  fs.mkdirSync(path.join(s.dir, 'addons'), { recursive: true });
  fs.writeFileSync(path.join(s.dir, 'addons', VPK_NAME), l4d2Vpk());
  // Copia suelta del script por si quieres cargarlo a mano (consola: script_execute onda_studio).
  fs.mkdirSync(path.join(s.dir, 'scripts', 'vscripts'), { recursive: true });
  fs.writeFileSync(path.join(s.dir, 'scripts', 'vscripts', 'onda_studio.nut'), L4D2_SCRIPT);
  fs.mkdirSync(path.join(s.dir, 'ems'), { recursive: true });
  return { ...s, addon: 'ok' };
}
export async function uninstallL4d2() {
  const s = await l4d2Setup();
  if (!s.dir) throw new Error('No se encontró Left 4 Dead 2.');
  for (const f of [path.join(s.dir, 'addons', VPK_NAME), path.join(s.dir, 'scripts', 'vscripts', 'onda_studio.nut')]) {
    try { fs.unlinkSync(f); } catch { /* ya no estaba */ }
  }
  return { ...s, addon: 'missing' };
}

// ---------------- Lectura de eventos ----------------
export class L4d2Watcher extends EventEmitter {
  constructor() {
    super();
    this.file = '';
    this.last = { sid: '', seq: 0 };
    this.stamp = '';
    this.lastAt = 0;       // último evento recibido
    this.timer = null;
  }
  watch(file) {
    if (file === this.file && this.timer) return;
    this.stop();
    this.file = file;
    if (!file) return;
    this.read(true); // lo que ya hubiera en el archivo es de antes: no se repite
    this.timer = setInterval(() => this.read(false), 400);
    this.timer.unref?.();
  }
  stop() { clearInterval(this.timer); this.timer = null; }
  read(skip) {
    let st;
    try { st = fs.statSync(this.file); } catch { return; }
    const stamp = `${st.mtimeMs}:${st.size}`;
    if (stamp === this.stamp) return;
    this.stamp = stamp;
    let text = '';
    try { text = fs.readFileSync(this.file, 'utf8'); } catch { return; }
    for (const line of text.split(/\r?\n/)) {
      const [sid, seqS, type] = line.split('|');
      const seq = Number(seqS);
      if (!sid || !Number.isFinite(seq)) continue;
      // Mapa nuevo = sesión nueva del script (la cuenta vuelve a empezar).
      if (sid !== this.last.sid) { this.last = { sid, seq: 0 }; }
      if (seq <= this.last.seq) continue;
      this.last.seq = seq;
      if (skip) continue;
      this.lastAt = Date.now();
      if (type === 'hello') { this.emit('hello'); continue; }
      if (KEYS.has(type)) this.emit('event', type);
    }
  }
  active() { return !!this.timer && Date.now() - this.lastAt < ACTIVE_MS; }
}

// ---------------- Expresiones del avatar ----------------
// Morir o caer derribado se queda hasta que te levantan o empieza otra ronda; lo demás dura unos segundos.
const STICKY_END = new Set(['revived', 'round', 'safe', 'win', 'lost', 'stop']);
export class L4d2Reactions {
  // deps: { cfg: () => config.games.l4d2, setExpression(avatarId, exprId|null), getExpression(avatarId) }
  constructor(deps) { this.deps = deps; this.sticky = ''; this.temp = null; this.applied = null; this.base = undefined; this.avatar = ''; }
  ok() { const c = this.deps.cfg(); return c.enabled && c.avatarId ? c : null; }
  show(exprId) {
    const c = this.ok();
    if (!c || !exprId) return false;
    if (this.avatar && this.avatar !== c.avatarId) this.forget();
    this.avatar = c.avatarId;
    const cur = this.deps.getExpression(c.avatarId) || null;
    if (this.base === undefined || cur !== this.applied) this.base = cur;
    try { this.deps.setExpression(c.avatarId, exprId); this.applied = exprId; return true; } catch { return false; }
  }
  settle() {
    const c = this.ok();
    const e = this.sticky && c?.events[this.sticky];
    if (e?.enabled && e.expr && this.show(e.expr)) return;
    this.restore();
  }
  restore() {
    if (this.avatar && this.applied && this.deps.getExpression(this.avatar) === this.applied) {
      try { this.deps.setExpression(this.avatar, this.base || null); } catch { /* avatar borrado */ }
    }
    this.forget();
  }
  forget() { this.applied = null; this.base = undefined; this.avatar = ''; }
  on(key) {
    const c = this.deps.cfg();
    const meta = L4D2_EVENTS.find(e => e.key === key);
    if (STICKY_END.has(key)) this.sticky = '';
    if (meta?.sticky) { this.sticky = key; clearTimeout(this.temp); this.temp = null; }
    const e = c.events?.[key];
    if (key === 'stop') { clearTimeout(this.temp); this.temp = null; this.restore(); return; }
    if (meta?.sticky) { if (e?.enabled && e.expr) this.show(e.expr); return; }
    if (e?.enabled && e.expr && this.show(e.expr)) {
      clearTimeout(this.temp);
      this.temp = setTimeout(() => { this.temp = null; this.settle(); }, c.reactSec * 1000);
    } else if (!this.temp) this.settle();
  }
}
