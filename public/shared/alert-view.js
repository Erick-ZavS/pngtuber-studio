// Dibuja y reproduce alertas (Twitch / Kick) dentro de un lienzo de 1920x1080.
// Lo usan el overlay de OBS (alerts.html) y la vista previa del panel.
import { ALERT_CANVAS, ALERT_TYPES, pickVariant } from './defaults.js';
import { runEffect, loadImages } from './alert-fx.js';
import { playSound, playMusic } from './alert-sfx.js';

export { playSound, playMusic };

export const PLATFORM = {
  twitch: { label: 'Twitch', color: '#9146ff' },
  kick: { label: 'Kick', color: '#53fc18' },
  dota2: { label: 'Dota 2', color: '#c23c2a' }
};

// ---------------- iconos incluidos (SVG con degradados; se animan con CSS) ----------------
// a = color destacado, b = segundo color, g = id único del degradado
const ICONS = {
  heart: (g) => `<path fill="url(#${g})" d="M32 57C11 42 4 30 7 19 10 8 25 5 32 16 39 5 54 8 57 19 60 30 53 42 32 57Z"/><path fill="#fff" opacity=".45" d="M17 15c-5 2-7 7-6 12 1-5 4-9 9-10z"/>`,
  star: (g) => `<path fill="url(#${g})" d="M32 3l8.6 18.4 20.1 2.4-14.8 13.8 3.9 19.9L32 47.6 14.2 57.5l3.9-19.9L3.3 23.8l20.1-2.4z"/><path fill="#fff" opacity=".4" d="M32 10l5.5 12-5.5 8-5.5-8z"/>`,
  gift: (g, a, b) => `<rect x="6" y="24" width="52" height="11" rx="3" fill="url(#${g})"/><rect x="10" y="34" width="44" height="25" rx="3" fill="url(#${g})"/><rect x="28" y="24" width="8" height="35" fill="${b}" opacity=".9"/><path fill="${b}" d="M32 24c-6-14-18-14-18-6 0 5 9 6 18 6zm0 0c6-14 18-14 18-6 0 5-9 6-18 6z"/><rect x="10" y="34" width="44" height="4" fill="#000" opacity=".15"/>`,
  coin: (g, a, b, label) => `<circle cx="32" cy="32" r="28" fill="url(#${g})"/><circle cx="32" cy="32" r="21.5" fill="none" stroke="#7a5200" stroke-opacity=".45" stroke-width="2.5"/><text x="32" y="42" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="28" fill="#7a5200" fill-opacity=".75">${label}</text><path fill="#fff" opacity=".5" d="M14 22a21 21 0 0 1 14-11 25 25 0 0 0-10 13z"/>`,
  gem: (g, a, b) => `<path fill="url(#${g})" d="M18 8h28l14 16-28 34L4 24z"/><path fill="#fff" opacity=".35" d="M18 8h28l-6 16H24zM4 24h20l8 34z"/><path fill="#000" opacity=".15" d="M60 24H40l-8 34z"/>`,
  rocket: (g, a, b) => `<path fill="${b}" d="M24 46c-4 6-4 12-4 14 4-1 9-3 12-8zm16 0c4 6 4 12 4 14-4-1-9-3-12-8z"/><path fill="url(#${g})" d="M32 3c12 9 15 24 11 43H21C17 27 20 12 32 3z"/><circle cx="32" cy="24" r="6" fill="#fff" opacity=".85"/><circle cx="32" cy="24" r="3.5" fill="${b}"/><path fill="#ffb347" d="M26 47h12l-6 14z"/>`,
  crown: (g, a, b) => `<path fill="url(#${g})" d="M6 20l14 12 12-22 12 22 14-12-6 32H12z"/><rect x="12" y="50" width="40" height="7" rx="2" fill="url(#${g})"/><circle cx="32" cy="38" r="4.5" fill="${b}"/><circle cx="19" cy="41" r="3" fill="#fff" opacity=".7"/><circle cx="45" cy="41" r="3" fill="#fff" opacity=".7"/>`,
  sparkle: (g, a, b) => `<path fill="url(#${g})" d="M28 4c2 14 6 20 20 22-14 2-18 8-20 22-2-14-6-20-20-22 14-2 18-8 20-22z"/><path fill="${b}" d="M50 36c1 7 3 10 10 11-7 1-9 4-10 11-1-7-3-10-10-11 7-1 9-4 10-11z"/>`,
  sword: (g, a, b) => `<path fill="url(#${g})" d="M50 4h10v10L28 46l-10-10z"/><path fill="#fff" opacity=".4" d="M52 6h6L30 40l-3-3z"/><path fill="${b}" d="M12 34l18 18-5 5-6-6-9 9-5-5 9-9-6-6z"/>`,
  skull: (g, a, b) => `<path fill="url(#${g})" d="M32 4C17 4 7 14 7 28c0 8 4 14 9 18v10h32V46c5-4 9-10 9-18C57 14 47 4 32 4z"/><circle cx="22" cy="30" r="7" fill="#1b1530"/><circle cx="42" cy="30" r="7" fill="#1b1530"/><path fill="#1b1530" d="M29 42h6l-3-6z"/><path fill="${b}" opacity=".8" d="M22 50h4v6h-4zm8 0h4v6h-4zm8 0h4v6h-4z"/>`,
  trophy: (g, a, b) => `<path fill="none" stroke="url(#${g})" stroke-width="5" d="M16 14H6c0 12 6 18 14 18M48 14h10c0 12-6 18-14 18"/><path fill="url(#${g})" d="M14 6h36v14c0 12-8 20-18 20S14 32 14 20z"/><rect x="28" y="38" width="8" height="10" fill="url(#${g})"/><rect x="18" y="48" width="28" height="9" rx="2" fill="${b}"/>`
};
const TYPE_ICON = { follow: 'heart', sub: 'star', gift: 'gift', cheer: 'coin', raid: 'rocket', redeem: 'sparkle', dota_kill: 'sword', dota_firstblood: 'sword', dota_roshan: 'skull', dota_match: 'trophy' };
let gradSeq = 0;

