// Lanzamientos al avatar: el objeto entra volando desde un borde, golpea al avatar
// (que reacciona) y se aplasta, se queda pegado o rebota. Lo usan el overlay de OBS
// y la vista previa del panel.
import { playSound } from './alert-sfx.js';

export const throwImageUrl = v => (String(v || '').startsWith('/') ? v : `/throws/${v || 'pastel'}.svg`);
export const handImageUrl = action => `/throws/${action === 'punch' ? 'puno' : 'mano'}.svg`;
export const splatUrl = v => (!v ? '' : String(v).startsWith('/') ? v : `/throws/splat-${v}.svg`);
const SPLAT_COLORS = { crema: '#fffdf8', tomate: '#e2231a', huevo: '#ffb21f', estrellas: '#ffd21f', corazones: '#ff3d86' };
const ITEM_COLORS = { pastel: '#fffdf8', tomate: '#e2231a', huevo: '#fff6dc', corazon: '#ff3d86', estrella: '#ffd21f', pelota: '#2f7cff', zapato: '#7c5cff', flor: '#ff7eb6' };

const MAX_FLYING = 60;   // objetos en el aire a la vez
const MAX_STUCK = 24;    // manchas u objetos pegados por avatar

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const CSS = `
.th-layer { inset: 0; pointer-events: none; overflow: hidden; z-index: 50; }
.th-obj, .th-ghost { position: absolute; left: 0; top: 0; will-change: transform; user-select: none; pointer-events: none; }
.th-obj { filter: drop-shadow(0 6px 6px rgba(0,0,0,.35)); }
.th-ghost { opacity: .35; animation: th-ghost .2s linear forwards; }
@keyframes th-ghost { to { opacity: 0; } }
.th-drop { position: absolute; border-radius: 50%; pointer-events: none; animation: th-drop .55s cubic-bezier(.2,.7,.4,1) forwards; }
@keyframes th-drop { to { transform: translate(var(--dx), var(--dy)) scale(.3); opacity: 0; } }
.th-stuck { position: absolute; transform: translate(-50%, -50%) rotate(var(--rot, 0deg)); pointer-events: none; user-select: none;
  animation: th-in .28s cubic-bezier(.2,1.6,.5,1) both; }
@keyframes th-in { 0% { transform: translate(-50%, -50%) rotate(var(--rot, 0deg)) scale(.25, .15); } 60% { transform: translate(-50%, -50%) rotate(var(--rot, 0deg)) scale(1.15, .85); } }
.th-stuck.out { animation: th-out .7s ease-in forwards; }
@keyframes th-out { from { transform: translate(-50%, -50%) rotate(var(--rot, 0deg)); opacity: 1; } to { transform: translate(-50%, -10%) rotate(var(--rot, 0deg)) scaleY(1.25); opacity: 0; } }
.th-tag { position: absolute; padding: .3em .8em; border-radius: 99px; background: rgba(12,10,24,.78); color: #fff; white-space: nowrap;
  font: 800 var(--fs, 22px)/1.3 Poppins, system-ui, sans-serif; box-shadow: 0 4px 14px rgba(0,0,0,.35); border: 2px solid rgba(255,255,255,.25);
  animation: th-tag 2.2s ease forwards; }
.th-tag b { color: #ffd21f; }
@keyframes th-tag { 0% { opacity: 0; transform: translateY(12px) scale(.6); } 12% { opacity: 1; transform: none; } 80% { opacity: 1; } 100% { opacity: 0; transform: translateY(-10px); } }
.th-hand { position: absolute; left: 0; top: 0; transform-origin: 50% 50%; will-change: transform; pointer-events: none; user-select: none; filter: drop-shadow(0 8px 8px rgba(0,0,0,.35)); }
.th-pow { position: absolute; transform: translate(-50%, -50%); pointer-events: none; white-space: nowrap; color: #ffd21f; -webkit-text-stroke: .09em #1b1530; paint-order: stroke fill;
  font: 900 var(--fs, 48px)/1 Poppins, system-ui, sans-serif; text-shadow: 0 .08em 0 #1b1530; animation: th-pow .8s cubic-bezier(.2,1.6,.4,1) forwards; }
@keyframes th-pow { 0% { transform: translate(-50%, -50%) scale(.2) rotate(var(--r, -8deg)); opacity: 0; } 25% { transform: translate(-50%, -50%) scale(1.15) rotate(var(--r, -8deg)); opacity: 1; } 75% { opacity: 1; } 100% { transform: translate(-50%, -70%) scale(1) rotate(var(--r, -8deg)); opacity: 0; } }
.th-heart { position: absolute; pointer-events: none; animation: th-heart 1.2s ease-out forwards; }
@keyframes th-heart { 0% { transform: translate(-50%, -50%) scale(.3); opacity: 0; } 20% { opacity: 1; transform: translate(-50%, -80%) scale(1); } 100% { transform: translate(calc(-50% + var(--dx)), -260%) scale(.7); opacity: 0; } }
`;
function injectCss() {
  if (document.getElementById('th-css')) return;
  const st = document.createElement('style');
  st.id = 'th-css';
  st.textContent = CSS;
  document.head.appendChild(st);
}

