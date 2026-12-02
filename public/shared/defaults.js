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

export function sourceKey(avatar) {
  return avatar?.source?.type === 'discord' ? `discord:${avatar.source.userId}` : 'mic';
}
