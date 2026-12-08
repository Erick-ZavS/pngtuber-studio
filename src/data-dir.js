import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Carpeta de datos (ajustes, imágenes subidas, sesiones, voces de TTS).
// Desde la 2.7 vive FUERA de la carpeta de la app (en Windows: %APPDATA%\Onda Studio), así que
// descomprimir una versión nueva en otra carpeta, borrar la vieja o actualizar no hace perder nada.
// La primera vez se copian los datos de la versión anterior: de la carpeta data/ de esta app o, si
// esta copia es nueva, de otra copia de Onda Studio que esté junto a ella (p. ej. en Descargas).
// La carpeta data/ antigua no se borra: queda como copia de seguridad.
const APP_NAMES = new Set(['onda-studio', 'pngtuber-studio']);

export function userDataDir() {
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Onda Studio');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'Onda Studio');
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'onda-studio');
}

const hasConfig = dir => { try { return fs.statSync(path.join(dir, 'config.json')).isFile(); } catch { return false; } };
const mtime = dir => { try { return fs.statSync(path.join(dir, 'config.json')).mtimeMs; } catch { return 0; } };
function isApp(dir) {
  try { return APP_NAMES.has(JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).name); } catch { return false; }
}

// Carpetas data/ de versiones anteriores: la de esta app y las de otras copias en la misma carpeta padre.
export function findOldData(root) {
  const found = [];
  if (hasConfig(path.join(root, 'data'))) found.push(path.join(root, 'data'));
  const parent = path.dirname(root);
  let siblings = [];
  try { siblings = fs.readdirSync(parent, { withFileTypes: true }).filter(d => d.isDirectory()).slice(0, 300); } catch { /* sin permiso */ }
  for (const d of siblings) {
    const dir = path.join(parent, d.name);
    if (path.resolve(dir) === path.resolve(root)) continue;
    if (isApp(dir) && hasConfig(path.join(dir, 'data'))) found.push(path.join(dir, 'data'));
  }
  // Primero la de esta app; si no hay, la usada más recientemente.
  return found.sort((a, b) => (b === path.join(root, 'data')) - (a === path.join(root, 'data')) || mtime(b) - mtime(a));
}

export function resolveDataDir(root, { base = userDataDir(), log = console.log } = {}) {
  if (process.env.PNGTUBER_DATA) return { dir: path.resolve(process.env.PNGTUBER_DATA), migratedFrom: null };
  try {
    if (hasConfig(base)) return { dir: base, migratedFrom: null };
    fs.mkdirSync(base, { recursive: true });
    const from = findOldData(root)[0];
    if (from) {
      // Se copia a una carpeta temporal y luego se renombra: si algo falla a medias no queda una copia rota.
      const tmp = `${base}.importando`;
      fs.rmSync(tmp, { recursive: true, force: true });
      fs.cpSync(from, tmp, { recursive: true, errorOnExist: false });
      // config.json va al final: mientras no esté, en el próximo inicio se vuelve a importar todo.
      const names = fs.readdirSync(tmp).sort((a, b) => (a === 'config.json') - (b === 'config.json'));
      for (const name of names) {
        fs.rmSync(path.join(base, name), { recursive: true, force: true }); // restos de un intento anterior
        fs.renameSync(path.join(tmp, name), path.join(base, name));
      }
      fs.rmSync(tmp, { recursive: true, force: true });
      fs.writeFileSync(path.join(base, 'IMPORTADO-DESDE.txt'), `Datos copiados el ${new Date().toLocaleString()} desde:\r\n${from}\r\n\r\nLa carpeta original no se borró.\r\n`);
      log(`  Tus datos se copiaron a ${base}\n  (desde ${from}; la carpeta original no se borró).`);
      return { dir: base, migratedFrom: from };
    }
    return { dir: base, migratedFrom: null };
  } catch (e) {
    // Sin permiso para escribir en el perfil del usuario: se sigue usando data/ dentro de la app.
    log(`  No se pudo usar ${base} (${e.message}). Se usa la carpeta data/ de la app.`);
    return { dir: path.join(root, 'data'), migratedFrom: null };
  }
}
