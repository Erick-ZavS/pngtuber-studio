// Dibuja y reproduce alertas (Twitch / Kick) dentro de un lienzo de 1920x1080.
// Lo usan el overlay de OBS (alerts.html) y la vista previa del panel.
import { ALERT_CANVAS, ALERT_TYPES } from './defaults.js';

export const PLATFORM = {
  twitch: { label: 'Twitch', color: '#9146ff' },
  kick: { label: 'Kick', color: '#53fc18' }
};

// Iconos incluidos para cuando la alerta no tiene imagen propia.
const ICONS = {
  follow: '<path d="M32 56 C10 40 4 28 8 18 C12 8 26 6 32 17 C38 6 52 8 56 18 C60 28 54 40 32 56Z"/>',
  sub: '<path d="M32 4 L40 23 L60 24 L44 37 L50 58 L32 46 L14 58 L20 37 L4 24 L24 23Z"/>',
  gift: '<path d="M8 26 H56 V36 H8Z M12 36 H52 V58 H12Z"/><path d="M29 26 V58 H35 V26Z" fill="#0004"/><path d="M32 25 C24 8 10 12 16 22 C19 26 32 25 32 25 C32 25 45 26 48 22 C54 12 40 8 32 25Z"/>',
  cheer: '<path d="M32 4 L54 24 L32 60 L10 24Z"/><path d="M10 24 H54 L32 60Z" fill="#0003"/>',
  raid: '<path d="M32 4 C44 14 48 28 44 44 L20 44 C16 28 20 14 32 4Z"/><circle cx="32" cy="24" r="6" fill="#0005"/><path d="M20 38 L10 52 L22 48Z M44 38 L54 52 L42 48Z M26 46 H38 L32 60Z"/>',
  redeem: '<circle cx="32" cy="32" r="26"/><path d="M32 14 L36 28 L50 32 L36 36 L32 50 L28 36 L14 32 L28 28Z" fill="#0005"/>'
};

export function iconSvg(type, color) {
  return `<svg viewBox="0 0 64 64" fill="${color}" xmlns="http://www.w3.org/2000/svg">${ICONS[type] || ICONS.follow}</svg>`;
}

// Valores que se pueden usar en los textos: {user} {amount} {message} {tier} {reward} {platform}
// (también {months}, {bits}, {viewers} y {count} como sinónimos de {amount}, y {currency}: «bits» o «KICKs»).
export function templateValues(alert) {
  const amount = alert.amount ? String(alert.amount) : '';
  return {
    user: alert.user || '', amount, months: amount, bits: amount, viewers: amount, count: amount,
    message: alert.message || '', tier: alert.tier || '', reward: alert.reward || '',
    platform: PLATFORM[alert.platform]?.label || alert.platform || '',
    currency: alert.platform === 'kick' ? 'KICKs' : 'bits'
  };
}

const HIGHLIGHT = new Set(['user', 'amount', 'months', 'bits', 'viewers', 'count', 'reward']);

// Convierte una plantilla en nodos DOM (sin innerHTML: el texto viene de espectadores).
export function fillTemplate(tpl, alert, accent) {
  const vals = templateValues(alert);
  const frag = document.createDocumentFragment();
  const parts = String(tpl || '').split(/(\{[a-z]+\})/g);
  let text = '';
  for (const part of parts) {
    const m = /^\{([a-z]+)\}$/.exec(part);
    if (m && m[1] in vals) {
      const v = vals[m[1]];
      text += v;
      if (!v) continue;
      if (HIGHLIGHT.has(m[1])) {
        const s = document.createElement('span');
        s.className = 'al-hl';
        s.style.color = accent;
        s.textContent = v;
        frag.appendChild(s);
      } else frag.appendChild(document.createTextNode(v));
    } else if (part) {
      text += part;
      frag.appendChild(document.createTextNode(part));
    }
  }
  // Quitar separadores sueltos al final (p. ej. «Mes 3 · » sin mensaje).
  const last = frag.lastChild;
  if (last?.nodeType === 3) last.textContent = last.textContent.replace(/[\s·|,:\-–—]+$/, '');
  return { frag, empty: !text.replace(/[\s·|,:\-–—]+/g, '') };
}

function rgba(hex, a) {
  const n = parseInt(String(hex).slice(1), 16) || 0;
  return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
}

