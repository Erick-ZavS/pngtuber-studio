// Mascota viva: pasea por la parte de abajo del overlay, explora, mira a los lados, vuela con alas,
// se duerme si el chat está callado y hace gestos (saludar, bailar, reír…). Todo se dibuja aparte de
// las imágenes del avatar: funciona con cualquier mascota.
//
//   const m = new Mascot(stage, opts); new AvatarView(m.holder) …; m.gesture('dance')
//
// opts (avatar.mascot): { roam, size, speed, fly, wings, wingColor, faces: 'front'|'right'|'left', sleep, react }
import { MASCOT_GESTURES } from '/shared/defaults.js';

const rand = (a, b) => a + Math.random() * (b - a);
const pick = list => list[Math.floor(Math.random() * list.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

const WING = color => `<svg viewBox="0 0 120 100" aria-hidden="true"><defs><linearGradient id="mcw" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="${color}"/></linearGradient></defs>
  <path d="M112 62 C96 22 58 4 14 8 C30 16 38 24 40 30 C22 30 10 36 4 46 C20 46 30 50 34 56 C20 60 12 68 10 78 C40 72 74 74 112 62 Z" fill="url(#mcw)" stroke="#2a2147" stroke-width="5" stroke-linejoin="round"/>
  <path d="M100 56 C84 44 66 38 46 36 M96 62 C80 56 62 54 44 56" fill="none" stroke="#2a2147" stroke-width="3.5" stroke-linecap="round" opacity=".35"/></svg>`;

const CSS = `
.mc { position: absolute; left: 0; top: 0; will-change: transform; pointer-events: none; transition: opacity .6s; }
.mc.gone { opacity: 0; }
.mc.fill { width: 100% !important; height: 100% !important; transform: none !important; }
.mc-shadow { position: absolute; left: 22%; right: 22%; bottom: -1.5%; height: 7%; border-radius: 50%; background: radial-gradient(closest-side, rgba(0,0,0,.35), transparent); transform-origin: 50% 50%; }
.mc.fill .mc-shadow { display: none; }
.mc-pose, .mc-gest, .mc-holder { position: absolute; inset: 0; transform-origin: 50% 100%; }
.mc-holder .pt-fx { transform: scaleX(var(--mc-face, 1)); transition: transform .28s cubic-bezier(.3,1.4,.5,1); }
.mc-wing { position: absolute; top: 30%; width: 42%; aspect-ratio: 120 / 100; opacity: 0; transition: opacity .3s, scale .35s cubic-bezier(.3,1.6,.5,1); scale: .2; z-index: 0; }
.mc-wing svg { width: 100%; height: 100%; display: block; overflow: visible; }
.mc-wing.l { right: 50%; margin-right: 6%; transform-origin: 100% 62%; }
.mc-wing.r { left: 50%; margin-left: 6%; transform-origin: 0 62%; }
.mc-wing.r svg { transform: scaleX(-1); }
.mc.winged .mc-wing { opacity: 1; scale: 1; }
.mc.winged .mc-wing.l { animation: mc-flap-l .22s ease-in-out infinite alternate; }
.mc.winged .mc-wing.r { animation: mc-flap-r .22s ease-in-out infinite alternate; }
.mc.glide .mc-wing.l, .mc.glide .mc-wing.r { animation-duration: .6s; }
@keyframes mc-flap-l { from { rotate: 28deg; } to { rotate: -22deg; } }
@keyframes mc-flap-r { from { rotate: -28deg; } to { rotate: 22deg; } }
.mc-holder { z-index: 1; }
.mc-fx { position: absolute; inset: 0; z-index: 2; overflow: visible; }
.mc-p { position: absolute; left: 0; top: 0; font: 800 var(--fs, 40px)/1 'Poppins', 'Segoe UI Emoji', system-ui, sans-serif; color: #fff; white-space: nowrap;
  text-shadow: 0 3px 0 rgba(0,0,0,.25), 0 0 12px rgba(0,0,0,.35); -webkit-text-stroke: 2px rgba(40,30,70,.55); will-change: transform, opacity; }
.mc.angry .mc-holder { filter: drop-shadow(0 0 10px rgba(255,60,60,.9)) saturate(1.3) hue-rotate(-12deg); }
.mc.shy .mc-holder::after { content: ''; position: absolute; left: 24%; right: 24%; top: 46%; height: 9%;
  background: radial-gradient(closest-side, rgba(255,110,150,.65), transparent) 0 0 / 30% 100% no-repeat, radial-gradient(closest-side, rgba(255,110,150,.65), transparent) 100% 0 / 30% 100% no-repeat; }
`;
const AWAY_MODES = ['fly', 'leave', 'gone', 'arrive'];
let cssAdded = false;

export class Mascot {
  constructor(stage, opts = {}) {
    if (!cssAdded) { const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); cssAdded = true; }
    this.root = document.createElement('div');
    this.root.className = 'mc';
    this.root.innerHTML = `<div class="mc-shadow"></div><div class="mc-pose"><div class="mc-gest">
      <div class="mc-wing l"></div><div class="mc-wing r"></div><div class="mc-holder"></div></div></div><div class="mc-fx"></div>`;
    stage.appendChild(this.root);
    this.pose = this.root.querySelector('.mc-pose');
    this.gest = this.root.querySelector('.mc-gest');
    this.holder = this.root.querySelector('.mc-holder');
    this.fx = this.root.querySelector('.mc-fx');
    this.shadow = this.root.querySelector('.mc-shadow');
    this.opts = {};
    // estado físico
    this.x = innerWidth * rand(0.3, 0.7); this.y = 0; this.facing = 1; this.lean = 0;
    this.phase = 0; this.sq = 0; this.sqv = 0; this.bob = 0; this.tilt = 0;
    this.mode = 'idle'; this.until = performance.now() + 1500; this.target = this.x;
    this.speaking = false; this.busy = false; this.lastActivity = performance.now(); this.sleeping = false;
    this.queue = [];
    this.last = performance.now();
    this.setOptions(opts);
    this.raf = requestAnimationFrame(t => this.tick(t));
  }

  setOptions(o = {}) {
    this.opts = { roam: true, size: 30, speed: 1, fly: true, wings: true, wingColor: '#c9bfff', faces: 'front', sleep: true, react: true, ...o };
    this.root.classList.toggle('fill', !this.opts.roam);
    const color = /^#[0-9a-f]{6}$/i.test(this.opts.wingColor) ? this.opts.wingColor : '#c9bfff';
    if (this.wingColor !== color) {
      this.wingColor = color;
      this.root.querySelectorAll('.mc-wing').forEach(w => { w.innerHTML = WING(color); });
    }
  }

  get S() { return this.opts.roam ? innerHeight * clamp(this.opts.size, 8, 80) / 100 : Math.min(innerWidth, innerHeight); }

  // ---------------- señales de fuera ----------------
  setSpeaking(on) {
    if (on === this.speaking) return;
    this.speaking = on;
    if (on) this.activity();
  }
  activity() {
    this.lastActivity = performance.now();
    if (this.sleeping) { this.sleeping = false; this.root.classList.remove('sleep'); this.setMode('idle', 900); this.gesture('surprise'); }
  }
  // Un mensaje del chat: a veces mira, da un saltito o hace el gesto de alguna palabra clave.
  onChat(text = '') {
    this.activity();
    if (!this.opts.react || this.busy || this.away) return;
    const t = String(text).toLowerCase();
    const hit = MASCOT_GESTURES.find(g => g.words?.some(w => t.includes(w)));
    if (hit && Math.random() < 0.7) { this.gesture(hit.id); return; }
    if (Math.random() < 0.3 && !this.speaking) {
      if (Math.random() < 0.5) this.setMode('look', 1300);
      else this.hop(0.5);
    }
  }
  // Categoría de juego: se va volando hacia arriba y deja de pasear. away = false: vuelve bajando con las alas.
  setAway(away) {
    away = !!away;
    if (away === !!this.away) return;
    this.away = away;
    this.queue = [];
    if (away) {
      this.sleeping = false; this.root.classList.remove('sleep');
      this.mode = 'leave'; this.until = 1e15; this.hopV = 0;
    } else {
      this.root.classList.remove('gone');
      this.y = Math.max(this.y, innerHeight * (this.opts.roam ? 0.7 : 1.2));
      this.mode = 'arrive'; this.until = 1e15;
      if (this.opts.roam) this.x = innerWidth * rand(0.25, 0.75);
      this.activity();
    }
  }
  onHit() {
    this.activity();
    if (this.mode === 'walk' || this.mode === 'fly') this.setMode('idle', 1600);
  }

  // ---------------- comportamiento ----------------
  setMode(mode, ms) {
    this.mode = mode;
    this.until = performance.now() + ms;
    if (mode === 'look') { this.lookDir = Math.random() < 0.5 ? -1 : 1; this.lookSwaps = 0; }
  }
  decide(now) {
    const S = this.S, W = innerWidth;
    if (this.opts.sleep && now - this.lastActivity > 120_000 && !this.sleeping) {
      this.sleeping = true; this.root.classList.add('sleep'); this.setMode('sleep', 1e9); return;
    }
    if (!this.opts.roam) { this.setMode(Math.random() < 0.35 ? 'look' : 'idle', rand(2500, 6000)); return; }
    const r = Math.random();
    if (r < 0.5) {
      // caminar a otro sitio (a veces lejos, a veces cerca: «explorar»)
      const far = Math.random() < 0.45;
      const span = far ? W * 0.6 : S * rand(0.8, 2);
      this.target = clamp(this.x + span * (Math.random() < 0.5 ? -1 : 1), S * 0.55, W - S * 0.55);
      this.setMode('walk', 20000);
    } else if (r < 0.62 && this.opts.fly) {
      this.target = clamp(rand(S, W - S), S * 0.55, W - S * 0.55);
      this.flyFrom = this.x; this.flyT = 0; this.flyH = innerHeight * rand(0.15, 0.32);
      this.flyDur = clamp(Math.abs(this.target - this.x) / (S * 1.6), 1.8, 4.5);
      this.setMode('fly', 1e9);
    } else if (r < 0.8) this.setMode('look', rand(1600, 2800));
    else if (r < 0.9) { this.hop(0.7); this.setMode('idle', rand(900, 1600)); }
    else this.setMode('idle', rand(2000, 5000));
  }
  hop(k = 1) { if (this.y <= 0.5 && !this.hopV) { this.hopV = this.S * 2.6 * k; this.squash(-0.18); } }
  squash(a) { this.sqv += a * 18; }

  tick(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.raf = requestAnimationFrame(t => this.tick(t));
    const S = this.S, W = innerWidth;
    const face = this.opts.faces === 'front' ? 1 : this.opts.faces === 'left' ? -1 : 1;
    let walking = false, winged = false, glide = false, tiltT = 0, leanT = 0;

    if (this.speaking && !AWAY_MODES.includes(this.mode)) { if (this.mode === 'walk') this.setMode('idle', 800); }
    else if (!this.busy && now > this.until && !AWAY_MODES.includes(this.mode)) this.decide(now);

    if (this.mode === 'walk' && !this.busy && !this.speaking) {
      const dir = Math.sign(this.target - this.x);
      const v = S * 0.85 * clamp(this.opts.speed, 0.2, 3);
      const step = Math.min(Math.abs(this.target - this.x), v * dt);
      this.x += dir * step;
      this.facing = dir || this.facing;
      this.phase += (step / (S * 0.32)) * Math.PI;
      walking = step > 0;
      if (Math.abs(this.target - this.x) < 1) this.setMode(Math.random() < 0.5 ? 'look' : 'idle', rand(1200, 3000));
    } else if (this.mode === 'fly') {
      winged = true;
      this.flyT += dt / this.flyDur;
      const t = Math.min(1, this.flyT), e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const nx = this.flyFrom + (this.target - this.flyFrom) * e;
      this.facing = Math.sign(this.target - this.flyFrom) || this.facing;
      this.x = nx;
      this.y = Math.sin(Math.PI * t) * this.flyH + Math.sin(now / 160) * S * 0.03 * Math.sin(Math.PI * t);
      glide = t > 0.35 && t < 0.65;
      tiltT = 8 * this.facing * (t < 0.5 ? 1 : -0.6);
      if (t >= 1) { this.y = 0; this.squash(0.22); this.setMode('idle', rand(1200, 2500)); }
    } else if (this.mode === 'leave') {
      // se va volando: cada vez más rápido, hacia arriba y fuera de la pantalla
      winged = true;
      this.y += S * 1.4 * dt * (1 + this.y / S);
      tiltT = -8 * this.facing;
      if (this.y > innerHeight * 1.15) { this.mode = 'gone'; this.root.classList.add('gone'); }
    } else if (this.mode === 'gone') {
      this.y = innerHeight * 1.2;
    } else if (this.mode === 'arrive') {
      // baja planeando hasta el suelo
      winged = true;
      glide = this.y > S;
      this.y = Math.max(0, this.y - S * 1.3 * dt * (0.35 + Math.min(2, this.y / S) * 0.6));
      tiltT = 5 * this.facing;
      if (this.y <= 0) { this.y = 0; this.squash(0.24); this.setMode('idle', 1200); setTimeout(() => this.gesture('wave'), 500); }
    } else if (this.mode === 'look') {
      // mira a un lado y luego al otro
      const left = this.until - now;
      if (left < 900 && this.lookSwaps === 0) { this.lookDir *= -1; this.lookSwaps = 1; }
      this.facing = this.lookDir;
      leanT = 7 * this.lookDir;
    } else if (this.mode === 'sleep') {
      leanT = 4 * Math.sin(now / 1400);
      if (!this.nextZ || now > this.nextZ) { this.nextZ = now + 1600; this.particle('z', { x: 0.62, y: 0.25, dx: 0.25, dy: -0.5, size: 0.16 + Math.random() * 0.05, dur: 2600 }); }
    }
    this.flyingGesture && (winged = true);

    // salto (gravedad)
    if (this.hopV || this.y > 0) {
      if (!AWAY_MODES.includes(this.mode)) {
        this.hopV = (this.hopV || 0) - S * 11 * dt;
        this.y = Math.max(0, this.y + this.hopV * dt);
        if (this.y === 0 && this.hopV < 0) { this.hopV = 0; this.squash(0.16); }
      }
    }
    // muelle de aplastado
    this.sqv += (-220 * this.sq - 14 * this.sqv) * dt;
    this.sq = clamp(this.sq + this.sqv * dt, -0.3, 0.3);

    // paso: balanceo y botecito
    const bobT = walking ? Math.abs(Math.sin(this.phase)) * S * 0.06 : 0;
    this.bob = ease(this.bob, bobT, walking ? 30 : 10, dt);
    tiltT += walking ? Math.sin(this.phase) * 7 : 0;
    if (this.opts.faces === 'front' && (walking || this.mode === 'fly')) leanT += 6 * this.facing;
    this.tilt = ease(this.tilt, tiltT, 12, dt);
    this.lean = ease(this.lean, leanT, 6, dt);

    // aplicar
    this.x = clamp(this.x, S * 0.5, Math.max(S * 0.5, W - S * 0.5));
    if (this.opts.roam) {
      this.root.style.width = this.root.style.height = `${S}px`;
      this.root.style.transform = `translate(${(this.x - S / 2).toFixed(1)}px, ${(innerHeight - S - S * 0.04).toFixed(1)}px)`;
      this.pose.style.translate = `0 ${(-this.y - this.bob).toFixed(1)}px`;
      const k = 1 / (1 + this.y / (S * 1.2));
      this.shadow.style.transform = `translateY(${0}px) scale(${k.toFixed(3)})`;
      this.shadow.style.opacity = String(0.4 + 0.6 * k);
    } else this.pose.style.translate = `0 ${(-this.y * 0.5 - this.bob).toFixed(1)}px`;
    this.pose.style.rotate = `${(this.tilt + this.lean).toFixed(2)}deg`;
    this.pose.style.scale = `${(1 - this.sq * 0.6).toFixed(3)} ${(1 + this.sq).toFixed(3)}`;
    const faceNow = this.opts.faces === 'front' ? 1 : this.facing * face;
    this.root.style.setProperty('--mc-face', String(faceNow));
    this.root.classList.toggle('winged', winged && this.opts.wings);
    this.root.classList.toggle('glide', glide);
  }

  // ---------------- partículas (emojis y textos) ----------------
  // x, y: posición relativa a la mascota (0..1) · dx, dy: hacia dónde va (en tamaños de mascota) · size: relativo
  particle(text, { x = 0.5, y = 0.2, dx = 0, dy = -0.6, size = 0.18, dur = 1400, rot = 0, delay = 0, pop = true } = {}) {
    const S = this.S, el = document.createElement('div');
    el.className = 'mc-p';
    el.textContent = text;
    el.style.setProperty('--fs', `${Math.round(S * size)}px`);
    this.fx.appendChild(el);
    const x0 = x * S, y0 = y * S;
    const a = el.animate([
      { transform: `translate(${x0}px, ${y0}px) translate(-50%, -50%) scale(${pop ? 0.2 : 1}) rotate(0deg)`, opacity: 0 },
      { transform: `translate(${x0 + dx * S * 0.25}px, ${y0 + dy * S * 0.25}px) translate(-50%, -50%) scale(1.1) rotate(${rot * 0.3}deg)`, opacity: 1, offset: 0.2 },
      { transform: `translate(${x0 + dx * S}px, ${y0 + dy * S}px) translate(-50%, -50%) scale(.9) rotate(${rot}deg)`, opacity: 0 }
    ], { duration: dur, delay, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'both' });
    const done = () => el.remove();
    a.finished.then(done, done);
    setTimeout(done, dur + delay + 500);
  }

  // ---------------- gestos ----------------
  gesture(id) {
    if (!GESTURES[id] || this.away || this.mode === "leave" || this.mode === "arrive") return;
    if (this.busy) { if (this.queue.length < 3) this.queue.push(id); return; }
    this.lastActivity = performance.now();
    if (this.sleeping && id !== 'sleep') { this.sleeping = false; this.root.classList.remove('sleep'); this.setMode('idle', 900); }
    this.busy = true;
    if (this.mode === 'walk') this.setMode('idle', 600);
    const done = () => {
      this.busy = false;
      this.root.classList.remove('angry', 'shy');
      this.flyingGesture = false;
      const next = this.queue.shift();
      if (next) setTimeout(() => this.gesture(next), 250);
    };
    let ms = 1500;
    try { ms = GESTURES[id].call(this) || 1500; } catch { /* gesto roto: no bloquear */ }
    setTimeout(done, ms);
  }
  anim(frames, duration, easing = 'ease-in-out') {
    return this.gest.animate(frames, { duration, easing });
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.root.remove();
  }
}

// Cada gesto devuelve cuánto dura (ms). «this» es la mascota.
const GESTURES = {
  wave() {
    this.anim([0, -12, 10, -12, 10, -8, 0].map(r => ({ rotate: `${r}deg` })), 1600);
    this.particle('👋', { x: 0.88, y: 0.35, dx: 0.1, dy: -0.25, size: 0.26, dur: 1600, rot: -20 });
    return 1600;
  },
  jump() {
    this.squash(-0.25);
    setTimeout(() => { this.hopV = this.S * 4.2; }, 120);
    for (let i = 0; i < 6; i++) this.particle(pick(['✨', '⭐', '✦']), { x: 0.5, y: 0.5, dx: rand(-0.9, 0.9), dy: rand(-0.9, -0.3), size: rand(0.12, 0.2), dur: 1100, delay: 250 + i * 40 });
    return 1300;
  },
  love() {
    this.anim([{ scale: '1' }, { scale: '1.08' }, { scale: '1' }, { scale: '1.08' }, { scale: '1' }], 1600);
    for (let i = 0; i < 7; i++) this.particle(pick(['❤️', '💖', '💕']), { x: rand(0.3, 0.7), y: 0.3, dx: rand(-0.4, 0.4), dy: rand(-0.9, -0.5), size: rand(0.13, 0.22), dur: 1700, delay: i * 160 });
    return 1800;
  },
  laugh() {
    const f = [];
    for (let i = 0; i <= 10; i++) f.push({ translate: `0 ${i % 2 ? -this.S * 0.035 : 0}px`, rotate: `${i % 2 ? 3 : -3}deg` });
    this.anim(f, 1400, 'linear');
    ['JA', 'JA', 'JA'].forEach((t, i) => this.particle(t, { x: 0.25 + i * 0.25, y: 0.12, dx: (i - 1) * 0.3, dy: -0.5, size: 0.17, dur: 1200, delay: i * 220, rot: (i - 1) * 15 }));
    return 1500;
  },
  surprise() {
    this.squash(-0.28);
    this.anim([{ translate: '0 0' }, { translate: `0 ${-this.S * 0.12}px`, offset: 0.25 }, { translate: '0 0' }], 700, 'cubic-bezier(.2,.8,.3,1)');
    this.particle('!', { x: 0.5, y: -0.02, dx: 0, dy: -0.25, size: 0.34, dur: 1200 });
    return 1200;
  },
  confused() {
    this.anim([{ rotate: '0deg' }, { rotate: '-14deg', offset: 0.25 }, { rotate: '-14deg', offset: 0.75 }, { rotate: '0deg' }], 2000);
    this.particle('?', { x: 0.72, y: 0.02, dx: 0.12, dy: -0.25, size: 0.3, dur: 1800, rot: 15 });
    this.particle('?', { x: 0.4, y: 0.05, dx: -0.1, dy: -0.3, size: 0.2, dur: 1600, rot: -15, delay: 350 });
    return 2000;
  },
  angry() {
    this.root.classList.add('angry');
    const f = [];
    for (let i = 0; i <= 14; i++) f.push({ translate: `${i % 2 ? 5 : -5}px 0` });
    this.anim(f, 1400, 'linear');
    for (let i = 0; i < 3; i++) this.particle(pick(['💢', '💨']), { x: rand(0.2, 0.8), y: 0.08, dx: rand(-0.3, 0.3), dy: -0.35, size: 0.2, dur: 1000, delay: i * 300 });
    return 1600;
  },
  dance() {
    const f = [];
    for (let i = 0; i <= 8; i++) f.push({ rotate: `${i % 2 ? 12 : -12}deg`, translate: `${i % 2 ? 14 : -14}px ${i % 2 ? -this.S * 0.06 : 0}px` });
    f[0] = f[8] = { rotate: '0deg', translate: '0 0' };
    this.anim(f, 2800);
    for (let i = 0; i < 6; i++) this.particle(pick(['🎵', '🎶']), { x: rand(0.1, 0.9), y: 0.2, dx: rand(-0.4, 0.4), dy: -0.6, size: 0.16, dur: 1400, delay: i * 400 });
    return 2900;
  },
  spin() {
    this.anim([{ scale: '1 1' }, { scale: '-1 1', offset: 0.25 }, { scale: '1 1', offset: 0.5 }, { scale: '-1 1', offset: 0.75 }, { scale: '1 1' }], 1100, 'linear');
    this.particle('💫', { x: 0.5, y: 0.1, dy: -0.3, size: 0.2, dur: 1200 });
    return 1200;
  },
  flip() {
    this.squash(-0.22);
    setTimeout(() => { this.hopV = this.S * 4.6; }, 100);
    this.anim([{ rotate: '0deg', transformOrigin: '50% 50%' }, { rotate: '0deg', offset: 0.12, transformOrigin: '50% 50%' }, { rotate: `${-360 * this.facing}deg`, transformOrigin: '50% 50%' }], 1000, 'cubic-bezier(.4,0,.3,1)');
    this.particle('✨', { x: 0.5, y: 0.9, dx: 0, dy: 0.1, size: 0.2, dur: 900, delay: 900 });
    return 1300;
  },
  shy() {
    this.root.classList.add('shy');
    this.anim([{ scale: '1 1' }, { scale: '.94 .9', offset: 0.2 }, { scale: '.94 .9', offset: 0.85 }, { scale: '1 1' }], 2000);
    this.particle('😳', { x: 0.82, y: 0.2, dx: 0.1, dy: -0.2, size: 0.2, dur: 1800 });
    return 2000;
  },
  fly() {
    if (this.opts.roam) {
      const S = this.S, W = innerWidth;
      this.target = clamp(this.x + (Math.random() < 0.5 ? -1 : 1) * W * rand(0.2, 0.4), S * 0.55, W - S * 0.55);
      this.flyFrom = this.x; this.flyT = 0; this.flyH = innerHeight * rand(0.22, 0.35);
      this.flyDur = 3; this.mode = 'fly'; this.until = 1e15;
      return 400; // el vuelo sigue por su cuenta
    }
    this.flyingGesture = true;
    this.anim([{ translate: '0 0' }, { translate: `0 ${-this.S * 0.12}px`, offset: 0.3 }, { translate: `0 ${-this.S * 0.08}px`, offset: 0.7 }, { translate: '0 0' }], 2600);
    return 2600;
  },
  sleep() {
    this.sleeping = true;
    this.root.classList.add('sleep');
    this.setMode('sleep', 1e9);
    return 300;
  }
};