export function iconName(v, alert) {
  if (v?.icon && v.icon !== 'auto') return v.icon;
  if (alert?.type === 'cheer' && alert.platform === 'twitch') return 'gem';
  return TYPE_ICON[alert?.type] || 'star';
}

export function iconSvg(name, a, b = '#ffffff', platform) {
  const draw = ICONS[name] || ICONS[TYPE_ICON[name]] || ICONS.star;
  const g = `alg${++gradSeq}`;
  const gold = name === 'coin' || name === 'trophy' || name === 'crown';
  const c1 = gold ? '#ffe680' : lighten(a, 0.35), c2 = gold ? '#e0a100' : a;
  const label = platform === 'twitch' ? 'B' : 'K';
  return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>${draw(g, a, b, label)}</svg>`;
}

// ---------------- textos ----------------
// Valores que se pueden usar en los textos: {user} {amount} {message} {tier} {reward} {platform}
// (también {months}, {bits}, {viewers} y {count} como sinónimos de {amount}, y {currency}: «bits» o «KICKs»).
export function templateValues(alert) {
  const amount = alert.amount ? Number(alert.amount).toLocaleString('es') : '';
  return {
    user: alert.user || '', amount, months: amount, bits: amount, viewers: amount, count: amount,
    message: alert.message || '', tier: alert.tier || '', reward: alert.reward || '',
    platform: PLATFORM[alert.platform]?.label || alert.platform || '',
    currency: alert.platform === 'kick' ? 'KICKs' : 'bits'
  };
}

const HIGHLIGHT = new Set(['user', 'amount', 'months', 'bits', 'viewers', 'count', 'reward']);

// Convierte una plantilla en nodos DOM (sin innerHTML: el texto viene de espectadores).
export function fillTemplate(tpl, alert) {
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

// Parte el texto en letras (para animarlas una a una). Cada palabra queda junta para que no se corte.
function splitLetters(root) {
  let i = 0;
  const walk = node => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 1) { walk(child); continue; }
      if (child.nodeType !== 3) continue;
      const frag = document.createDocumentFragment();
      for (const piece of child.textContent.split(/(\s+)/)) {
        if (!piece) continue;
        if (/^\s+$/.test(piece)) { frag.appendChild(document.createTextNode(' ')); continue; }
        const word = document.createElement('span');
        word.className = 'al-word';
        for (const ch of piece) {
          const s = document.createElement('span');
          s.className = 'al-ch';
          s.style.setProperty('--i', Math.min(i++, 60));
          s.textContent = ch;
          word.appendChild(s);
        }
        frag.appendChild(word);
      }
      child.replaceWith(frag);
    }
  };
  walk(root);
}

// ---------------- colores ----------------
function rgb(hex) {
  const n = parseInt(String(hex).slice(1), 16) || 0;
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}
export function rgba(hex, a) {
  const [r, g, b] = rgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
function lighten(hex, k) {
  const [r, g, b] = rgb(hex).map(c => Math.round(c + (255 - c) * k));
  return `rgb(${r},${g},${b})`;
}

const isVideo = url => /\.(webm|mp4)(\?|#|$)/i.test(url);
const fresh = url => (/^(data|blob):/.test(url) ? url : `${url}${url.includes('?') ? '&' : '?'}play=${Date.now().toString(36)}`);

// ---------------- construir una alerta ----------------
// v: variante (caja, textos y estilo). live = true en la reproducción (los GIF/vídeos empiezan desde el principio).
export function buildAlert(v, alert, { live = false } = {}) {
  const st = v.style;
  const el = document.createElement('div');
  el.className = `al-box al-${v.layout} al-theme-${st.theme} al-align-${st.align} al-text-${v.textAnim}${st.shadow ? ' al-shadow' : ''}${st.halo ? ' al-halo' : ''} al-fx-${v.effect}`;
  Object.assign(el.style, { left: `${v.x}px`, top: `${v.y}px`, width: `${v.w}px`, height: `${v.h}px` });
  const vars = {
    '--acc': st.accent, '--acc2': st.accent2, '--acc-15': rgba(st.accent, 0.15), '--acc-30': rgba(st.accent, 0.3),
    '--acc-55': rgba(st.accent, 0.55), '--acc2-30': rgba(st.accent2, 0.3),
    '--bg1': rgba(st.bg, st.bgOpacity), '--bg2': rgba(st.bg, st.bgOpacity * 0.72),
    '--radius': `${st.radius}px`, '--dur': `${v.duration}ms`
  };
  for (const [k, val] of Object.entries(vars)) el.style.setProperty(k, val);

  if (v.effect === 'supernova' || v.effect === 'legendary') {
    const rays = document.createElement('div'); // rayos de luz girando detrás del texto
    rays.className = 'al-rays';
    el.appendChild(rays);
  }
  const card = document.createElement('div');
  card.className = 'al-card';
  card.style.fontFamily = `'${st.font}', 'Segoe UI', system-ui, sans-serif`;
  card.style.color = st.color;
  if (st.bgOpacity <= 0) card.classList.add('al-nobg');

  if (v.layout !== 'text') {
    const media = document.createElement('div');
    media.className = 'al-media';
    if (v.image) {
      let m;
      if (isVideo(v.image)) {
        m = document.createElement('video');
        Object.assign(m, { muted: true, loop: true, autoplay: true, playsInline: true });
        m.src = v.image;
      } else {
        m = document.createElement('img');
        m.alt = '';
        m.src = live ? fresh(v.image) : v.image;
      }
      media.appendChild(m);
    } else {
      const name = iconName(v, alert);
      media.classList.add('al-icon', `al-ico-${name}`);
      const spin = document.createElement('div');
      spin.className = 'al-ico';
      spin.innerHTML = iconSvg(name, st.accent, st.accent2, alert.platform);
      media.appendChild(spin);
    }
    card.appendChild(media);
  }

  const text = document.createElement('div');
  text.className = 'al-text';
  const title = document.createElement('div');
  title.className = 'al-title';
  title.style.fontSize = `calc(${st.titleSize}px * var(--fit, 1))`;
  title.appendChild(fillTemplate(v.title, alert).frag);
  if (v.textAnim === 'letters' || v.textAnim === 'wave') splitLetters(title);
  text.appendChild(title);
  const msg = fillTemplate(v.message, alert);
  if (!msg.empty) {
    const m = document.createElement('div');
    m.className = 'al-msg';
    m.style.fontSize = `calc(${st.messageSize}px * var(--fit, 1))`;
    m.appendChild(msg.frag);
    text.appendChild(m);
  }
  card.appendChild(text);

  const p = PLATFORM[alert.platform];
  if (p) {
    const tag = document.createElement('span');
    tag.className = 'al-platform';
    tag.textContent = p.label;
    tag.style.setProperty('--pc', p.color);
    card.appendChild(tag);
  }
  if (st.theme !== 'minimal') {
    const shine = document.createElement('div');
    shine.className = 'al-shine';
    card.appendChild(shine);
  }
  if (st.progress && st.theme !== 'minimal') {
    const bar = document.createElement('div');
    bar.className = 'al-progress';
    card.appendChild(bar);
  }
  el.appendChild(card);
  return el;
}

// Espera (como mucho un momento) a que la imagen/GIF esté lista para que se vea desde el primer fotograma.
function mediaReady(el) {
  const m = el.querySelector('.al-media img, .al-media video');
  if (!m) return Promise.resolve();
  const ready = m.tagName === 'VIDEO'
    ? new Promise(r => { if (m.readyState >= 2) r(); else m.addEventListener('loadeddata', r, { once: true }); m.addEventListener('error', r, { once: true }); })
        .then(() => { m.currentTime = 0; return m.play?.().catch(() => {}); })
    : (m.decode?.() || Promise.resolve()).catch(() => {});
  return Promise.race([ready, new Promise(r => setTimeout(r, 1500))]);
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

// ---------------- animaciones de entrada / salida (la salida es la entrada al revés) ----------------
const ANIMS = {
  'from-right': [{ opacity: 0, transform: 'translateX(320px)', filter: 'blur(10px)' }, { opacity: 1, filter: 'blur(0)', offset: 0.6 }, { opacity: 1, transform: 'translateX(0)', filter: 'blur(0)' }],
  'from-left': [{ opacity: 0, transform: 'translateX(-320px)', filter: 'blur(10px)' }, { opacity: 1, filter: 'blur(0)', offset: 0.6 }, { opacity: 1, transform: 'translateX(0)', filter: 'blur(0)' }],
  rise: [{ opacity: 0, transform: 'translateY(90px) scale(.97)', filter: 'blur(6px)' }, { opacity: 1, transform: 'translateY(0) scale(1)', filter: 'blur(0)' }],
  drop: [{ opacity: 0, transform: 'translateY(-90px) scale(.97)', filter: 'blur(6px)' }, { opacity: 1, transform: 'translateY(0) scale(1)', filter: 'blur(0)' }],
  soft: [{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'scale(1)' }],
  blur: [{ opacity: 0, transform: 'scale(1.08)', filter: 'blur(26px)' }, { opacity: 1, transform: 'scale(1)', filter: 'blur(0)' }],
  pop: [{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1.07)', offset: 0.55 }, { transform: 'scale(.98)', offset: 0.8 }, { opacity: 1, transform: 'scale(1)' }],
  slam: [{ opacity: 0, transform: 'scale(3.2)', filter: 'blur(10px)' }, { opacity: 1, transform: 'scale(.9)', filter: 'blur(0)', offset: 0.45 }, { transform: 'scale(1.05)', filter: 'blur(0)', offset: 0.7 }, { opacity: 1, transform: 'scale(1)', filter: 'blur(0)' }],
  zoom: [{ opacity: 0, transform: 'scale(2.4)', filter: 'blur(14px)' }, { opacity: 1, transform: 'scale(.97)', filter: 'blur(0)', offset: 0.65 }, { opacity: 1, transform: 'scale(1)', filter: 'blur(0)' }],
  flip: [{ opacity: 0, transform: 'perspective(1400px) rotateX(-80deg)', transformOrigin: '50% 0' }, { opacity: 1, transform: 'perspective(1400px) rotateX(0)', transformOrigin: '50% 0' }],
  bounce: [{ opacity: 0, transform: 'translateY(-140px)' }, { opacity: 1, transform: 'translateY(16px)', offset: 0.55 }, { transform: 'translateY(-6px)', offset: 0.8 }, { opacity: 1, transform: 'translateY(0)' }],
  none: [{ opacity: 1 }, { opacity: 1 }]
};
const IN_MS = { slam: 1000, 'from-right': 950, 'from-left': 950, zoom: 900, pop: 750, flip: 800, bounce: 900, blur: 900 };

function animate(el, name, out) {
  const frames = ANIMS[name] || ANIMS.soft;
  const dur = name === 'none' ? 1 : out ? 600 : IN_MS[name] || 800;
  const a = el.animate(out ? [...frames].reverse() : frames, {
    duration: dur, easing: out ? 'cubic-bezier(.55,0,.75,.2)' : 'cubic-bezier(.16,1,.3,1)', fill: 'forwards'
  });
  // Si la página está oculta las animaciones se congelan: no dejar la cola bloqueada.
  return Promise.race([a.finished.catch(() => {}), new Promise(r => setTimeout(r, dur + 250))]);
}

// ---------------- voz (TTS) ----------------
// Intenta la voz de Windows del servidor (/api/tts); si no hay, usa la del navegador.
// Devuelve { done: Promise, stop() }.
function speak(text, tts, volume) {
  let stopped = false, audio = null, finish;
  const done = new Promise(r => { finish = r; });
  const browserVoice = () => {
    if (stopped || !('speechSynthesis' in window)) return finish();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'es-MX';
    u.volume = Math.max(0, Math.min(1, volume));
    u.rate = Math.max(0.5, Math.min(2, 1 + (tts.rate || 0) / 10));
    u.onend = u.onerror = () => finish();
    speechSynthesis.speak(u);
  };
  fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) })
    .then(r => (r.ok ? r.json() : null))
    .then(d => {
      if (stopped) return finish();
      if (!d?.url) return browserVoice();
      audio = new Audio(d.url);
      audio.volume = Math.max(0, Math.min(1, volume));
      audio.onended = () => finish();
      audio.onerror = () => browserVoice();
      audio.play().catch(() => browserVoice());
    })
    .catch(browserVoice);
  return {
    done,
    stop() {
      stopped = true;
      audio?.pause();
      if ('speechSynthesis' in window) speechSynthesis.cancel();
      finish();
    }
  };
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
    if (!t?.variants?.length) { this.next(); return; }
    const v = pickVariant(t, alert.amount);
    let skipped = false, wake;
    const sleep = ms => new Promise(r => { wake = r; setTimeout(r, ms); });
    const rainImgs = v.emoteRain && alert.emotes?.length ? loadImages(alert.emotes) : null;
    this.current = { skip: () => { skipped = true; wake?.(); } };
    this.onChange(true);

    const el = buildAlert(v, alert, { live: true });
    el.style.visibility = 'hidden';
    this.stage.appendChild(el);
    fitText(el);
    await mediaReady(el);
    el.style.visibility = '';
    el.classList.add('al-play');
    const fx = runEffect(this.stage, v.effect, {
      box: { x: v.x, y: v.y, w: v.w, h: v.h }, colors: [v.style.accent, v.style.accent2],
      intensity: v.intensity, duration: v.duration, coins: iconName(v, alert) === 'coin'
    });
    const withSound = this.sound();
    const audio = withSound ? playSound(v.sound, v.volume * (cfg.volume ?? 1)) : null;
    const music = withSound ? playMusic(v.music, v.musicVolume * (cfg.volume ?? 1)) : null;
    const rain = rainImgs ? runEffect(this.stage, 'emotes', {
      box: { x: v.x, y: v.y, w: v.w, h: v.h }, intensity: Math.max(0.6, v.intensity), duration: v.duration, images: rainImgs
    }) : null;
    await animate(el, v.animIn, false);
    // La voz empieza tras la entrada; la alerta dura lo que sea mayor: su duración o lo que tarde en leerse (máx. +30 s).
    const voice = withSound && v.tts && alert.ttsText && !skipped
      ? speak(alert.ttsText, cfg.tts || {}, (cfg.tts?.volume ?? 0.9) * (cfg.volume ?? 1)) : null;
    if (!skipped) {
      const started = Date.now();
      await sleep(v.duration);
      if (voice && !skipped) {
        const left = Math.max(0, v.duration + 30000 - (Date.now() - started));
        await Promise.race([voice.done, sleep(left)]);
      }
    }
    voice?.stop();
    fx.stop();
    rain?.stop();
    el.classList.add('al-leaving');
    music?.stop();
    await animate(el, v.animOut, true);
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
