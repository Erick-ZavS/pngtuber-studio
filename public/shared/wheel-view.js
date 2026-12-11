// Ruleta en el lienzo de 1920x1080: cae desde arriba, gira con su aguja (un «tic» por opción),
// muestra el resultado y al ocultarse vuelve a subir. La usan el overlay de OBS y la vista previa del panel.
import { playSound } from './alert-sfx.js';

const W = 1920, H = 1080;
const R = 300;                 // radio de la ruleta en el lienzo (escala 1)
const DROP_MS = 1000;          // coincide con WHEEL_DROP_MS del servidor
const NS = 'http://www.w3.org/2000/svg';
const rand = (a, b) => a + Math.random() * (b - a);
// Ruletas de tiempo: «90 min» se ve como «1 h 30 min» y «120» como «2 h» (con horas cuando las hay).
export function humanTime(sec) {
  const neg = sec < 0, t = Math.round(Math.abs(sec));
  const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60;
  const parts = [];
  if (h) parts.push(`${h} h`);
  if (m) parts.push(`${m} min`);
  if (s || !parts.length) parts.push(`${s} s`);
  return (neg ? '−' : '') + parts.join(' ');
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `
.wv-stage { position: absolute; left: 0; top: 0; width: ${W}px; height: ${H}px; transform-origin: 0 0; pointer-events: none; font-family: Poppins, system-ui, sans-serif; }
.wv-wrap { position: absolute; --m: 40px; width: ${2 * R + 80}px; display: flex; flex-direction: column; align-items: center; }
.wv-wrap.pos-tl { left: var(--m); top: var(--m); transform-origin: 0 0; }
.wv-wrap.pos-tc { left: 50%; top: var(--m); translate: -50% 0; transform-origin: 50% 0; }
.wv-wrap.pos-tr { right: var(--m); top: var(--m); transform-origin: 100% 0; }
.wv-wrap.pos-ml { left: var(--m); top: 50%; translate: 0 -50%; transform-origin: 0 50%; }
.wv-wrap.pos-cc { left: 50%; top: 50%; translate: -50% -50%; transform-origin: 50% 50%; }
.wv-wrap.pos-mr { right: var(--m); top: 50%; translate: 0 -50%; transform-origin: 100% 50%; }
.wv-wrap.pos-bl { left: var(--m); bottom: var(--m); transform-origin: 0 100%; }
.wv-wrap.pos-bc { left: 50%; bottom: var(--m); translate: -50% 0; transform-origin: 50% 100%; }
.wv-wrap.pos-br { right: var(--m); bottom: var(--m); transform-origin: 100% 100%; }
.wv-body { display: flex; flex-direction: column; align-items: center; opacity: 0; transform: translateY(-1400px); }
.wv-body.in { opacity: 1; animation: wv-drop ${DROP_MS}ms cubic-bezier(.3,0,.4,1) both; }
.wv-body.still { opacity: 1; transform: none; animation: none; }
.wv-body.out { animation: wv-rise .75s cubic-bezier(.55,0,.8,.2) both; }
@keyframes wv-drop {
  0% { transform: translateY(-1400px) rotate(-8deg); opacity: 1; }
  58% { transform: translateY(0) rotate(0) scale(1.04, .94); }
  70% { transform: translateY(-46px) rotate(1.5deg) scale(.98, 1.03); }
  82% { transform: translateY(0) scale(1.02, .97); }
  91% { transform: translateY(-10px); }
  100% { transform: none; opacity: 1; }
}
@keyframes wv-rise {
  0% { transform: none; opacity: 1; }
  18% { transform: translateY(26px) scale(1.03, .96); opacity: 1; }
  100% { transform: translateY(-1400px) rotate(6deg); opacity: 0; }
}
.wv-title { margin-bottom: 18px; padding: 10px 30px; border-radius: 99px; background: rgba(14,12,24,.82); color: #fff; font-weight: 800; font-size: 36px;
  box-shadow: 0 10px 30px rgba(0,0,0,.35); border: 3px solid rgba(255,255,255,.18); max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wv-wheel { position: relative; width: ${2 * R + 40}px; height: ${2 * R + 40}px; filter: drop-shadow(0 18px 30px rgba(0,0,0,.45)); }
.wv-wheel svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.wv-seg.win { animation: wv-win .45s ease-in-out 6 alternate; }
@keyframes wv-win { to { filter: brightness(1.45) saturate(1.2); } }
.wv-bulb { animation: wv-bulb 1s steps(1) infinite; }
.wv-bulb.b { animation-delay: -.5s; }
.wv-wheel.spinning .wv-bulb { animation-duration: .25s; }
@keyframes wv-bulb { 0% { fill: #fff7c2; } 50% { fill: #a88a2c; } }
.wv-pointer { position: absolute; left: 50%; top: -6px; width: 74px; height: 92px; margin-left: -37px; transform-origin: 50% 24px; transition: transform .12s cubic-bezier(.3,1.8,.5,1); z-index: 2; }
.wv-pointer.flick { transition: none; transform: rotate(-24deg); }
.wv-result { margin-top: 20px; padding: 14px 36px; border-radius: 22px; color: #fff; font-weight: 900; font-size: 48px; text-align: center; max-width: 100%;
  background: rgba(14,12,24,.88); border: 4px solid var(--c, #fff); box-shadow: 0 0 0 6px rgba(0,0,0,.25), 0 0 40px var(--c, #fff);
  transform: scale(0); opacity: 0; transition: transform .5s cubic-bezier(.2,1.6,.4,1), opacity .2s; text-shadow: 0 3px 0 rgba(0,0,0,.4); }
.wv-result.show { transform: none; opacity: 1; }
.wv-rimg { display: block; width: 300px; height: 169px; object-fit: cover; margin: -4px auto 10px; border-radius: 14px; border: 3px solid var(--c, #fff); }
.wv-result small { display: block; font-size: 22px; font-weight: 700; opacity: .75; letter-spacing: .08em; text-transform: uppercase; }
.wv-confetti { position: absolute; width: 14px; height: 22px; border-radius: 3px; left: 50%; top: 50%; animation: wv-conf 1.6s cubic-bezier(.15,.7,.3,1) forwards; }
@keyframes wv-conf { 0% { transform: translate(-50%, -50%) rotate(0); opacity: 1; } 100% { transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy))) rotate(var(--r)); opacity: 0; } }
`;
function injectCss() {
  if (document.getElementById('wv-css')) return;
  const st = document.createElement('style');
  st.id = 'wv-css';
  st.textContent = CSS;
  document.head.appendChild(st);
}

const el = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; parent?.appendChild(e); return e; };
const svgEl = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); parent?.appendChild(e); return e; };
const polar = (a, r) => [R + 20 + Math.sin(a * Math.PI / 180) * r, R + 20 - Math.cos(a * Math.PI / 180) * r]; // 0° = arriba, sentido horario