// Crea el elemento de una alerta, posicionado en coordenadas del lienzo.
export function buildAlert(t, alert) {
  const st = t.style;
  const el = document.createElement('div');
  el.className = `al-box al-${t.layout} al-align-${st.align}`;
  Object.assign(el.style, { left: `${t.x}px`, top: `${t.y}px`, width: `${t.w}px`, height: `${t.h}px` });

  const card = document.createElement('div');
  card.className = 'al-card';
  card.style.fontFamily = `'${st.font}', system-ui, sans-serif`;
  card.style.color = st.color;
  card.style.borderRadius = `${st.radius}px`;
  if (st.bgOpacity > 0) {
    card.style.background = rgba(st.bg, st.bgOpacity);
    card.style.border = `3px solid ${rgba(st.accent, 0.55)}`;
  }
  if (st.shadow) {
    card.style.boxShadow = st.bgOpacity > 0 ? `0 0 34px ${rgba(st.accent, 0.35)}, 0 10px 30px rgba(0,0,0,.35)` : 'none';
    card.style.textShadow = '0 2px 6px rgba(0,0,0,.75), 0 0 2px rgba(0,0,0,.9)';
  }

  if (t.layout !== 'text') {
    const media = document.createElement('div');
    media.className = 'al-media';
    if (t.image) {
      const img = document.createElement('img');
      img.src = t.image;
      img.alt = '';
      media.appendChild(img);
    } else {
      media.innerHTML = iconSvg(alert.type, st.accent);
      media.classList.add('al-icon');
    }
    card.appendChild(media);
  }

  const text = document.createElement('div');
  text.className = 'al-text';
  const title = document.createElement('div');
  title.className = 'al-title';
  title.style.fontSize = `calc(${st.titleSize}px * var(--fit, 1))`;
  title.appendChild(fillTemplate(t.title, alert, st.accent).frag);
  text.appendChild(title);
  const msg = fillTemplate(t.message, alert, st.accent);
  if (!msg.empty) {
    const m = document.createElement('div');
    m.className = 'al-msg';
    m.style.fontSize = `calc(${st.messageSize}px * var(--fit, 1))`;
    m.appendChild(msg.frag);
    text.appendChild(m);
  }
  const p = PLATFORM[alert.platform];
  if (p) {
    const tag = document.createElement('span');
    tag.className = 'al-platform';
    tag.textContent = p.label;
    tag.style.background = p.color;
    tag.style.color = alert.platform === 'kick' ? '#0b0b0b' : '#fff';
    card.appendChild(tag);
  }
  card.appendChild(text);
  el.appendChild(card);
  return el;
}

// Reduce el texto si no cabe en la caja.
export function fitText(el) {
  const text = el.querySelector('.al-text');
  if (!text) return;
  let fit = 1;
  for (let i = 0; i < 14 && fit > 0.35; i++) {
    if (text.scrollHeight <= text.clientHeight + 1 && text.scrollWidth <= text.clientWidth + 1) break;
    fit *= 0.9;
    el.style.setProperty('--fit', fit.toFixed(3));
  }
  if (text.scrollWidth > text.clientWidth + 1) text.classList.add('al-wrap-any');
}

const OFF = 60;
const ANIMS = {
  fade: [{ opacity: 0 }, { opacity: 1 }],
  pop: [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1.06)', offset: 0.7 }, { opacity: 1, transform: 'scale(1)' }],
  zoom: [{ opacity: 0, transform: 'scale(1.6)' }, { opacity: 1, transform: 'scale(1)' }],
  bounce: [{ opacity: 0, transform: 'translateY(-120px)' }, { opacity: 1, transform: 'translateY(18px)', offset: 0.55 }, { transform: 'translateY(-8px)', offset: 0.8 }, { opacity: 1, transform: 'translateY(0)' }],
  'slide-up': [{ opacity: 0, transform: `translateY(${OFF * 2}px)` }, { opacity: 1, transform: 'translateY(0)' }],
  'slide-down': [{ opacity: 0, transform: `translateY(-${OFF * 2}px)` }, { opacity: 1, transform: 'translateY(0)' }],
  'slide-left': [{ opacity: 0, transform: `translateX(-${OFF * 3}px)` }, { opacity: 1, transform: 'translateX(0)' }],
  'slide-right': [{ opacity: 0, transform: `translateX(${OFF * 3}px)` }, { opacity: 1, transform: 'translateX(0)' }],
  none: [{ opacity: 1 }, { opacity: 1 }]
};

