import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';

// Convierte un paquete de imágenes (varios archivos, una carpeta o un ZIP) en avatares.
// Reconoce cada imagen por su nombre: «reposo», «hablando», «parpadeo», «gritando», «silenciado»…
// (en español o inglés). Si el paquete tiene subcarpetas, cada una es un avatar distinto.
// Lo que sobra con otro nombre (p. ej. «feliz.png», «feliz_hablando.png») se vuelve una expresión.
const IMG = /\.(png|gif|webp|jpe?g|apng|avif)$/i;

const WORDS = {
  talk: ['talk', 'talking', 'speak', 'speaking', 'hablando', 'hablar', 'habla', 'open', 'abierta', 'abierto', 'boca', 'mouth', 'on'],
  idle: ['idle', 'reposo', 'callado', 'callada', 'quiet', 'silent', 'neutral', 'normal', 'base', 'default', 'cerrada', 'closed', 'off', 'still', 'quieto'],
  blink: ['blink', 'blinking', 'parpadeo', 'parpadeando', 'parpadear', 'parpadea', 'eyesclosed', 'closedeyes', 'ojoscerrados'],
  shout: ['shout', 'shouting', 'scream', 'screaming', 'yell', 'yelling', 'grito', 'gritando', 'gritar', 'grita'],
  muted: ['mute', 'muted', 'silenciado', 'silenciada', 'silencio', 'mudo', 'muda', 'sinmic'],
  sing: ['sing', 'singing', 'cantando', 'cantar', 'canta', 'canto', 'cantante', 'music', 'musica']
};
const ALL = new Set(Object.values(WORDS).flat());

const strip = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function tokens(file) {
  let t = strip(path.basename(file).replace(IMG, '')).split(/[^a-z0-9]+/).filter(Boolean);
  // «ojos cerrados» / «eyes closed» en dos palabras
  const joined = t.join('');
  if (/ojoscerrados|eyesclosed|closedeyes/.test(joined)) t = [...t.filter(w => !['ojos', 'cerrados', 'eyes', 'closed'].includes(w)), 'blink'];
  return t;
}

// Clasifica una lista de archivos de un mismo avatar.
export function classify(files) {
  const list = files.map(f => ({ f, t: tokens(f) }));
  // Quitar palabras que se repiten en todos los nombres (p. ej. el nombre del personaje: «michi_reposo», «michi_hablando»).
  if (list.length > 1) {
    const common = list[0].t.filter(w => !ALL.has(w) && list.every(x => x.t.includes(w)));
    for (const x of list) x.t = x.t.filter(w => !common.includes(w));
  }
  const images = {};
  const exprs = new Map();
  const rest = [];
  const has = (t, k) => t.some(w => WORDS[k].includes(w));
  for (const { f, t } of list) {
    const talk = has(t, 'talk'), blink = has(t, 'blink');
    let slot = null;
    if (has(t, 'muted')) slot = 'muted';
    else if (has(t, 'sing')) slot = talk ? 'singingTalking' : 'singing';
    else if (has(t, 'shout')) slot = 'shouting';
    else if (talk && blink) slot = 'talkingBlink';
    else if (blink) slot = 'idleBlink';
    else if (talk) slot = 'talking';
    else if (has(t, 'idle')) slot = 'idle';
    const other = t.filter(w => !ALL.has(w) && !/^\d+$/.test(w));
    if (other.length && (slot === 'talking' || slot === 'idle' || !slot)) {
      // Expresión: el nombre restante (p. ej. «feliz») con su versión callada y hablando.
      const name = other.join(' ');
      const e = exprs.get(name) || { name, idle: '', talking: '' };
      if (slot === 'talking') e.talking = f; else e.idle = f;
      exprs.set(name, e);
      continue;
    }
    if (slot && !images[slot]) images[slot] = f;
    else rest.push(f);
  }
  // Sin nombres reconocibles: el primero en orden es «reposo» y el segundo «hablando».
  rest.sort();
  if (!images.idle && rest.length) images.idle = rest.shift();
  if (!images.talking && rest.length) images.talking = rest.shift();
  // Si solo hay expresiones y ninguna base, la primera hace de base.
  if (!images.idle && exprs.size) {
    const [name, e] = exprs.entries().next().value;
    images.idle = e.idle || e.talking;
    if (e.talking && e.idle) images.talking = e.talking;
    exprs.delete(name);
  }
  return { images, expressions: [...exprs.values()].filter(e => e.idle || e.talking) };
}

// Agrupa por carpeta: { 'Nombre avatar': [rutas relativas] }
export function groupByFolder(paths, fallbackName) {
  const dirs = paths.map(p => path.posix.dirname(p.replace(/\\/g, '/')));
  // Quitar la carpeta común (p. ej. el nombre del ZIP o de la carpeta elegida).
  let prefix = dirs[0] === '.' ? [] : dirs[0].split('/');
  for (const d of dirs) {
    const parts = d === '.' ? [] : d.split('/');
    let i = 0;
    while (i < prefix.length && prefix[i] === parts[i]) i++;
    prefix = prefix.slice(0, i);
  }
  const groups = new Map();
  paths.forEach((p, i) => {
    const parts = dirs[i] === '.' ? [] : dirs[i].split('/');
    const name = parts[prefix.length] || prefix.at(-1) || fallbackName;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(p);
  });
  return groups;
}

// Descomprime un ZIP en una carpeta temporal y devuelve { dir, files: [rutas relativas de imágenes] }.
export async function unzip(zipFile) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onda-pack-'));
  const run = (cmd, args) => new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true });
    p.on('error', reject);
    p.on('close', c => (c === 0 ? resolve() : reject(new Error(`${cmd} terminó con ${c}`))));
  });
  try { await run('tar', ['-xf', zipFile, '-C', dir]); } catch { await run('unzip', ['-q', zipFile, '-d', dir]); }
  const files = [];
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === '__MACOSX') continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), r);
      else if (IMG.test(e.name)) files.push(r);
    }
  };
  walk(dir, '');
  return { dir, files };
}

export { IMG };
