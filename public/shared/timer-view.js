// Contador de tiempo (HH:MM:SS) en el lienzo de 1920x1080. Lo pone en marcha una ruleta de tiempo.
// Cae desde arriba al empezar, late en los últimos 10 segundos, suena una alarma al llegar a cero
// y vuelve a subir al ocultarse. Lo usan el overlay de la ruleta (OBS) y la vista previa del panel.
import { playSound } from './alert-sfx.js';
import { formatHMS } from './defaults.js';

const W = 1920, H = 1080;

const CSS = `
.tv-stage { position: absolute; left: 0; top: 0; width: ${W}px; height: ${H}px; transform-origin: 0 0; pointer-events: none; font-family: Poppins, system-ui, sans-serif; }
.tv-wrap { position: absolute; --m: 40px; display: flex; flex-direction: column; align-items: center; }
.tv-wrap.pos-tl { left: var(--m); top: var(--m); transform-origin: 0 0; }
.tv-wrap.pos-tc { left: 50%; top: var(--m); translate: -50% 0; transform-origin: 50% 0; }
.tv-wrap.pos-tr { right: var(--m); top: var(--m); transform-origin: 100% 0; }
.tv-wrap.pos-ml { left: var(--m); top: 50%; translate: 0 -50%; transform-origin: 0 50%; }
.tv-wrap.pos-cc { left: 50%; top: 50%; translate: -50% -50%; transform-origin: 50% 50%; }
.tv-wrap.pos-mr { right: var(--m); top: 50%; translate: 0 -50%; transform-origin: 100% 50%; }
.tv-wrap.pos-bl { left: var(--m); bottom: var(--m); transform-origin: 0 100%; }
.tv-wrap.pos-bc { left: 50%; bottom: var(--m); translate: -50% 0; transform-origin: 50% 100%; }
.tv-wrap.pos-br { right: var(--m); bottom: var(--m); transform-origin: 100% 100%; }
.tv-box { position: relative; min-width: 420px; padding: 16px 34px 20px; border-radius: 28px; color: #fff; text-align: center;
  background: linear-gradient(160deg, rgba(30,24,58,.94), rgba(12,10,24,.94)); border: 4px solid rgba(255,255,255,.16);
  box-shadow: 0 16px 40px rgba(0,0,0,.45), inset 0 0 0 2px rgba(124,108,255,.25);
  opacity: 0; transform: translateY(-900px); }
.tv-box.in { opacity: 1; animation: tv-drop .9s cubic-bezier(.3,0,.4,1) both; }
.tv-box.still { opacity: 1; transform: none; animation: none; }
.tv-box.out { animation: tv-rise .7s cubic-bezier(.55,0,.8,.2) both; }
@keyframes tv-drop { 0% { transform: translateY(-900px); opacity: 1; } 60% { transform: translateY(0) scale(1.05, .93); } 74% { transform: translateY(-30px); } 88% { transform: translateY(0) scale(1.02, .98); } 100% { transform: none; opacity: 1; } }
@keyframes tv-rise { 0% { transform: none; opacity: 1; } 20% { transform: translateY(18px) scale(1.03, .96); opacity: 1; } 100% { transform: translateY(-900px); opacity: 0; } }
.tv-label { font-weight: 700; font-size: 24px; letter-spacing: .06em; text-transform: uppercase; opacity: .8; white-space: nowrap; max-width: 560px; overflow: hidden; text-overflow: ellipsis; }
.tv-label:empty { display: none; }
.tv-time { font-weight: 900; font-size: 96px; line-height: 1.05; font-variant-numeric: tabular-nums; letter-spacing: .02em; text-shadow: 0 4px 0 rgba(0,0,0,.35); }
.tv-time .d { display: inline-block; }
.tv-time .d.flip { animation: tv-flip .35s cubic-bezier(.2,1.6,.4,1); }
@keyframes tv-flip { 0% { transform: translateY(-18px) scale(.9); opacity: .2; } 100% { transform: none; opacity: 1; } }
.tv-bar { height: 10px; margin-top: 8px; border-radius: 99px; background: rgba(255,255,255,.12); overflow: hidden; }
.tv-bar i { display: block; height: 100%; width: 100%; border-radius: inherit; background: linear-gradient(90deg, #7c6cff, #2ec5d3); transform-origin: 0 50%; transition: transform 1s linear; }
.tv-state { position: absolute; top: -16px; right: 18px; padding: 3px 12px; border-radius: 99px; background: #ffb020; color: #1b1530; font-weight: 800; font-size: 18px; display: none; }
.tv-box.paused .tv-state { display: block; }
.tv-box.paused .tv-time { opacity: .55; animation: tv-blink 1.2s steps(1) infinite; }
@keyframes tv-blink { 50% { opacity: .25; } }
.tv-box.hurry { border-color: #ff5a5a; box-shadow: 0 16px 40px rgba(0,0,0,.45), 0 0 34px rgba(255,90,90,.55); }
.tv-box.hurry .tv-time { color: #ffd0d0; animation: tv-beat 1s ease-in-out infinite; }
.tv-box.hurry .tv-bar i { background: linear-gradient(90deg, #ff5a5a, #ffb020); }
@keyframes tv-beat { 0%, 100% { transform: none; } 12% { transform: scale(1.09); } 30% { transform: none; } }
.tv-box.done { border-color: #ffd23f; animation: tv-shake .6s ease-in-out 2; }
.tv-box.done .tv-time { color: #ffd23f; }
@keyframes tv-shake { 0%, 100% { transform: none; } 20% { transform: rotate(-4deg) scale(1.06); } 40% { transform: rotate(4deg) scale(1.06); } 60% { transform: rotate(-3deg); } 80% { transform: rotate(2deg); } }
.tv-end { font-weight: 900; font-size: 40px; color: #ffd23f; margin-top: 4px; display: none; text-shadow: 0 3px 0 rgba(0,0,0,.4); }
.tv-box.done .tv-end:not(:empty) { display: block; animation: tv-flip .5s cubic-bezier(.2,1.6,.4,1); }
`;
function injectCss() {
  if (document.getElementById('tv-css')) return;
  const st = document.createElement('style');
  st.id = 'tv-css';
  st.textContent = CSS;
  document.head.appendChild(st);
}
const el = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; parent?.appendChild(e); return e; };

