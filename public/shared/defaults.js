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
  shout: { enabled: true, zoom: 6, shake: 1.2, glow: 0.6 }, // gesto «Gritando» al hablar muy fuerte
  muted: { style: 'gray' }                       // gray | hide | none
};

export const DEFAULT_LAYOUT = { scale: 1, flip: false, offsetY: 0 };

export const DEFAULT_CONFIG = {
  avatars: [],
  scenes: [],
  mic: { deviceId: '', threshold: 0.4, holdMs: 220, shoutThreshold: 0.85, shoutHoldMs: 400, gain: 1, noiseSuppression: true, autoStart: true },
  discord: { token: '', guildId: '', channelId: '', autoConnect: false, autoJoin: true },
  obs: { host: '127.0.0.1', port: 4455, password: '', autoConnect: false, width: 800, height: 800 },
  twitch: { clientId: '', auth: null, autoConnect: true },
  kick: { channel: '', autoConnect: true, relayUrl: '', relayKey: '' },
  alerts: null // se rellena con normalizeAlerts()
};

export function uid() {
  return (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 8);
}

export function newAvatar(name = 'Nuevo avatar') {
  return {
    id: uid(),
    name,
    source: { type: 'mic', userId: '' },
    images: { idle: '', talking: '', idleBlink: '', talkingBlink: '', shouting: '', muted: '' },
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

// ---------------- Alertas (Twitch / Kick) ----------------
// Lienzo fijo de 1920x1080; cada tipo de alerta tiene su propia caja (x, y, w, h) dentro de él.
export const ALERT_CANVAS = { width: 1920, height: 1080 };

// [tipo, nombre, plataformas, variable de cantidad]
export const ALERT_TYPES = [
  { key: 'follow', label: 'Seguidor', platforms: ['twitch', 'kick'], amount: '' },
  { key: 'sub', label: 'Suscripción', platforms: ['twitch', 'kick'], amount: 'meses' },
  { key: 'gift', label: 'Subs regaladas', platforms: ['twitch', 'kick'], amount: 'subs' },
  { key: 'cheer', label: 'Bits / KICKs', platforms: ['twitch', 'kick'], amount: 'bits o KICKs' },
  { key: 'raid', label: 'Raid / Host', platforms: ['twitch', 'kick'], amount: 'espectadores' },
  { key: 'redeem', label: 'Puntos de canal', platforms: ['twitch', 'kick'], amount: 'puntos' }
];

export const ALERT_ANIMS = ['fade', 'pop', 'zoom', 'bounce', 'slide-up', 'slide-down', 'slide-left', 'slide-right', 'none'];
export const ALERT_SOUNDS = ['chime', 'pop', 'coin', 'fanfare', 'whoosh', 'none'];
export const ALERT_FONTS = ['Segoe UI', 'Arial Black', 'Impact', 'Trebuchet MS', 'Verdana', 'Georgia', 'Comic Sans MS', 'Courier New'];

const ALERT_PRESETS = {
  follow: { box: [60, 60, 620, 200], layout: 'left', title: '¡{user} te sigue!', message: '', sound: 'chime', accent: '#7cf7ff', anim: ['slide-left', 'fade'], duration: 5000 },
  sub: { box: [610, 40, 700, 370], layout: 'top', title: '¡{user} se suscribió!', message: 'Mes {amount} · {message}', sound: 'fanfare', accent: '#ffd27a', anim: ['pop', 'fade'], duration: 7000 },
  gift: { box: [1260, 60, 600, 260], layout: 'left', title: '¡{user} regaló {amount} subs!', message: '', sound: 'coin', accent: '#ff9fdc', anim: ['slide-right', 'fade'], duration: 6000 },
  cheer: { box: [1260, 800, 600, 240], layout: 'left', title: '¡{user} envió {amount} {currency}!', message: '{message}', sound: 'coin', accent: '#b98bff', anim: ['slide-up', 'fade'], duration: 6000 },
  raid: { box: [560, 440, 800, 340], layout: 'top', title: '¡Raid de {user}!', message: 'Llegan {amount} espectadores', sound: 'fanfare', accent: '#ff7b6b', anim: ['zoom', 'zoom'], duration: 8000 },
  redeem: { box: [60, 840, 640, 200], layout: 'left', title: '{user} canjeó {reward}', message: '{message}', sound: 'pop', accent: '#7dffa8', anim: ['slide-up', 'slide-down'], duration: 5000 }
};

export function defaultAlertType(key) {
  const p = ALERT_PRESETS[key] || ALERT_PRESETS.follow;
  const def = ALERT_TYPES.find(t => t.key === key) || ALERT_TYPES[0];
  return {
    enabled: true,
    platforms: Object.fromEntries(def.platforms.map(pl => [pl, true])),
    minAmount: 0,
    x: p.box[0], y: p.box[1], w: p.box[2], h: p.box[3],
    duration: p.duration,
    animIn: p.anim[0], animOut: p.anim[1],
    layout: p.layout,                  // top | left | image | text
    image: '',                         // imagen o GIF (vacío = icono incluido)
    title: p.title,
    message: p.message,
    sound: p.sound,                    // incluido, o URL de un audio subido
    volume: 0.7,
    style: {
      font: 'Segoe UI', titleSize: 44, messageSize: 26,
      color: '#ffffff', accent: p.accent,
      bg: '#14161d', bgOpacity: 0.72, radius: 22, shadow: true, align: 'center'
    }
  };
}

export const DEFAULT_ALERTS = {
  enabled: true,
  volume: 0.8,
  gapMs: 700,
  types: Object.fromEntries(ALERT_TYPES.map(t => [t.key, defaultAlertType(t.key)]))
};

const pick = (v, list, def) => (list.includes(v) ? v : def);
const color = (v, def) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : def);

export function normalizeAlertType(key, t = {}) {
  const d = defaultAlertType(key);
  const o = fillDefaults(structuredClone(isObj(t) ? t : {}), d);
  const W = ALERT_CANVAS.width, H = ALERT_CANVAS.height;
  const w = num(o.w, d.w, 80, W), h = num(o.h, d.h, 60, H);
  return {
    enabled: !!o.enabled,
    platforms: Object.fromEntries(Object.keys(d.platforms).map(p => [p, o.platforms[p] !== false])),
    minAmount: num(o.minAmount, 0, 0, 1e7),
    x: num(o.x, d.x, -w + 40, W - 40), y: num(o.y, d.y, -h + 40, H - 40), w, h,
    duration: num(o.duration, d.duration, 1500, 60000),
    animIn: pick(o.animIn, ALERT_ANIMS, d.animIn), animOut: pick(o.animOut, ALERT_ANIMS, d.animOut),
    layout: pick(o.layout, ['top', 'left', 'image', 'text'], d.layout),
    image: String(o.image || '').slice(0, 500),
    title: String(o.title ?? '').slice(0, 200),
    message: String(o.message ?? '').slice(0, 300),
    sound: String(o.sound || 'none').slice(0, 500),
    volume: num(o.volume, 0.7, 0, 1),
    style: {
      font: pick(o.style.font, ALERT_FONTS, 'Segoe UI'),
      titleSize: num(o.style.titleSize, 44, 10, 160), messageSize: num(o.style.messageSize, 26, 8, 120),
      color: color(o.style.color, '#ffffff'), accent: color(o.style.accent, d.style.accent),
      bg: color(o.style.bg, '#14161d'), bgOpacity: num(o.style.bgOpacity, 0.72, 0, 1),
      radius: num(o.style.radius, 22, 0, 200), shadow: o.style.shadow !== false,
      align: pick(o.style.align, ['left', 'center', 'right'], 'center')
    }
  };
}

export function normalizeAlerts(a = {}) {
  const o = isObj(a) ? a : {};
  return {
    enabled: o.enabled !== false,
    volume: num(o.volume, 0.8, 0, 1),
    gapMs: num(o.gapMs, 700, 0, 10000),
    types: Object.fromEntries(ALERT_TYPES.map(t => [t.key, normalizeAlertType(t.key, o.types?.[t.key])]))
  };
}

// Evento de ejemplo para el botón «Probar».
export function sampleAlert(type, platform) {
  const t = ALERT_TYPES.find(x => x.key === type) || ALERT_TYPES[0];
  const amount = { follow: 0, sub: 6, gift: 5, cheer: 500, raid: 42, redeem: 1000 }[t.key];
  return {
    type: t.key, platform: platform || t.platforms[0], user: 'Espectador_Prueba', amount, tier: '1',
    message: t.key === 'raid' ? '' : '¡Hola! Esto es una alerta de prueba',
    reward: 'Hidratarse', test: true
  };
}