// Geometría del avatar en reposo (sin rebotes ni golpes), en coordenadas de pantalla.
// Se usa la posición de reposo para que las manchas queden bien aunque el avatar se esté moviendo.
function restGeom(view) {
  const elR = view.el.getBoundingClientRect();
  const k = view.el.offsetWidth ? elR.width / view.el.offsetWidth : 1; // escala de la escena
  const fx = view.fx;
  // caja de la capa de efectos sin transformar (dentro del avatar)
  const box = { left: elR.left + fx.offsetLeft * k, top: elR.top + fx.offsetTop * k, width: fx.offsetWidth * k, height: fx.offsetHeight * k };
  // el avatar se escala desde abajo al centro y se desplaza según su «Ajuste» (tamaño y altura)
  const s = view.layout?.scale || 1, offY = ((view.layout?.offsetY || 0) / 100) * elR.height;
  const cx = elR.left + elR.width / 2, by = elR.bottom;
  return {
    box, s,
    toScreen: (x, y) => ({ x: cx + (x - cx) * s, y: by + (y - by) * s + offY }),
    toLocal: (x, y) => ({ x: cx + (x - cx) / s, y: by + (y - offY - by) / s })
  };
}

// Rectángulo (en pantalla) de la imagen visible del avatar: object-fit contain, pegada abajo.
function avatarRect(view) {
  const g = restGeom(view), box = g.box;
  let r = { left: box.left, top: box.top, width: box.width, height: box.height };
  const img = Object.values(view.layers).find(i => i.style.opacity === '1' && i.naturalWidth) || Object.values(view.layers).find(i => i.naturalWidth);
  if (img && box.width && box.height && !view.el.classList.contains('pt-round')) {
    const k = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight);
    const w = img.naturalWidth * k, h = img.naturalHeight * k;
    r = { left: box.left + (box.width - w) / 2, top: box.top + box.height - h, width: w, height: h };
  }
  const a = g.toScreen(r.left, r.top), b = g.toScreen(r.left + r.width, r.top + r.height);
  return { left: a.x, top: a.y, width: b.x - a.x, height: b.y - a.y };
}

export class ThrowFx {
  // targets(avatarId) -> lista de AvatarView que muestran ese avatar.
  // container: dónde dibujar (por defecto toda la ventana). sound(): ¿reproducir sonidos aquí?
  constructor({ targets, container = null, sound = () => true }) {
    injectCss();
    this.targets = targets;
    this.sound = sound;
    this.layer = document.createElement('div');
    this.layer.className = 'th-layer';
    this.layer.style.position = container ? 'absolute' : 'fixed';
    (container || document.body).appendChild(this.layer);
    this.flying = 0;
    this.timers = new Set();
  }

  destroy() {
    for (const t of this.timers) clearTimeout(t);
    this.layer.remove();
  }