export class TimerView {
  // container: dónde dibujar (se escala el lienzo de 1920x1080 a su tamaño). sound(): ¿reproducir sonidos?
  constructor(container, { sound = () => true } = {}) {
    injectCss();
    this.container = container;
    this.sound = sound;
    this.stage = el('div', 'tv-stage', container);
    this.wrap = el('div', 'tv-wrap pos-tc', this.stage);
    this.box = el('div', 'tv-box', this.wrap);
    this.label = el('div', 'tv-label', this.box);
    this.time = el('div', 'tv-time', this.box);
    this.bar = el('i', '', el('div', 'tv-bar', this.box));
    this.end = el('div', 'tv-end', this.box);
    el('div', 'tv-state', this.box).textContent = 'En pausa';
    // Al terminar de caer se queda quieto (así otras animaciones, como la del final, no lo mueven de sitio).
    this.box.addEventListener('animationend', e => {
      if (e.target === this.box && e.animationName === 'tv-drop') { this.box.classList.remove('in'); this.box.classList.add('still'); }
    });
    this.t = null;          // estado del servidor
    this.offset = 0;        // reloj del servidor - reloj local
    this.shown = false;
    this.lastSec = null;
    this.cfg = { endText: '', sound: true };
    this.timer = setInterval(() => this.tick(), 200);
    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(container);
    this.fit();
  }

  destroy() { clearInterval(this.timer); this.ro.disconnect(); this.stage.remove(); }

  fit() {
    const r = this.container.getBoundingClientRect();
    const s = Math.min(r.width / W, r.height / H) || 1;
    this.stage.style.transform = `translate(${(r.width - W * s) / 2}px, ${(r.height - H * s) / 2}px) scale(${s})`;
  }

  setConfig(c) {
    if (!c) return;
    this.cfg = c;
    this.wrap.className = `tv-wrap pos-${c.position || 'tc'}`;
    this.wrap.style.scale = String(c.scale || 1);
    this.end.textContent = c.endText || '';
  }

  sfx(name, vol = 0.9) { if (this.sound() && this.cfg.sound !== false) playSound(name, vol); }

  // t: estado del servidor · serverNow: su reloj al enviarlo · animate: false al cargar la página
  apply(t, serverNow, animate = true) {
    if (!t) return;
    if (serverNow) this.offset = serverNow - Date.now();
    const prev = this.t;
    this.t = t;
    if (t.visible && !this.shown) {
      this.shown = true;
      this.box.className = `tv-box ${animate ? 'in' : 'still'}`;
      this.lastSec = null;
      if (animate) this.sfx('wheelDrop', 0.6);
    } else if (!t.visible && this.shown) {
      this.shown = false;
      this.box.className = `tv-box ${animate ? 'out' : ''}`;
      return;
    } else if (t.visible && prev && prev.id !== t.id) {
      // Nuevo contador sobre uno que ya se veía: pequeño salto.
      this.box.classList.remove('done');
      this.lastSec = null;
      this.box.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 450, easing: 'cubic-bezier(.2,1.6,.4,1)' });
    }
    if (t.visible && t.finished && prev && !prev.finished && animate) this.sfx('timerAlarm', 1);
    this.label.textContent = t.label || '';
    this.tick();
  }

  left() {
    const t = this.t;
    if (!t) return 0;
    return t.running ? Math.max(0, t.endsAt - (Date.now() + this.offset)) : t.remainingMs;
  }

  tick() {
    const t = this.t;
    if (!t || !this.shown) return;
    const ms = t.finished ? 0 : this.left();
    const sec = Math.ceil(ms / 1000);
    this.box.classList.toggle('paused', !t.running && !t.finished);
    this.box.querySelector('.tv-state').textContent = t.started === false ? 'Preparado' : 'En pausa';
    this.box.classList.toggle('done', !!t.finished);
    this.box.classList.toggle('hurry', !t.finished && sec <= 10 && sec > 0);
    this.bar.style.transform = `scaleX(${t.totalMs ? Math.min(1, ms / t.totalMs) : 0})`;
    if (sec === this.lastSec) return;
    const text = formatHMS(sec);
    const old = this.time.textContent;
    // Cada cifra en su propio span: solo «salta» la que cambia.
    if (old.length !== text.length) this.time.innerHTML = [...text].map(ch => `<span class="d">${ch}</span>`).join('');
    else [...text].forEach((ch, i) => {
      const d = this.time.children[i];
      if (d && d.textContent !== ch) { d.textContent = ch; d.classList.remove('flip'); void d.offsetWidth; d.classList.add('flip'); }
    });
    if (this.lastSec != null && t.running && sec <= 10 && sec > 0 && sec < this.lastSec) this.sfx('timerTick', 0.8);
    this.lastSec = sec;
  }
}
