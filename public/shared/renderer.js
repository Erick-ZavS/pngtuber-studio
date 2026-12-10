// Renderizador del avatar: imágenes, parpadeo, expresiones y efectos animados.
// Lo usan tanto el overlay de OBS como la vista previa del panel.
import { DEFAULT_EFFECTS, DEFAULT_LAYOUT, fillDefaults } from './defaults.js';

const views = new Set();
let lastFrame = performance.now();

function tick(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  for (const v of views) v.update(dt, now / 1000);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

const ease = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
const rand = (a, b) => a + Math.random() * (b - a);

function hexToRgba(hex, a) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  const n = m ? parseInt(m[1], 16) : 0xffffff;
  return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a.toFixed(3)})`;
}

export class AvatarView {
  constructor(parent, { round = false } = {}) {
    this.el = document.createElement('div');
    this.el.className = 'pt-avatar' + (round ? ' pt-round' : '');
    this.motion = document.createElement('div');
    this.motion.className = 'pt-motion';
    this.fx = document.createElement('div');
    this.fx.className = 'pt-fx';
    this.layers = {};
    for (const name of ['idle', 'talking', 'shouting', 'muted']) {
      const img = document.createElement('img');
      img.className = `pt-layer pt-${name}`;
      img.draggable = false;
      img.alt = '';
      img.style.opacity = name === 'idle' ? '1' : '0';
      this.layers[name] = img;
      this.fx.appendChild(img);
    }
    this.motion.appendChild(this.fx);
    this.el.appendChild(this.motion);
    parent.appendChild(this.el);

    this.state = { speaking: false, shouting: false, level: 0, muted: false };
    this.expressionId = null;
    this.p = { talk: 0, shout: 0, lvl: 0, avg: 0, y: 0, vy: 0, jx: 0, jy: 0, lastHop: -1, nextHop: 0.45 };
    // Golpes recibidos (lanzamientos): retroceso, giro, aplastado, temblor y destello.
    this.h = { x: 0, vx: 0, r: 0, vr: 0, s: 0, vs: 0, flash: 0, shake: 0, shakeAmp: 0, spin: -1, spinDir: 1, sx: 0, sy: 0 };
    this.tempExpr = null;
    this.tempTimer = null;
    // Gesto «Cantando»: mientras suena una canción del bot de música.
    this.singing = false;
    this.p.sing = 0;
    this.nextNote = 0;
    this.blinking = false;
    this.nextBlink = performance.now() / 1000 + rand(2, 5);
    this.height = 300;
    this.ro = new ResizeObserver(([e]) => {
      this.height = e.contentRect.height || 300;
      this.el.style.setProperty('--pt-h', `${Math.round(Math.min(this.height, (e.contentRect.width || this.height) * 1.4))}px`);
    });
    this.ro.observe(this.el);
    this.bubble = null;
    this.bubbleKey = '';
    views.add(this);
  }

  // Globo de texto de la mascota con el comentario fijado. pinned = { parts, user, color, at } | null
  // opts = { position: 'top'|'left'|'right', scale, showUser }
  setBubble(pinned, opts = {}) {
    const key = pinned ? JSON.stringify([pinned.at, pinned.parts, opts]) : '';
    if (key === this.bubbleKey) return;
    this.bubbleKey = key;
    const old = this.bubble;
    this.bubble = null;
    if (old) {
      old.classList.add('out');
      setTimeout(() => old.remove(), 450);
    }
    if (!pinned) return;
    const b = document.createElement('div');
    const pos = opts.position || 'auto';
    b.className = `pt-bubble pos-${pos === 'auto' ? this.autoSide() : pos}`;
    b.style.setProperty('--bs', String(opts.scale || 1));
    bubbleStyle(b, opts);
    if (opts.showUser !== false && pinned.user) {
      const u = document.createElement('div');
      u.className = 'pt-bubble-user';
      u.textContent = pinned.user;
      if (pinned.color) u.style.color = pinned.color;
      b.appendChild(u);
    }
    const t = document.createElement('div');
    t.className = 'pt-bubble-text';
    for (const p of pinned.parts || []) {
      if (p.t === 'emote') {
        const img = document.createElement('img');
        img.src = p.url;
        img.alt = p.name || '';
        t.appendChild(img);
      } else t.appendChild(document.createTextNode(p.v));
    }
    b.appendChild(t);
    this.el.appendChild(b);
    this.bubble = b;
    // En automático el globo cambia de lado si el avatar se mueve (por ejemplo la mascota caminando).
    clearInterval(this.bubbleSideTimer);
    if (pos === 'auto') this.bubbleSideTimer = setInterval(() => {
      if (this.bubble !== b) return;
      const side = this.autoSide();
      if (!b.classList.contains(`pos-${side}`)) { b.className = `pt-bubble pos-${side} swap`; bubbleStyle(b, opts); }
    }, 300);
  }

  // Hacia dónde sale el globo en automático: hacia el centro de la pantalla.
  autoSide() {
    const r = this.el.getBoundingClientRect(), vw = innerWidth || 1;
    const cx = (r.left + r.width / 2) / vw;
    return cx > 0.6 ? 'left' : cx < 0.4 ? 'right' : 'top';
  }

  destroy() {
    clearTimeout(this.tempTimer);
    clearInterval(this.bubbleSideTimer);
    views.delete(this);
    this.ro.disconnect();
    this.el.remove();
  }

  setAvatar(avatar) {
    this.avatar = avatar;
    // Invisible: no se dibuja, pero el globo, los golpes y las reacciones siguen funcionando.
    this.el.classList.toggle('pt-invisible', !!avatar?.invisible);
    this.fxCfg = fillDefaults(structuredClone(avatar?.effects || {}), structuredClone(DEFAULT_EFFECTS));
    this.layout = fillDefaults(structuredClone(avatar?.layout || {}), structuredClone(DEFAULT_LAYOUT));
    const ms = Math.max(0, this.fxCfg.transitionMs);
    for (const img of Object.values(this.layers)) img.style.transition = `opacity ${ms}ms ease`;
    this.applyImages();
  }

  setState(patch) {
    const wasSpeaking = this.state.speaking, wasShouting = this.isShouting();
    Object.assign(this.state, patch);
    if (this.state.muted) this.state.speaking = false;
    if (!this.state.speaking) this.state.shouting = false;
    if (!wasSpeaking && this.state.speaking) this.hop(1);
    else if (!wasShouting && this.isShouting()) this.hop(1.3);
    this.applyImages();
  }

  // Gesto «Gritando»: solo llega desde el micrófono cuando la voz supera el umbral de grito.
  isShouting() {
    return !!(this.state.speaking && this.state.shouting && this.fxCfg?.shout?.enabled);
  }

  setExpression(id) {
    this.expressionId = id || null;
    this.applyImages();
  }

  // Suena (o deja de sonar) una canción: cambia a las imágenes «Cantando» y se mueve al ritmo.
  setSinging(on) {
    if (this.singing === !!on) return;
    this.singing = !!on;
    this.applyImages();
  }

  isSinging() {
    return !!(this.singing && this.fxCfg?.sing?.enabled);
  }

  // Muestra una expresión (por id o por nombre) durante unos milisegundos y vuelve a la que había.
  flashExpression(idOrName, ms) {
    const key = String(idOrName || '').trim().toLowerCase();
    const expr = key && this.avatar?.expressions?.find(e => e.id === idOrName || e.name.trim().toLowerCase() === key);
    if (!expr) return false;
    clearTimeout(this.tempTimer);
    this.tempExpr = expr.id;
    this.applyImages();
    this.tempTimer = setTimeout(() => { this.tempExpr = null; this.applyImages(); }, ms);
    return true;
  }

  // Golpe de un objeto lanzado. dir: hacia dónde empuja (-1 izquierda, 1 derecha).
  hit({ dir = 1, strength = 1, kind = 'knock' } = {}) {
    const h = this.h, H = this.height, k = Math.max(0.1, strength);
    if (kind === 'pet') {
      // Caricia: se encoge un poco y se balancea con gusto, sin destello de golpe.
      h.vs -= 2.6 * k;
      h.vr += dir * 26 * k;
      return;
    }
    h.flash = Math.min(1, h.flash + 0.7);
    if (kind === 'knock') {
      h.vx += dir * H * 1.6 * k;
      h.vr += dir * 160 * k;
      h.vs -= 2.5 * k;
    } else if (kind === 'shake') {
      // Golpes seguidos (ráfagas) suman temblor, con tope.
      h.shakeAmp = Math.min(0.08 * H, (h.shake > 0 ? h.shakeAmp : 0) + 0.03 * H * k * (h.shake > 0 ? 0.3 : 1));
      h.shake = Math.max(h.shake, 0.25 + 0.2 * k);
      h.vs -= 1.5 * k;
    } else if (kind === 'squash') {
      h.vs -= 6 * k;
    } else if (kind === 'spin') {
      // En una ráfaga no se reinicia la vuelta en cada golpe.
      if (h.spin < 0) { h.spin = 0; h.spinDir = dir; }
      h.vx += dir * H * 0.6 * k;
    }
  }

  images() {
    const base = this.avatar?.images || {};
    const expr = this.avatar?.expressions?.find(e => e.id === (this.tempExpr || this.expressionId));
    // Cantando: la imagen «Cantando» sustituye a la de reposo; al hablar se usa «Cantando (hablando)»
    // o, si no hay, la de hablar normal. Una expresión elegida a mano tiene prioridad.
    if (!expr && this.isSinging() && base.singing) {
      return { ...base, idle: base.singing, idleBlink: '', talking: base.singingTalking || base.talking || base.singing, talkingBlink: base.singingTalking ? '' : base.talkingBlink };
    }
    if (!expr) return base;
    // Una expresión reemplaza reposo/hablar; sin parpadeo propio para no mezclar caras.
    return { idle: expr.idle || base.idle, talking: expr.talking || expr.idle || base.talking, idleBlink: '', talkingBlink: '', shouting: base.shouting, muted: base.muted };
  }

  applyImages() {
    const im = this.images();
    const blink = this.blinking && this.fxCfg?.blink.enabled;
    const idleSrc = (blink && im.idleBlink) || im.idle || im.talking || '';
    const talkSrc = (blink && im.talkingBlink) || im.talking || idleSrc;
    setSrc(this.layers.idle, idleSrc);
    setSrc(this.layers.talking, talkSrc);
    setSrc(this.layers.shouting, im.shouting || '');
    setSrc(this.layers.muted, im.muted || '');

    const mutedImg = this.state.muted && im.muted;
    const shouting = !mutedImg && this.isShouting() && !!im.shouting;
    const talking = !shouting && this.state.speaking && talkSrc !== idleSrc;
    this.layers.muted.style.opacity = mutedImg ? '1' : '0';
    this.layers.shouting.style.opacity = shouting ? '1' : '0';
    this.layers.talking.style.opacity = !mutedImg && talking ? '1' : '0';
    this.layers.idle.style.opacity = !mutedImg && !talking && !shouting ? '1' : '0';
    this.el.classList.toggle('pt-empty', !idleSrc && !im.muted);
  }

  hop(strength) {
    const b = this.fxCfg?.bounce;
    if (!b?.enabled) return;
    const omega = Math.sqrt(b.stiffness);
    const v = -(b.height / 100) * this.height * omega * strength;
    this.p.vy = Math.min(this.p.vy, v);
    this.p.lastHop = performance.now() / 1000;
    this.p.nextHop = rand(0.32, 0.6);
  }

  update(dt, t) {
    if (!this.fxCfg) return;
    const f = this.fxCfg, p = this.p, s = this.state, H = this.height;
    const target = s.speaking ? 1 : 0;
    p.talk = ease(p.talk, target, target > p.talk ? 22 : 7, dt);
    const shoutTarget = this.isShouting() ? 1 : 0;
    p.shout = ease(p.shout, shoutTarget, shoutTarget > p.shout ? 18 : 5, dt);
    const sh = f.shout.enabled ? p.shout : 0;
    p.lvl = ease(p.lvl, s.speaking ? s.level : 0, 18, dt);
    p.avg = ease(p.avg, p.lvl, 3, dt);

    // Rebotes por sílaba (picos de volumen) y rebote periódico mientras se habla.
    if (s.speaking && f.bounce.enabled) {
      const since = t - p.lastHop;
      if (f.bounce.syllables && p.lvl > p.avg + 0.1 && since > 0.16) this.hop(0.55 + 0.45 * p.lvl);
      else if (since > p.nextHop) this.hop(0.45);
    }

    // Muelle amortiguado para el desplazamiento vertical.
    const k = f.bounce.stiffness, c = f.bounce.damping;
    p.vy += (-k * p.y - c * p.vy) * dt;
    p.y += p.vy * dt;

    // Parpadeo
    if (f.blink.enabled) {
      if (!this.blinking && t >= this.nextBlink) {
        this.blinking = true;
        this.blinkEnd = t + f.blink.durationMs / 1000;
        this.applyImages();
      } else if (this.blinking && t >= this.blinkEnd) {
        this.blinking = false;
        // A veces doble parpadeo, como una persona real.
        this.nextBlink = t + (Math.random() < 0.15 ? 0.18 : rand(f.blink.minMs, Math.max(f.blink.minMs, f.blink.maxMs)) / 1000);
        this.applyImages();
      }
    }

    let y = p.y + (this.layout.offsetY / 100) * H, x = 0, rot = 0, sx = 1, sy = 1;
    let scale = this.layout.scale;

    if (f.breathe.enabled) {
      const b = Math.sin(t * f.breathe.speed * Math.PI * 2 * 0.5) * (f.breathe.amount / 100) * (1 - p.talk * 0.6);
      sy *= 1 + b;
      sx *= 1 - b * 0.4;
    }
    if (f.sway.enabled) rot += Math.sin(t * f.sway.speed * 2) * f.sway.degrees * p.talk;
    if (f.squash.enabled && f.bounce.enabled) {
      const v = p.vy / Math.max(1, H);
      const st = Math.max(-0.12, Math.min(0.12, -v * 0.12 * f.squash.amount));
      sy *= 1 + st;
      sx *= 1 - st * 0.6;
    }
    if (f.scaleTalk.enabled) scale *= 1 + (f.scaleTalk.amount / 100) * p.talk * (0.6 + 0.4 * p.lvl);
    scale *= 1 + (f.shout.zoom / 100) * sh;
    const shakePct = (f.shake.enabled ? f.shake.amount * p.lvl : 0) + f.shout.shake * sh;
    if (shakePct > 0.001) {
      const amp = (shakePct / 100) * H * p.talk;
      p.jx = ease(p.jx, rand(-amp, amp), 30, dt);
      p.jy = ease(p.jy, rand(-amp, amp), 30, dt);
      x += p.jx; y += p.jy;
    }
    // Cantando: balanceo y saltito al ritmo (no sustituye al brillo ni a los rebotes al hablar).
    p.sing = ease(p.sing, this.isSinging() ? 1 : 0, 4, dt);
    if (p.sing > 0.001) {
      const g = f.sing, beat = t * (g.bpm / 60) * Math.PI;
      rot += Math.sin(beat) * g.sway * p.sing;
      y -= Math.abs(Math.sin(beat)) * (g.bob / 100) * H * p.sing;
      if (g.notes && this.isSinging() && t >= this.nextNote) {
        this.nextNote = t + (60 / g.bpm) * (0.8 + Math.random());
        this.note();
      }
    }

    // Golpes: muelles amortiguados para el retroceso, el giro y el aplastado.
    const h = this.h;
    h.vx += (-170 * h.x - 13 * h.vx) * dt; h.x += h.vx * dt;
    h.vr += (-170 * h.r - 12 * h.vr) * dt; h.r += h.vr * dt;
    h.vs += (-320 * h.s - 11 * h.vs) * dt; h.s += h.vs * dt;
    h.s = Math.max(-0.35, Math.min(0.35, h.s));
    x += h.x;
    rot += Math.max(-35, Math.min(35, h.r));
    sy *= 1 + h.s;
    sx *= 1 - h.s * 0.6;
    if (h.shake > 0) {
      h.shake -= dt;
      const a = h.shakeAmp * Math.max(0, Math.min(1, h.shake / 0.25));
      h.sx = ease(h.sx, rand(-a, a), 40, dt);
      h.sy = ease(h.sy, rand(-a, a), 40, dt);
      x += h.sx; y += h.sy;
    }
    if (h.spin >= 0) {
      h.spin += dt / 0.7;
      const t = Math.min(1, h.spin), back = 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2); // easeOutBack
      rot += h.spinDir * 360 * back;
      if (t >= 1) h.spin = -1;
    }
    h.flash = Math.max(0, h.flash - dt * 4);

    if (this.layout.flip) sx *= -1;

    this.motion.style.transform =
      `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) rotate(${rot.toFixed(3)}deg) scale(${(sx * scale).toFixed(4)},${(sy * scale).toFixed(4)})`;

    // Filtros: brillo, oscurecer en silencio, resplandor y estado silenciado.
    const filters = [];
    let bright = 1;
    if (f.dim.enabled) bright *= 1 - f.dim.amount * (1 - p.talk);
    if (f.glow.enabled) bright *= 1 + f.glow.brightness * p.talk * (1 + f.shout.glow * sh);
    if (s.muted && f.muted.style === 'gray' && !this.images().muted) { filters.push('grayscale(1)'); bright *= 0.7; }
    if (h.flash > 0.01) bright *= 1 + 0.7 * h.flash;
    if (Math.abs(bright - 1) > 0.002) filters.push(`brightness(${bright.toFixed(3)})`);
    if (f.glow.enabled && p.talk > 0.01) {
      const r = (f.glow.size / 100) * H * (0.6 + 0.4 * p.lvl) * p.talk * (1 + f.shout.glow * sh);
      filters.push(`drop-shadow(0 0 ${r.toFixed(1)}px ${hexToRgba(f.glow.color, Math.min(1, f.glow.strength * p.talk * (1 + 0.5 * f.shout.glow * sh)))})`);
    }
    this.fx.style.filter = filters.join(' ');
    this.el.style.opacity = s.muted && f.muted.style === 'hide' ? '0' : '1';
  }
}

// Notas musicales que salen flotando junto a la cabeza mientras canta.
AvatarView.prototype.note = function () {
  const n = document.createElement('span');
  n.className = 'pt-note';
  n.textContent = ['♪', '♫', '♬', '♩'][Math.floor(Math.random() * 4)];
  const side = Math.random() < 0.5 ? -1 : 1;
  n.style.left = `${50 + side * rand(18, 34)}%`;
  n.style.top = `${rand(12, 30)}%`;
  n.style.fontSize = `${(this.height * rand(0.1, 0.15)).toFixed(1)}px`;
  n.style.setProperty('--dx', `${(side * this.height * rand(0.05, 0.14)).toFixed(1)}px`);
  n.style.setProperty('--dy', `${(-this.height * rand(0.18, 0.3)).toFixed(1)}px`);
  n.style.setProperty('--r', `${(side * rand(10, 30)).toFixed(0)}deg`);
  this.el.appendChild(n);
  n.addEventListener('animationend', () => n.remove(), { once: true });
};

function setSrc(img, src) {
  if (img.dataset.src === src) return; // no reiniciar GIFs animados
  img.dataset.src = src;
  if (src) img.src = src; else img.removeAttribute('src');
}

// Aspecto del globo (colores, opacidad del fondo, borde, redondez, letra, ancho). También lo usa el panel.
export function bubbleStyle(el, o = {}) {
  const hex = /^#[0-9a-f]{6}$/i.test(o.bg || '') ? o.bg : '#ffffff';
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(',');
  const s = el.style;
  s.setProperty('--bb-bg', `rgba(${rgb},${o.opacity ?? 1})`);
  s.setProperty('--bb-fg', o.fg || '#1b1530');
  s.setProperty('--bb-bd', o.border || '#1b1530');
  s.setProperty('--bb-bw', String(o.borderWidth ?? 1));
  s.setProperty('--bb-r', String(o.radius ?? 1));
  s.setProperty('--bb-font', `'${String(o.font || 'Poppins').replace(/'/g, '')}'`);
  s.setProperty('--bb-max', `${o.maxWidth || 92}%`);
  for (const c of [...el.classList]) if (c.startsWith('bs-')) el.classList.remove(c);
  el.classList.add(`bs-${o.style || 'classic'}`);
  el.classList.toggle('no-shadow', o.shadow === false);
  el.classList.toggle('no-tail', o.tail === false);
}