  later(fn, ms) {
    const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms);
    this.timers.add(t);
  }

  // th: { avatarId, user, item, volume }
  play(th) {
    const item = th.item;
    if (!item || !this.targets(th.avatarId).length) return;
    if (item.kind === 'hand') { this.handAction(th); return; }
    const n = Math.max(1, item.count | 0);
    for (let i = 0; i < n; i++) this.later(() => this.launch(th, i, n), i * item.gapMs);
  }

  playSfx(sound, th) {
    if (sound && sound !== 'none' && this.sound(th)) playSound(sound, (th.item.volume ?? 0.8) * (th.volume ?? 1));
  }

  launch(th, index, total) {
    const item = th.item;
    const views = this.targets(th.avatarId);
    if (!views.length || this.flying >= MAX_FLYING) return;
    const L = this.layer.getBoundingClientRect();
    const W = L.width, H = L.height;
    if (!W || !H) return;
    for (const view of views) {
      const r = avatarRect(view);
      if (!r.width) continue;
      // Punto de impacto: la parte alta del avatar (la cara), con algo de variación.
      const hx = r.left - L.left + r.width * (0.5 + rand(-0.22, 0.22));
      const hy = r.top - L.top + r.height * rand(0.22, 0.55);
      const size = Math.max(18, r.height * item.size / 100);

      let from = item.from;
      if (from === 'sides') from = Math.random() < 0.5 ? 'left' : 'right';
      else if (from === 'any') from = ['left', 'right', 'bottom', 'top'][Math.floor(Math.random() * 4)];
      let x0, y0;
      if (from === 'left' || from === 'right') {
        x0 = from === 'left' ? -size : W + size;
        y0 = clamp(hy + H * rand(-0.15, 0.35), H * 0.1, H * 0.95);
      } else {
        x0 = clamp(hx + W * rand(-0.35, 0.35), 0, W);
        y0 = from === 'bottom' ? H + size : -size;
      }
      const dist = Math.hypot(hx - x0, hy - y0);
      const arc = from === 'top' ? 0 : Math.min(H * 0.32, dist * 0.38) * (from === 'bottom' ? 0.6 : 1);
      const c = { x: (x0 + hx) / 2, y: Math.min(y0, hy) - arc };
      const dur = clamp(0.38 + dist / 2400, 0.45, 0.95) * 1000;
      const dir = Math.sign(hx - x0) || (Math.random() < 0.5 ? -1 : 1);

      const img = document.createElement('img');
      img.className = 'th-obj';
      img.src = throwImageUrl(item.image);
      img.style.width = `${size}px`;
      img.draggable = false;
      this.layer.appendChild(img);
      this.flying++;
      this.playSfx(item.launchSound, th);
      if (index === 0 && item.showName && th.user) this.tag(th, from, x0, y0, total);

      const spin0 = rand(-30, 30), spins = item.spin ? dir * rand(1.2, 2.2) * 360 : dir * 15;
      const t0 = performance.now();
      let frame = 0, rot = spin0, px = x0, py = y0;
      const step = now => {
        const t = Math.min(1, (now - t0) / dur);
        const u = 1 - t;
        px = u * u * x0 + 2 * u * t * c.x + t * t * hx;
        py = u * u * y0 + 2 * u * t * c.y + t * t * hy;
        rot = spin0 + spins * t;
        const sc = 0.7 + 0.3 * t;
        img.style.transform = `translate(${(px - size / 2).toFixed(1)}px,${(py - size / 2).toFixed(1)}px) rotate(${rot.toFixed(1)}deg) scale(${sc.toFixed(3)})`;
        if (++frame % 2 === 0 && t < 0.92) this.ghost(img, size);
        if (t < 1) { requestAnimationFrame(step); return; }
        this.flying--;
        this.impact(th, view, img, { x: hx, y: hy, size, rot, dir, L });
      };
      requestAnimationFrame(step);
    }
  }

  // ---------------- mano: acariciar, golpear, cachetada ----------------
  handAction(th) {
    const item = th.item;
    const L = this.layer.getBoundingClientRect();
    if (!L.width || !L.height) return;
    for (const view of this.targets(th.avatarId)) {
      const r = avatarRect(view);
      if (!r.width) continue;
      const box = { x: r.left - L.left, y: r.top - L.top, w: r.width, h: r.height, L };
      if (item.hand === 'pet') this.pet(th, view, box);
      else {
        const n = Math.max(1, item.count | 0), gap = Math.max(item.hand === 'slap' ? 750 : 620, item.gapMs);
        let side = item.from === 'left' ? 1 : item.from === 'right' ? -1 : Math.random() < 0.5 ? 1 : -1;
        for (let i = 0; i < n; i++) {
          const s = side;
          this.later(() => this.strike(th, view, box, s, i === 0 ? n : 0), i * gap);
          if (item.from !== 'left' && item.from !== 'right') side = -side; // ráfaga: alterna de lado
        }
      }
    }
  }

  handImg(th, w) {
    const img = document.createElement('img');
    img.className = 'th-hand';
    img.src = String(th.item.image || '').startsWith('/uploads/') ? th.item.image : handImageUrl(th.item.hand);
    img.draggable = false;
    img.style.width = `${w}px`;
    this.layer.appendChild(img);
    return img;
  }

  // La mano baja sobre la cabeza, la acaricia (un roce por «cantidad») y se va.
  pet(th, view, b) {
    const item = th.item;
    const w = Math.max(40, b.h * item.size / 100), hh = w * 150 / 220;
    const img = this.handImg(th, w);
    const s = Math.random() < 0.5 ? 1 : -1;               // hacia qué lado apuntan los dedos
    // La palma apoyada en la cabeza; si el avatar llena la fuente (sin sitio encima), la mano baja hasta verse.
    const cx = b.x + b.w / 2, top = Math.max(-hh * 0.12, b.y + b.h * 0.1 - hh * 0.62);
    const n = Math.max(1, item.count | 0), stroke = Math.max(260, item.gapMs);
    const enter = 380, exit = 320, total = enter + n * stroke + exit;
    const tf = (dx, dy, rot) => `translate(${(cx - w / 2 + dx).toFixed(1)}px, ${(top + dy).toFixed(1)}px) rotate(${rot * s}deg) scaleX(${s})`;
    const frames = [{ transform: tf(0, -b.y - hh * 2 - top, -10), offset: 0 }, { transform: tf(0, -hh * 0.06, -4), offset: enter / total, easing: 'ease-in-out' }];
    const amp = b.w * 0.16;
    for (let i = 0; i < n; i++) {
      const t0 = enter + i * stroke, dirX = i % 2 ? -1 : 1;
      frames.push({ transform: tf(dirX * amp * 0.5, hh * 0.1, dirX * 4), offset: (t0 + stroke * 0.5) / total, easing: 'ease-in-out' });
      frames.push({ transform: tf(dirX * amp, -hh * 0.04, dirX * 2), offset: (t0 + stroke) / total, easing: 'ease-in-out' });
      this.later(() => {
        this.playSfx(item.hitSound, th);
        if (item.reaction !== 'none') view.hit({ dir: dirX * s, strength: item.strength, kind: item.reaction });
        this.hearts(cx + dirX * amp * 0.5, b.y + b.h * 0.08, b.h);
      }, t0 + stroke * 0.5);
    }
    frames.push({ transform: tf(0, -b.y - hh * 2 - top, 8), offset: 1, easing: 'ease-in' });
    this.playSfx(item.launchSound, th);
    if (item.expression) view.flashExpression(item.expression, Math.max(item.expressionMs, total));
    if (item.showName && th.user) this.tag(th, 'top', cx, Math.max(0, b.y - hh), 1);
    this.animateHand(img, frames, total);
  }

  // Golpe (puño) o cachetada (mano abierta) desde un lado. side: 1 = desde la izquierda, -1 = desde la derecha.
  strike(th, view, b, side, tagCount) {
    const item = th.item, slap = item.hand === 'slap';
    const w = Math.max(40, b.h * item.size / 100), hh = w * 150 / (slap ? 220 : 200);
    const img = this.handImg(th, w);
    const W = b.L.width;
    // Punto de impacto: la mejilla del lado por el que llega.
    const hx = b.x + b.w * (0.5 - side * (0.12 + Math.random() * 0.06)), hy = b.y + b.h * (slap ? 0.36 : 0.34);
    // front = dónde está la punta de la mano (los nudillos o los dedos); d > 0 = aún no llega.
    const tf = (d, dy, rot) => {
      const front = hx - side * d;
      const left = side > 0 ? front - w * 0.96 : front - w * 0.04;
      return `translate(${left.toFixed(1)}px, ${(hy - hh / 2 + dy).toFixed(1)}px) rotate(${rot * side}deg) scaleX(${side})`;
    };
    const off = side > 0 ? hx + w + 40 : W - hx + w + 40; // distancia hasta fuera de la pantalla
    let frames, total, at;
    if (slap) {
      total = 820; at = 0.56;
      frames = [
        { transform: tf(off, -hh * 0.9, -35), offset: 0 },
        { transform: tf(w * 0.9, -hh * 0.75, -55), offset: 0.4, easing: 'cubic-bezier(.5,0,1,.6)' },
        { transform: tf(0, 0, 0), offset: at, easing: 'linear' },
        { transform: tf(-w * 0.45, hh * 0.18, 22), offset: 0.68, easing: 'ease-out' },
        { transform: tf(-w * 0.35, hh * 0.12, 18), offset: 0.78, easing: 'ease-in' },
        { transform: tf(off, hh * 0.5, 10), offset: 1 }
      ];
    } else {
      total = 900; at = 0.6;
      frames = [
        { transform: tf(off, 0, 0), offset: 0 },
        { transform: tf(w * 0.7, -hh * 0.05, -6), offset: 0.36, easing: 'ease-out' },
        { transform: tf(w * 0.95, -hh * 0.08, -10), offset: 0.5, easing: 'cubic-bezier(.6,0,1,.5)' },
        { transform: tf(-w * 0.06, 0, 4), offset: at, easing: 'ease-out' },
        { transform: tf(0, 0, 2), offset: 0.7, easing: 'ease-in' },
        { transform: tf(off, hh * 0.1, 0), offset: 1 }
      ];
    }
    this.playSfx(item.launchSound, th);
    if (tagCount && item.showName && th.user) this.tag(th, side > 0 ? 'left' : 'right', side > 0 ? 0 : W, hy, tagCount);
    this.animateHand(img, frames, total);
    this.later(() => {
      this.playSfx(item.hitSound, th);
      if (item.reaction !== 'none') view.hit({ dir: side, strength: item.strength, kind: item.reaction });
      if (item.expression) view.flashExpression(item.expression, item.expressionMs);
      this.burst(hx, hy, b.h * 0.3, slap ? '#ff8fa0' : '#ffd21f', slap ? 6 : 9);
      this.pow(slap ? '¡PAF!' : '¡POW!', hx + side * b.w * 0.05, hy - b.h * 0.18, b.h, side);
      if (item.impact === 'splat' && item.splat) this.stick(view, splatUrl(item.splat), { x: hx + side * b.w * 0.02, y: hy, size: b.h * 0.24, L: b.L }, 1, side * -12, item.stickSec);
    }, total * at);
  }

  animateHand(img, frames, total) {
    const a = img.animate(frames, { duration: total, fill: 'forwards' });
    const done = () => img.remove();
    a.finished.then(done, done);
    this.later(done, total + 300); // por si la página no pinta (OBS minimizado)
  }

  // Onomatopeya de cómic.
  pow(text, x, y, h, side) {
    const t = document.createElement('div');
    t.className = 'th-pow';
    t.textContent = text;
    t.style.left = `${x}px`;
    t.style.top = `${Math.max(h * 0.08, y)}px`;
    t.style.setProperty('--fs', `${clamp(Math.round(h * 0.12), 18, 90)}px`);
    t.style.setProperty('--r', `${side * -10}deg`);
    this.layer.appendChild(t);
    t.addEventListener('animationend', () => t.remove(), { once: true });
    this.later(() => t.remove(), 1500);
  }

  // Corazoncitos que suben al acariciar.
  hearts(x, y, h) {
    for (let i = 0; i < 2; i++) {
      const el = document.createElement('img');
      el.className = 'th-heart';
      el.src = '/throws/corazon.svg';
      el.style.width = `${clamp(h * 0.07, 12, 48)}px`;
      el.style.left = `${x + rand(-h * 0.08, h * 0.08)}px`;
      el.style.top = `${y}px`;
      el.style.setProperty('--dx', `${rand(-30, 30)}px`);
      el.style.animationDelay = `${i * 120}ms`;
      this.layer.appendChild(el);
      el.addEventListener('animationend', () => el.remove(), { once: true });
      this.later(() => el.remove(), 2000);
    }
  }

  ghost(img, size) {
    const g = img.cloneNode();
    g.className = 'th-ghost';
    g.style.width = `${size}px`;
    this.layer.appendChild(g);
    g.addEventListener('animationend', () => g.remove(), { once: true });
  }

  tag(th, from, x0, y0, total) {
    const W = this.layer.clientWidth, H = this.layer.clientHeight;
    const t = document.createElement('div');
    t.className = 'th-tag';
    t.style.setProperty('--fs', `${clamp(Math.round(H * 0.026), 13, 30)}px`);
    const who = document.createElement('b');
    who.textContent = th.user;
    t.append(who, ` ${total > 1 ? `· ${th.item.name} ×${total}` : `· ${th.item.name}`}`);
    this.layer.appendChild(t);
    const w = t.offsetWidth, h = t.offsetHeight, m = Math.max(8, H * 0.02);
    t.style.left = `${clamp(from === 'right' ? W - w - m : from === 'left' ? m : x0 - w / 2, m, Math.max(m, W - w - m))}px`;
    t.style.top = `${clamp(y0 - h / 2, m, Math.max(m, H - h - m))}px`;
    t.addEventListener('animationend', () => t.remove(), { once: true });
  }

  impact(th, view, img, p) {
    const item = th.item;
    this.playSfx(item.hitSound, th);
    if (item.reaction !== 'none') view.hit({ dir: p.dir, strength: item.strength, kind: item.reaction });
    if (item.expression) view.flashExpression(item.expression, item.expressionMs);

    if (item.impact === 'bounce') { this.bounce(img, p); return; }
    img.remove();
    const color = item.impact === 'splat' && item.splat ? SPLAT_COLORS[item.splat] || '#fff' : ITEM_COLORS[item.image] || '#fff';
    this.burst(p.x, p.y, p.size, color, item.impact === 'splat' ? 10 : 5);
    if (item.impact === 'splat' && !item.splat) return;
    const src = item.impact === 'splat' ? splatUrl(item.splat) : throwImageUrl(item.image);
    this.stick(view, src, p, item.impact === 'splat' ? 1.7 : 1, item.impact === 'splat' ? rand(-25, 25) : p.rot, item.stickSec);
  }

  // Pega una imagen al avatar (dentro de su capa de efectos, así se mueve con él).
  stick(view, src, p, scale, rot, sec) {
    // El punto de impacto se apuntó a la posición de reposo: se pasa a coordenadas de la capa sin transformar.
    const g = restGeom(view), box = g.box;
    if (!box.width) return;
    const loc = g.toLocal(p.x + p.L.left, p.y + p.L.top);
    let fx = (loc.x - box.left) / box.width;
    const fy = (loc.y - box.top) / box.height;
    if (view.layout?.flip) fx = 1 - fx;
    const el = document.createElement('img');
    el.className = 'th-stuck';
    el.src = src;
    el.draggable = false;
    el.style.left = `${(fx * 100).toFixed(2)}%`;
    el.style.top = `${(fy * 100).toFixed(2)}%`;
    el.style.width = `${((p.size * scale) / g.s / box.width * 100).toFixed(2)}%`;
    el.style.setProperty('--rot', `${rot.toFixed(1)}deg`);
    view.fx.appendChild(el);
    const stuck = view.fx.querySelectorAll('.th-stuck');
    if (stuck.length > MAX_STUCK) stuck[0].remove();
    this.later(() => {
      el.classList.add('out');
      el.addEventListener('animationend', () => el.remove(), { once: true });
    }, sec * 1000);
  }

  burst(x, y, size, color, n) {
    for (let i = 0; i < n; i++) {
      const d = document.createElement('div');
      d.className = 'th-drop';
      const s = size * rand(0.08, 0.18), a = rand(0, Math.PI * 2), dist = size * rand(0.5, 1.2);
      Object.assign(d.style, { left: `${x - s / 2}px`, top: `${y - s / 2}px`, width: `${s}px`, height: `${s}px`, background: color, boxShadow: '0 0 0 1.5px rgba(0,0,0,.18)' });
      d.style.setProperty('--dx', `${(Math.cos(a) * dist).toFixed(1)}px`);
      d.style.setProperty('--dy', `${(Math.sin(a) * dist + size * 0.3).toFixed(1)}px`);
      this.layer.appendChild(d);
      d.addEventListener('animationend', () => d.remove(), { once: true });
    }
  }

  // Rebota hacia atrás y cae por la gravedad hasta salir de la pantalla.
  bounce(img, p) {
    const H = this.layer.clientHeight;
    let x = p.x, y = p.y, vx = -p.dir * rand(0.25, 0.5) * H, vy = -rand(0.45, 0.8) * H, rot = p.rot;
    const vr = -p.dir * rand(360, 720), g = 2.4 * H;
    let last = performance.now();
    const t0 = last;
    const step = now => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      vy += g * dt; x += vx * dt; y += vy * dt; rot += vr * dt;
      img.style.transform = `translate(${(x - p.size / 2).toFixed(1)}px,${(y - p.size / 2).toFixed(1)}px) rotate(${rot.toFixed(1)}deg)`;
      if (y - p.size > H || now - t0 > 2500) { img.remove(); return; }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}
