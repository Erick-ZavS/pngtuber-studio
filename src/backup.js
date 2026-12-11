// Copia de seguridad para pasar Onda Studio a otro PC: un .zip con la configuración (config.json),
// los datos (peleas, partidas…) y todo lo subido (imágenes, GIF, sonidos, videos).
// Al importar se guarda antes una copia de lo que había en <datos>/respaldos/<fecha>/.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { unzip } from './avatar-pack.js';

const SAFE_JSON = /^[\w.-]+\.json$/;
const SAFE_FILE = /^[\w.() -]+\.[a-z0-9]{1,5}$/i;
const MAX_IMPORT = 1024 * 1024 * 1024; // 1 GB descomprimido

// ---------- ZIP mínimo (sin dependencias) ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function dosTime(d) {
  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}
// entries: [{ name, data: Buffer, mtime?: Date }]
export function createZip(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const raw = e.data;
    // Las imágenes, audios y videos ya vienen comprimidos: se guardan tal cual.
    const already = /\.(png|jpe?g|gif|webp|avif|apng|mp3|ogg|wav|mp4|webm|m4a|aac|zip)$/i.test(e.name);
    const deflated = already ? null : zlib.deflateRawSync(raw, { level: 6 });
    const useDeflate = deflated && deflated.length < raw.length;
    const body = useDeflate ? deflated : raw;
    const crc = crc32(raw), { time, date } = dosTime(e.mtime || new Date());
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); // UTF-8
    local.writeUInt16LE(useDeflate ? 8 : 0, 8); local.writeUInt16LE(time, 10); local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(useDeflate ? 8 : 0, 10); central.writeUInt16LE(time, 12); central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(body.length, 20); central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, name, body);
    centrals.push(central, name);
    offset += local.length + name.length + body.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

// Quita sesiones y contraseñas (para compartir la configuración sin riesgos).
export function stripSecrets(config) {
  const c = structuredClone(config);
  if (c.discord) delete c.discord.token;
  if (c.obs) delete c.obs.password;
  if (c.twitch) delete c.twitch.auth;
  if (c.kick) { delete c.kick.auth; delete c.kick.relayKey; }
  return c;
}

// ---------- exportar ----------
// config: la configuración actual (en memoria, ya guardada) · secrets: incluir sesiones y contraseñas
export function exportBackup(dataDir, { config, secrets = true, version = '' } = {}) {
  const entries = [];
  const cfg = secrets ? config : stripSecrets(config);
  entries.push({ name: 'config.json', data: Buffer.from(JSON.stringify(cfg, null, 2)) });
  for (const f of fs.readdirSync(dataDir)) {
    if (f === 'config.json' || !SAFE_JSON.test(f)) continue;
    const p = path.join(dataDir, f);
    try { if (fs.statSync(p).isFile()) entries.push({ name: f, data: fs.readFileSync(p), mtime: fs.statSync(p).mtime }); } catch { /* en uso */ }
  }
  const up = path.join(dataDir, 'uploads');
  let files = 0;
  try {
    for (const f of fs.readdirSync(up)) {
      const p = path.join(up, f), st = fs.statSync(p);
      if (st.isFile() && SAFE_FILE.test(f)) { entries.push({ name: `uploads/${f}`, data: fs.readFileSync(p), mtime: st.mtime }); files++; }
    }
  } catch { /* sin uploads */ }
  entries.push({ name: 'onda-backup.json', data: Buffer.from(JSON.stringify({ app: 'Onda Studio', version, at: new Date().toISOString(), secrets, files }, null, 2)) });
  return createZip(entries);
}

// ---------- importar ----------
// Busca la carpeta del zip que tiene config.json (puede venir dentro de otra carpeta).
function findRoot(dir, depth = 0) {
  if (fs.existsSync(path.join(dir, 'config.json'))) return dir;
  if (depth >= 2) return null;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory() && e.name !== '__MACOSX') { const r = findRoot(path.join(dir, e.name), depth + 1); if (r) return r; }
  }
  return null;
}
function dirSize(dir) {
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); n += e.isDirectory() ? dirSize(p) : fs.statSync(p).size; }
  return n;
}

// Devuelve { files, uploads, backupDir, secrets }. keepSecrets: si la copia no trae sesiones, se mantienen las de este PC.
export async function importBackup(dataDir, zipFile, { currentConfig = null } = {}) {
  const { dir } = await unzip(zipFile).catch(() => { throw new Error('No se pudo abrir el archivo: ¿es un .zip exportado desde Onda Studio?'); });
  try {
    if (dirSize(dir) > MAX_IMPORT) throw new Error('La copia es demasiado grande.');
    const root = findRoot(dir);
    if (!root) throw new Error('Ese .zip no tiene config.json: no es una copia de Onda Studio.');
    let cfg;
    try { cfg = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8')); } catch { throw new Error('El config.json de la copia está dañado.'); }
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg) || !Array.isArray(cfg.avatars ?? [])) throw new Error('El config.json de la copia no es válido.');
    // Si la copia se exportó sin sesiones, se conservan las de este PC.
    if (currentConfig) {
      const keep = (sec, key) => { if (cfg[sec] && cfg[sec][key] == null && currentConfig[sec]?.[key] != null) cfg[sec][key] = currentConfig[sec][key]; };
      keep('discord', 'token'); keep('obs', 'password'); keep('twitch', 'auth'); keep('kick', 'auth'); keep('kick', 'relayKey');
    }

    // 1. copia de lo que hay ahora
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
    const backupDir = path.join(dataDir, 'respaldos', `antes-de-importar-${stamp}`);
    fs.mkdirSync(backupDir, { recursive: true });
    for (const f of fs.readdirSync(dataDir)) {
      const p = path.join(dataDir, f);
      if (SAFE_JSON.test(f) && fs.statSync(p).isFile()) fs.copyFileSync(p, path.join(backupDir, f));
    }
    if (fs.existsSync(path.join(dataDir, 'uploads'))) fs.cpSync(path.join(dataDir, 'uploads'), path.join(backupDir, 'uploads'), { recursive: true });

    // 2. se copian solo archivos con nombres seguros (nada de rutas raras)
    let files = 0, uploads = 0;
    for (const f of fs.readdirSync(root)) {
      if (f === 'config.json' || f === 'onda-backup.json' || !SAFE_JSON.test(f)) continue;
      const p = path.join(root, f);
      if (fs.statSync(p).isFile()) { fs.copyFileSync(p, path.join(dataDir, f)); files++; }
    }
    const upSrc = path.join(root, 'uploads');
    if (fs.existsSync(upSrc)) {
      fs.mkdirSync(path.join(dataDir, 'uploads'), { recursive: true });
      for (const f of fs.readdirSync(upSrc)) {
        const p = path.join(upSrc, f);
        if (SAFE_FILE.test(f) && fs.statSync(p).isFile()) { fs.copyFileSync(p, path.join(dataDir, 'uploads', f)); uploads++; }
      }
    }
    const tmp = path.join(dataDir, 'config.json.tmp');
    fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2));
    fs.renameSync(tmp, path.join(dataDir, 'config.json'));
    let meta = {};
    try { meta = JSON.parse(fs.readFileSync(path.join(root, 'onda-backup.json'), 'utf8')); } catch { /* copia hecha a mano */ }
    return { files: files + 1, uploads, backupDir, version: String(meta.version || ''), at: String(meta.at || '') };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