// Color de texto legible sobre el color de la opción.
// Aclara (+) u oscurece (-) un color #rrggbb.
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = c => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
  return '#' + [n >> 16 & 255, n >> 8 & 255, n & 255].map(f).map(c => c.toString(16).padStart(2, '0')).join('');
}
function textColor(hex) {
  const n = parseInt(hex.slice(1), 16);
  const l = (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.68 ? '#1b1530' : '#fff';
}

export class WheelView {
  // container: dónde dibujar (se escala el lienzo de 1920x1080 a su tamaño). sound(): ¿reproducir sonidos?
  constructor(container, { sound = () => true } = {}) {
    injectCss();
    this.container = container;
    this.sound = sound;
    this.stage = el('div', 'wv-stage', container);
    this.wrap = el('div', 'wv-wrap pos-cc', this.stage);
    this.body = el('div', 'wv-body', this.wrap);
    this.title = el('div', 'wv-title', this.body);
    this.wheelBox = el('div', 'wv-wheel', this.body);
    this.result = el('div', 'wv-result', this.body);
    this.svg = svgEl('svg', { viewBox: `0 0 ${2 * R + 40} ${2 * R + 40}` }, this.wheelBox);
    this.pointer = el('div', 'wv-pointer', this.wheelBox);
    this.pointer.innerHTML = `<svg viewBox="0 0 74 92"><defs><linearGradient id="wvp" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#d7d2ff"/></linearGradient></defs>
      <path d="M37 90 L10 30 A28 28 0 1 1 64 30 Z" fill="url(#wvp)" stroke="#1b1530" stroke-width="5" stroke-linejoin="round"/><circle cx="37" cy="26" r="10" fill="#ff5f7e" stroke="#1b1530" stroke-width="4"/></svg>`;
    this.rot = 0;            // giro actual (grados)
    this.wheel = null;
    this.visible = false;
    this.spinId = null;
    this.anim = null;
    this.lastTick = 0;
    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(container);
    this.fit();
  }

  destroy() { this.ro.disconnect(); cancelAnimationFrame(this.anim); this.stage.remove(); }

  fit() {
    const r = this.container.getBoundingClientRect();
    const s = Math.min(r.width / W, r.height / H) || 1;
    this.stage.style.transform = `translate(${(r.width - W * s) / 2}px, ${(r.height - H * s) / 2}px) scale(${s})`;
  }

  setPlacement(position, scale) {
    this.wrap.className = `wv-wrap pos-${position || 'cc'}`;
    this.wrap.style.scale = String(scale || 1);
  }

  sfx(name) { if (this.sound()) playSound(name, 0.9); }

  // Dibuja la ruleta: cada opción ocupa un trozo proporcional a su peso.
  draw(wheel) {
    this.wheel = wheel;
    this.title.textContent = wheel.name;
    const total = wheel.options.reduce((s, o) => s + o.weight, 0);
    let a = 0;
    this.segs = wheel.options.map(o => { const span = (o.weight / total) * 360; const s = { start: a, end: a + span, span }; a += span; return s; });
    const svg = this.svg;
    svg.innerHTML = '';
    const defs = svgEl('defs', {}, svg);
    defs.innerHTML = `<radialGradient id="wvhub" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#d7d2ff"/><stop offset="1" stop-color="#7c6cff"/></radialGradient>
      <radialGradient id="wvshade" cx=".5" cy=".5" r=".5"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></radialGradient>
      <linearGradient id="wvrim" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#3b2f73"/><stop offset="1" stop-color="#16112e"/></linearGradient>`;
    // aro exterior con bombillas
    svgEl('circle', { cx: R + 20, cy: R + 20, r: R + 16, fill: 'url(#wvrim)', stroke: '#0c0918', 'stroke-width': 4 }, svg);
    for (let i = 0; i < 24; i++) {
      const [x, y] = polar(i * 15 + 7.5, R + 8);
      svgEl('circle', { cx: x, cy: y, r: 5.5, class: `wv-bulb ${i % 2 ? 'b' : ''}` }, svg);
    }
    this.rotor = svgEl('g', {}, svg);
    const n = wheel.options.length;
    // Con muchas opciones el color se repite: dos porciones seguidas del mismo color se distinguen
    // oscureciendo una de ellas.
    const colors = wheel.options.map(o => o.color);
    for (let i = 1; i < n; i++) if (colors[i] === wheel.options[i - 1].color) colors[i] = shade(colors[i], -0.22);
    if (n > 2 && colors[n - 1] === colors[0]) colors[n - 1] = shade(colors[n - 1], 0.25);
    const many = n > 10;
    this.segEls = wheel.options.map((o0, i) => {
      const o = { ...o0, color: colors[i] };
      const s = this.segs[i];
      const g = svgEl('g', { class: 'wv-seg' }, this.rotor);
      if (n === 1 || s.span >= 359.9) svgEl('circle', { cx: R + 20, cy: R + 20, r: R, fill: o.color }, g);
      else {
        const [x1, y1] = polar(s.start, R), [x2, y2] = polar(s.end, R);
        svgEl('path', { d: `M${R + 20},${R + 20} L${x1},${y1} A${R},${R} 0 ${s.span > 180 ? 1 : 0} 1 ${x2},${y2} Z`, fill: o.color,
          stroke: many ? 'rgba(255,255,255,.55)' : 'rgba(0,0,0,.25)', 'stroke-width': many ? 1.5 : 2 }, g);
      }
      const mid = s.start + s.span / 2;
      // Con imagen (p. ej. retratos de héroes): la imagen ocupa la porción, recortada a su forma.
      if (o.image) {
        this.clipKey ??= Math.random().toString(36).slice(2, 8); // ids únicos aunque haya varias ruletas en la página
        const cid = `wvclip${this.clipKey}${i}`;
        const clip = svgEl('clipPath', { id: cid }, defs);
        if (n === 1 || s.span >= 359.9) svgEl('circle', { cx: R + 20, cy: R + 20, r: R - 4 }, clip);
        else {
          const [x1, y1] = polar(s.start, R - 4), [x2, y2] = polar(s.end, R - 4);
          svgEl('path', { d: `M${R + 20},${R + 20} L${x1},${y1} A${R - 4},${R - 4} 0 ${s.span > 180 ? 1 : 0} 1 ${x2},${y2} Z` }, clip);
        }
        const cg = svgEl('g', { 'clip-path': `url(#${cid})` }, g);
        // el retrato va de pie con la cabeza hacia fuera, centrado en la porción
        const w = n === 1 ? 2 * R : Math.min(2 * R, 2 * R * Math.sin(Math.min(Math.PI / 2, s.span * Math.PI / 360)) + 24), h = R * 0.78;
        const img = svgEl('image', { href: o.image, x: R + 20 - w / 2, y: 24, width: w, height: h, preserveAspectRatio: 'xMidYMin slice',
          transform: `rotate(${mid} ${R + 20} ${R + 20})` }, cg);
        img.setAttribute('opacity', '0.95');
        // borde de color de la opción para separar retratos
        if (!(n === 1 || s.span >= 359.9)) {
          const [x1, y1] = polar(s.start, R), [x2, y2] = polar(s.end, R);
          svgEl('path', { d: `M${R + 20},${R + 20} L${x1},${y1} A${R},${R} 0 ${s.span > 180 ? 1 : 0} 1 ${x2},${y2} Z`, fill: 'none', stroke: o.color, 'stroke-width': 4 }, g);
        }
        return g;
      }
      // Texto a lo largo del radio, pegado al borde (donde la porción es más ancha). El tamaño se ajusta
      // al ancho de la porción y al largo del texto; si aun así no cabe, se recorta con «…».
      const inner = 64, outer = R - 24, maxW = outer - inner;
      const arcH = 2 * Math.PI * (inner + maxW * 0.55) * s.span / 360; // alto disponible a media distancia
      const CH = 0.6; // ancho medio de una letra de Poppins 800, en «em»
      let size = Math.min(40, arcH * 0.62);
      const label = this.labelOf(o);
      const fitLen = maxW / (Math.max(3, label.length) * CH);
      size = Math.max(size * 0.72, Math.min(size, fitLen)); // los textos largos encogen un poco y luego se recortan
      const maxChars = Math.max(3, Math.floor(maxW / (size * CH)));
      // en la mitad izquierda el texto se gira 180° para que no quede boca abajo
      const left = mid > 180;
      const fg = textColor(o.color);
      const t = svgEl('text', {
        x: R + 20 + (left ? -outer : outer), y: R + 20, 'font-size': size.toFixed(1), 'font-weight': 800, fill: fg,
        'dominant-baseline': 'central', 'text-anchor': left ? 'start' : 'end', transform: `rotate(${left ? mid + 90 : mid - 90} ${R + 20} ${R + 20})`,
        'paint-order': 'stroke', stroke: fg === '#fff' ? 'rgba(0,0,0,.4)' : 'rgba(255,255,255,.35)', 'stroke-width': Math.max(2, size / 9)
      }, g);
      t.textContent = label.length > maxChars ? label.slice(0, maxChars - 1).trimEnd() + '…' : label;
      const tip = svgEl('title', {}, t); tip.textContent = label;
      return g;
    });
    svgEl('circle', { cx: R + 20, cy: R + 20, r: R, fill: 'url(#wvshade)', 'pointer-events': 'none' }, svg);
    // centro
    svgEl('circle', { cx: R + 20, cy: R + 20, r: 52, fill: 'url(#wvhub)', stroke: '#1b1530', 'stroke-width': 6 }, svg);
    const star = svgEl('path', { fill: '#ffd21f', stroke: '#1b1530', 'stroke-width': 3, 'stroke-linejoin': 'round' }, svg);
    let d = '';
    for (let i = 0; i < 10; i++) { const [x, y] = polar(i * 36, i % 2 ? 11 : 26); d += (i ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1); }
    star.setAttribute('d', d + 'Z');
    this.applyRot();
  }

  applyRot() { this.rotor?.setAttribute('transform', `rotate(${this.rot.toFixed(3)} ${R + 20} ${R + 20})`); }

  // Índice de la opción que está bajo la aguja (arriba).
  under(rot) {
    const a = ((-rot % 360) + 360) % 360;
    return this.segs.findIndex(s => a >= s.start && a < s.end);
  }

  // Estado en vivo del servidor: { visible, wheel, spin, result }.
  // fresh = true si llega con la página ya abierta (anima); false en la primera carga (sin animación de entrada).
  apply(live, fresh = true) {
    if (!live?.visible) {
      if (this.visible) this.hide(fresh);
      return;
    }
    const sameWheel = this.wheel && JSON.stringify(this.wheel) === JSON.stringify(live.wheel);
    if (!this.visible) this.show(live.wheel, fresh && Date.now() - (live.shownAt || 0) < 3000);
    else if (!sameWheel && !this.spinning) { this.draw(live.wheel); this.clearResult(); }
    if (live.spin && live.spin.id !== this.spinId) this.spin(live.spin, fresh);
    if (!live.spin && !this.spinning) this.clearResult();
    if (live.result && !this.spinning && !this.result.classList.contains('show')) this.showResult(live.result.index, false);
  }

  show(wheel, animate) {
    cancelAnimationFrame(this.anim);
    this.spinning = false;
    this.visible = true;
    this.rot = 0;
    this.draw(wheel);
    this.clearResult();
    this.body.className = 'wv-body';
    void this.body.offsetWidth; // reinicia la animación
    this.body.className = animate ? 'wv-body in' : 'wv-body still';
    if (animate) this.sfx('wheelDrop');
  }

  hide(animate) {
    this.visible = false;
    this.spinning = false;
    this.spinId = null;
    cancelAnimationFrame(this.anim);
    this.wheelBox.classList.remove('spinning');
    if (!animate) { this.body.className = 'wv-body'; return; }
    this.body.className = 'wv-body out';
    this.sfx('wheelRise');
  }

  clearResult() {
    this.result.classList.remove('show');
    this.segEls?.forEach(s => s.classList.remove('win'));
  }

  // spin: { id, index, offset, turns, at, delayMs, durationMs }
  spin(spin, fresh) {
    this.spinId = spin.id;
    this.clearResult();
    const seg = this.segs[spin.index];
    if (!seg) return;
    const target = seg.start + seg.span * spin.offset;             // ángulo (en la ruleta) que debe quedar arriba
    const start = performance.now() + spin.delayMs - (Date.now() - spin.at); // ajusta si el mensaje llegó tarde
    const r0 = fresh ? this.rot : 0;
    const base = r0 + spin.turns * 360;
    const final = base + ((((-target - base) % 360) + 360) % 360);
    const wind = 260, dur = spin.durationMs;
    this.spinning = true;
    let lastSeg = this.under(this.rot);
    cancelAnimationFrame(this.anim);
    const step = now => {
      const t = now - start;
      if (t >= dur) {
        this.rot = final;
        this.applyRot();
        this.spinning = false;
        this.wheelBox.classList.remove('spinning');
        this.showResult(spin.index, Date.now() - spin.at - spin.delayMs - dur < 1500);
        return;
      }
      if (t < 0) { this.anim = requestAnimationFrame(step); return; }
      this.wheelBox.classList.add('spinning');
      if (t < wind) {
        // pequeño impulso hacia atrás antes de arrancar
        this.rot = r0 - 14 * Math.sin((t / wind) * Math.PI / 2);
      } else {
        const u = (t - wind) / (dur - wind);
        const e = 1 - Math.pow(1 - u, 4);                          // frena poco a poco
        this.rot = (r0 - 14) + (final - r0 + 14) * e;
      }
      this.applyRot();
      const cur = this.under(this.rot);
      if (cur !== lastSeg) {
        lastSeg = cur;
        if (now - this.lastTick > 38) {
          this.lastTick = now;
          this.sfx('wheelTick');
          this.pointer.classList.add('flick');
          requestAnimationFrame(() => this.pointer.classList.remove('flick'));
        }
      }
      this.anim = requestAnimationFrame(step);
    };
    this.anim = requestAnimationFrame(step);
  }

  // En las ruletas de tiempo se muestra el tiempo con horas y minutos, escriba como lo escriba el streamer.
  labelOf(o) {
    return this.wheel?.kind === 'time' && Number.isFinite(o.seconds) && o.seconds ? humanTime(o.seconds) : String(o.label ?? '');
  }

  showResult(index, celebrate) {
    const o = this.wheel?.options[index];
    if (!o) return;
    this.segEls[index]?.classList.add('win');
    this.result.style.setProperty('--c', o.color);
    this.result.innerHTML = `${o.image ? `<img class="wv-rimg" src="${esc(o.image)}" alt="">` : ''}<small>${this.wheel?.kind === 'time' && o.seconds ? (o.seconds > 0 ? 'Se suma' : 'Se resta') : 'Resultado'}</small>${esc(this.wheel?.kind === 'time' && o.seconds > 0 ? '+' + this.labelOf(o) : this.labelOf(o))}`;
    this.result.classList.add('show');
    if (!celebrate) return;
    this.sfx('wheelWin');
    for (let i = 0; i < 44; i++) {
      const c = el('div', 'wv-confetti', this.wheelBox);
      const a = rand(0, Math.PI * 2), d = rand(R * 0.7, R * 1.6);
      c.style.background = this.wheel.options[i % this.wheel.options.length].color;
      c.style.setProperty('--dx', `${(Math.cos(a) * d).toFixed(0)}px`);
      c.style.setProperty('--dy', `${(Math.sin(a) * d + 120).toFixed(0)}px`);
      c.style.setProperty('--r', `${rand(-720, 720).toFixed(0)}deg`);
      c.style.animationDelay = `${rand(0, 0.15).toFixed(2)}s`;
      c.addEventListener('animationend', () => c.remove(), { once: true });
    }
  }
}