function animate(el, name, out) {
  const frames = ANIMS[name] || ANIMS.fade;
  const dur = name === 'none' ? 1 : out ? 450 : 650;
  const a = el.animate(out ? [...frames].reverse() : frames, {
    duration: dur, easing: out ? 'cubic-bezier(.5,0,.75,0)' : 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards'
  });
  // Si la página está oculta las animaciones se congelan: no dejar la cola bloqueada.
  return Promise.race([a.finished.catch(() => {}), new Promise(r => setTimeout(r, dur + 250))]);
}

// ---------------- sonidos ----------------
let audioCtx = null;
function ctx() {
  audioCtx ??= new AudioContext();
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}

// Notas: [frecuencia, inicio (s), duración (s), tipo de onda]
const SYNTHS = {
  chime: [[880, 0, 0.5, 'sine'], [1318.5, 0.12, 0.7, 'sine']],
  pop: [[600, 0, 0.12, 'triangle'], [900, 0.05, 0.12, 'triangle']],
  coin: [[987.8, 0, 0.09, 'square'], [1318.5, 0.08, 0.4, 'square']],
  fanfare: [[523.3, 0, 0.16, 'sawtooth'], [659.3, 0.15, 0.16, 'sawtooth'], [784, 0.3, 0.16, 'sawtooth'], [1046.5, 0.45, 0.6, 'sawtooth']],
  whoosh: null
};

export function playSound(sound, volume) {
  if (!sound || sound === 'none' || volume <= 0) return;
  try {
    if (sound in SYNTHS) {
      const c = ctx();
      const master = c.createGain();
      master.gain.value = volume * 0.35;
      master.connect(c.destination);
      const t0 = c.currentTime + 0.02;
      if (sound === 'whoosh') {
        const len = c.sampleRate * 0.7;
        const buf = c.createBuffer(1, len, c.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / len);
        const src = c.createBufferSource();
        src.buffer = buf;
        const f = c.createBiquadFilter();
        f.type = 'bandpass';
        f.Q.value = 1.2;
        f.frequency.setValueAtTime(300, t0);
        f.frequency.exponentialRampToValueAtTime(3000, t0 + 0.6);
        src.connect(f).connect(master);
        src.start(t0);
        return;
      }
      for (const [freq, at, dur, type] of SYNTHS[sound]) {
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = type;
        o.frequency.value = freq;
        g.gain.setValueAtTime(0, t0 + at);
        g.gain.linearRampToValueAtTime(type === 'sine' ? 1 : 0.45, t0 + at + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + at + dur);
        o.connect(g).connect(master);
        o.start(t0 + at);
        o.stop(t0 + at + dur + 0.05);
      }
      return;
    }
    const a = new Audio(sound);
    a.volume = Math.max(0, Math.min(1, volume));
    a.play().catch(() => {});
    return a;
  } catch { /* sin audio disponible */ }
}

// ---------------- cola de alertas ----------------
export class AlertPlayer {
  // stage: elemento del lienzo (1920x1080 en coordenadas CSS, escalado por fuera).
  constructor(stage, { getConfig, sound = () => true, onChange = () => {} } = {}) {
    this.stage = stage;
    this.getConfig = getConfig;
    this.sound = sound;
    this.onChange = onChange;
    this.queue = [];
    this.current = null;
    this.paused = false;
  }

  enqueue(alert) {
    if (this.queue.length > 100) this.queue.shift();
    this.queue.push(alert);
    this.next();
  }

  setPaused(p) {
    this.paused = !!p;
    if (!this.paused) this.next();
  }

  skip() {
    this.current?.skip();
  }

  clear() {
    this.queue.length = 0;
    this.skip();
  }

  async next() {
    if (this.current || this.paused || !this.queue.length) return;
    const alert = this.queue.shift();
    const cfg = this.getConfig();
    const t = cfg?.types?.[alert.type];
    if (!t) { this.next(); return; }
    let skipped = false, wake;
    const sleep = ms => new Promise(r => { wake = r; setTimeout(r, ms); });
    this.current = { skip: () => { skipped = true; wake?.(); } };
    this.onChange(true);

    const el = buildAlert(t, alert);
    this.stage.appendChild(el);
    fitText(el);
    const audio = this.sound() ? playSound(t.sound, t.volume * (cfg.volume ?? 1)) : null;
    await animate(el, t.animIn, false);
    if (!skipped) await sleep(t.duration);
    await animate(el, t.animOut, true);
    audio?.pause?.();
    el.remove();
    this.onChange(false);
    if (!skipped) await sleep(cfg.gapMs ?? 600);
    this.current = null;
    this.next();
  }
}

export function alertTypeLabel(key) {
  return ALERT_TYPES.find(t => t.key === key)?.label || key;
}

export { ALERT_CANVAS };
