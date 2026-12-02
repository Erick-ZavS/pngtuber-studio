// Valores por defecto compartidos entre el servidor (Node) y el navegador.

export const DEFAULT_EFFECTS = {
  transitionMs: 80,           // fundido entre imagen de reposo y de hablar
  glow: { enabled: true, color: '#7cf7ff', size: 5, strength: 0.85, brightness: 0.12 },
  dim: { enabled: true, amount: 0.22 },          // oscurece al estar en silencio
  bounce: { enabled: true, height: 5, stiffness: 260, damping: 14, syllables: true },
  squash: { enabled: true, amount: 0.5 },        // estirar / aplastar con el rebote
  sway: { enabled: true, degrees: 2, speed: 1.6 },   // balanceo suave al hablar
  breathe: { enabled: true, amount: 1, speed: 0.9 }, // respiración en reposo
  scaleTalk: { enabled: false, amount: 4 },      // % de zoom al hablar
  shake: { enabled: false, amount: 0.6 },        // temblor (% de la altura)
  blink: { enabled: true, minMs: 2500, maxMs: 6000, durationMs: 130 },
  muted: { style: 'gray' }                       // gray | hide | none
};

export const DEFAULT_LAYOUT = { scale: 1, flip: false, offsetY: 0 };

export const DEFAULT_CONFIG = {
  avatars: [],
  scenes: [],
  mic: { deviceId: '', threshold: 0.4, holdMs: 220, gain: 1, noiseSuppression: true, autoStart: true },
  discord: { token: '', guildId: '', channelId: '', autoConnect: false, autoJoin: true },
  obs: { host: '127.0.0.1', port: 4455, password: '', autoConnect: false, width: 800, height: 800 }
};

export function uid() {
  return (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 8);
}

export function newAvatar(name = 'Nuevo avatar') {
  return {
    id: uid(),
    name,
    source: { type: 'mic', userId: '' },
    images: { idle: '', talking: '', idleBlink: '', talkingBlink: '', muted: '' },
    expressions: [],
    effects: structuredClone(DEFAULT_EFFECTS),
    layout: structuredClone(DEFAULT_LAYOUT)
  };
}

export function isObj(v) {
  return v && typeof v === 'object' && !Array.isArray(v);
}

// Rellena las claves que falten en `target` con las de `defaults` (no pisa valores existentes).
export function fillDefaults(target, defaults) {
  const out = isObj(target) ? target : {};
  for (const [k, v] of Object.entries(defaults)) {
    if (isObj(v)) out[k] = fillDefaults(out[k], v);
    else if (out[k] === undefined) out[k] = Array.isArray(v) ? [...v] : v;
  }
  return out;
}

export function normalizeAvatar(a) {
  const base = newAvatar(a?.name || 'Avatar');
  const out = fillDefaults(structuredClone(a || {}), base);
  if (!out.id) out.id = uid();
  if (!Array.isArray(out.expressions)) out.expressions = [];
  out.expressions = out.expressions.map(e => ({ id: e.id || uid(), name: e.name || 'Expresión', key: e.key || '', idle: e.idle || '', talking: e.talking || '' }));
  return out;
}

// ---------------- Escenas ----------------
// Una escena junta varios avatares (el tuyo y los de Discord) en un mismo lienzo para OBS.
export const SCENE_SIZES = [[1920, 1080], [1280, 720], [1080, 1920], [1080, 1080]];

const num = (v, def, min, max) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

export function normalizeItem(it = {}) {
  return {
    id: it.id || uid(),
    avatarId: String(it.avatarId || ''),
    x: num(it.x, 0, -5000, 10000),
    y: num(it.y, 0, -5000, 10000),
    w: num(it.w, 500, 20, 8000),
    h: num(it.h, 500, 20, 8000),
    rotation: num(it.rotation, 0, -180, 180),
    opacity: num(it.opacity, 1, 0.05, 1),
    flip: !!it.flip,
    visible: it.visible !== false,
    hideWhenAbsent: !!it.hideWhenAbsent
  };
}

export function normalizeScene(s = {}) {
  return {
    id: s.id || uid(),
    name: String(s.name || 'Escena').slice(0, 60),
    width: num(s.width, 1920, 100, 7680),
    height: num(s.height, 1080, 100, 7680),
    items: (Array.isArray(s.items) ? s.items : []).slice(0, 40).map(normalizeItem)
  };
}

// Crea una escena con los avatares colocados abajo: los de micrófono más grandes a la izquierda
// y los de Discord más pequeños a la derecha.
export function newScene(name = 'Escena', avatars = [], width = 1920, height = 1080) {
  const mine = avatars.filter(a => a.source?.type !== 'discord');
  const others = avatars.filter(a => a.source?.type === 'discord');
  const items = [];
  const big = Math.round(height * 0.55), small = Math.round(height * 0.36);
  let x = Math.round(width * 0.04);
  for (const a of mine) {
    items.push(normalizeItem({ avatarId: a.id, x, y: height - big, w: big, h: big }));
    x += big;
  }
  for (const a of others) {
    if (x + small > width) break;
    items.push(normalizeItem({ avatarId: a.id, x, y: height - small, w: small, h: small }));
    x += small + Math.round(width * 0.01);
  }
  return normalizeScene({ name, width, height, items });
}

export function sourceKey(avatar) {
  return avatar?.source?.type === 'discord' ? `discord:${avatar.source.userId}` : 'mic';
}
