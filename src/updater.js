import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

// Actualiza Onda Studio a la última versión publicada en GitHub y la reinicia.
//  - Si la carpeta es un clon de git: «git pull».
//  - Si se descargó como ZIP: baja el ZIP de la rama main y copia los archivos encima.
// Nunca toca data/ (configuración, imágenes y tokens), .env ni node_modules.
// El archivo «Iniciar Onda Studio.bat» no se reemplaza mientras está en uso: Windows lo lee
// línea a línea y cambiarlo a medio uso podría ejecutar algo raro.
const KEEP = new Set(['data', 'data-cloud', 'node_modules', '.git', '.env', '.wrangler', '.claude']);
const KEEP_FILES = new Set(['Iniciar Onda Studio.bat']);

// Sin shell, para que las rutas con espacios lleguen intactas. npm en Windows es un .cmd y necesita
// shell; sus argumentos son fijos (sin rutas), así que es seguro.
function run(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    const shell = process.platform === 'win32' && cmd === 'npm';
    const p = spawn(cmd, args, { cwd, shell, windowsHide: true });
    let out = '';
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { out += d; });
    p.on('error', reject);
    p.on('close', code => (code === 0 ? resolve(out) : reject(new Error(out.trim().split('\n').slice(-3).join(' ') || `${cmd} terminó con ${code}`))));
  });
}

const depsOf = file => { try { return JSON.stringify(JSON.parse(fs.readFileSync(file, 'utf8')).dependencies || {}); } catch { return ''; } };

function copyTree(from, to) {
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (KEEP.has(entry.name)) continue;
    const a = path.join(from, entry.name), b = path.join(to, entry.name);
    if (entry.isDirectory()) { fs.mkdirSync(b, { recursive: true }); copyTree(a, b); } else if (!(KEEP_FILES.has(entry.name) && fs.existsSync(b))) fs.copyFileSync(a, b);
  }
}

export async function updateApp({ root, repo, branch = 'main', progress = () => {} }) {
  const before = depsOf(path.join(root, 'package.json'));
  const hasGit = fs.existsSync(path.join(root, '.git')) && await run('git', ['--version'], root).then(() => true, () => false);
  if (hasGit) {
    progress('Descargando con git…');
    try { await run('git', ['pull', '--ff-only', 'origin', branch], root); } catch (e) {
      throw new Error(`git no pudo actualizar (¿cambiaste archivos de la app?): ${e.message}`);
    }
  } else {
    progress('Descargando la nueva versión…');
    const r = await fetch(`https://codeload.github.com/${repo}/zip/refs/heads/${branch}`, { signal: AbortSignal.timeout(120000) });
    if (!r.ok) throw new Error(`GitHub respondió ${r.status} al descargar.`);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'onda-update-'));
    try {
      const zip = path.join(tmp, 'app.zip');
      fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
      progress('Descomprimiendo…');
      const out = path.join(tmp, 'x');
      fs.mkdirSync(out);
      await run('tar', ['-xf', zip, '-C', out], tmp).catch(() => run('unzip', ['-q', zip, '-d', out], tmp));
      const top = fs.readdirSync(out).map(n => path.join(out, n)).find(p => fs.statSync(p).isDirectory());
      if (!top || !fs.existsSync(path.join(top, 'package.json'))) throw new Error('El ZIP descargado no parece Onda Studio.');
      progress('Copiando archivos…');
      copyTree(top, root);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
  if (depsOf(path.join(root, 'package.json')) !== before) {
    progress('Instalando dependencias…');
    await run('npm', ['install', '--omit=dev', '--no-audit', '--no-fund'], root);
  }
  return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
}

// Abre una copia nueva de la app (en una ventana nueva en Windows) para que esta pueda cerrarse.
export function relaunch(root) {
  const env = { ...process.env, ONDA_RESTARTED: '1' };
  if (process.platform === 'win32') {
    spawn('start "Onda Studio" cmd /c "node server.js || pause"', { cwd: root, env, shell: true, detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn(process.execPath, ['server.js'], { cwd: root, env, detached: true, stdio: 'inherit' }).unref();
  }
}
