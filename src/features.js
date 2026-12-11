import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';

// Registro de features: cada carpeta de features/<nombre>/ es una función independiente
// que se carga sola, sin tocar server.js ni defaults.js. Ver features/README.md.
//
//   features/<nombre>/server.js          → export function register(ctx) { … } (opcional)
//   features/<nombre>/public/config.js   → export const key; export function normalize(raw, h) (opcional)
//                                          h = funciones de ayuda de public/shared/defaults.js
//   features/<nombre>/public/…           → se sirve en /features/<nombre>/…
//
// Lo que no esté en public/ (server.js y demás) nunca se envía al navegador.

const NAME = /^[a-z0-9][a-z0-9-]*$/;

// Busca y carga las features. Una feature que falla al cargar se omite (con aviso) sin tumbar la app.
export async function loadFeatures(dir, helpers = {}) {
  let names = [];
  try {
    names = fs.readdirSync(dir, { withFileTypes: true })
      .filter(e => e.isDirectory() && NAME.test(e.name))
      .map(e => e.name)
      .sort();
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn('[features]', err.message);
    return [];
  }
  const out = [];
  const keys = new Map();
  for (const name of names) {
    const base = path.join(dir, name);
    const f = { name, dir: base, config: null, server: null };
    try {
      const cfgFile = path.join(base, 'public', 'config.js');
      if (fs.existsSync(cfgFile)) {
        const c = await import(pathToFileURL(cfgFile).href);
        if (typeof c.key !== 'string' || !c.key || typeof c.normalize !== 'function') {
          throw new Error('public/config.js debe exportar «key» y «normalize()».');
        }
        if (keys.has(c.key)) throw new Error(`la clave de configuración «${c.key}» ya la usa «${keys.get(c.key)}».`);
        keys.set(c.key, name);
        f.config = { ...c, normalize: raw => c.normalize(raw, helpers) };
      }
      const srvFile = path.join(base, 'server.js');
      if (fs.existsSync(srvFile)) {
        const s = await import(pathToFileURL(srvFile).href);
        if (typeof s.register !== 'function') throw new Error('server.js debe exportar «register(ctx)».');
        f.server = s;
      }
    } catch (err) {
      console.warn(`[features] «${name}» no se ha cargado: ${err.message}`);
      continue;
    }
    out.push(f);
  }
  return out;
}

// Secciones de configuración que aportan las features (para Store).
export const configSections = features => features.filter(f => f.config).map(f => f.config);

// Sirve features/<nombre>/public/ en /features/<nombre>/.
export function mountFeatureFiles(app, features) {
  for (const f of features) {
    const pub = path.join(f.dir, 'public');
    if (fs.existsSync(pub)) app.use(`/features/${f.name}`, express.static(pub));
  }
}

// Llama a register(ctx) de cada feature. Cada una puede devolver:
//   { snapshot() → objeto que se añade al estado inicial de los navegadores,
//     start()    → al arrancar el servidor,
//     stop()     → al cerrar la app }
export function registerFeatures(features, ctx) {
  const hooks = [];
  for (const f of features) {
    if (!f.server) continue;
    try {
      // settings: la sección de configuración de la feature (si tiene public/config.js).
      const key = f.config?.key;
      const settings = key && {
        get: () => ctx.cfg()[key],
        // Normaliza, guarda y avisa a los navegadores. Devuelve la sección ya normalizada.
        set(raw) {
          ctx.cfg()[key] = f.config.normalize(raw);
          ctx.configChanged();
          return ctx.cfg()[key];
        }
      };
      const h = f.server.register({ ...ctx, feature: f.name, settings }) || {};
      hooks.push({ name: f.name, ...h });
    } catch (err) {
      console.warn(`[features] «${f.name}» falló al registrarse: ${err.message}`);
    }
  }
  const each = (fn, method) => {
    for (const h of hooks) {
      if (typeof h[method] !== 'function') continue;
      try { fn(h[method]()); } catch (err) { console.warn(`[features] «${h.name}».${method}():`, err.message); }
    }
  };
  return {
    names: hooks.map(h => h.name),
    snapshot() {
      const out = {};
      each(v => Object.assign(out, v), 'snapshot');
      return out;
    },
    start() { each(() => {}, 'start'); },
    stop() { each(() => {}, 'stop'); }
  };
}
