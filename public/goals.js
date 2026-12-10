// Metas para OBS (fuente de navegador de 1920x1080): barras que se llenan con bits, KICKs, subs,
// seguidores o a mano, y celebran al llegar a la meta. Se configuran en el panel (Alertas → Metas).
// Opciones en la URL: ?id=<meta> (solo esa) · ?sound=0 · ?bg=1 (fondo para probar) · ?demo=1 (suma sola, para ver cómo queda)
import { connect } from '/shared/client.js';
import { normalizeGoals } from '/shared/defaults.js';

const W = 1920, H = 1080, MARGIN = 40;
const q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const only = q.get('id') || '';
const demo = q.get('demo') === '1';
const mute = q.get('sound') === '0';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
document.documentElement.classList.toggle('demo-bg', demo || q.get('bg') === '1');

function fit() { $('stage').style.transform = `scale(${Math.min(innerWidth / W, innerHeight / H) || 1})`; }
addEventListener('resize', fit);
fit();

const fmt = n => {
  const v = Math.round(n * 100) / 100;
  return v.toLocaleString('es-ES', { maximumFractionDigits: Number.isInteger(v) ? 0 : 2 });
};
const views = new Map(); // id -> { el, shown, celebrating }
let goals = [];

// Varias metas en la misma posición se apilan (la primera pegada al borde).
function place(el, g, stack = 0) {
  const sc = g.scale, w = g.width, h = el.offsetHeight || 120;
  const [r, c] = g.position;
  const x = c === 'l' ? MARGIN : c === 'r' ? W - MARGIN - w * sc : (W - w * sc) / 2;
  const y = r === 't' ? MARGIN : r === 'b' ? H - MARGIN - h * sc : (H - h * sc) / 2;
  el.style.left = `${x}px`;
  el.style.top = `${y + g.offsetY + (r === 'b' ? -stack : stack)}px`;
  el.style.transform = `scale(${sc})`;
  el.style.transformOrigin = '0 0';
  el.style.setProperty('--hide-y', r === 'b' ? '40px' : '-40px');
}

function render() {
  const list = goals.filter(g => (!only || g.id === only));
  for (const [id, v] of views) if (!list.some(g => g.id === id)) { v.el.remove(); views.delete(id); }
  for (const g of list) {
    let v = views.get(g.id);
    if (!v) {
      const el = document.createElement('div');
      el.innerHTML = `<div class="head"><span class="name"></span><span class="nums"></span></div>
        <div class="bar"><div class="fill"><div class="shine"></div></div><div class="inner"><span class="name"></span><span class="nums"></span><span class="pct"></span></div><span class="pct"></span></div>
        <div class="gain"></div><div class="banner"></div>`;
      $('stage').appendChild(el);
      v = { el, shown: 0, anim: 0, celebrating: false, lastAt: g.last?.at || 0 };
      views.set(g.id, v);
    }
    const el = v.el;
    el.className = `goal pos-${g.position[0]} st-${g.style}${el.classList.contains('party') ? ' party' : ''}${g.current >= g.target ? ' reached' : ''}`;
    el.style.setProperty('--c1', g.color);
    el.style.setProperty('--c2', g.color2);
    el.style.setProperty('--w', `${g.width}px`);
    el.querySelectorAll('.name').forEach(n => { n.textContent = g.name; });
    el.querySelector('.banner').textContent = g.style === 'retro' ? '¡META!' : '🎉 ¡Meta conseguida!';
    const pct = Math.max(0, (g.current / g.target) * 100);
    el.style.setProperty('--p', Math.min(100, pct).toFixed(2));
    el.querySelectorAll('.pct').forEach(p => { p.textContent = g.showPercent ? `${Math.floor(pct)} %` : ''; });
    countTo(v, g);
    // ocultar: apagada en el panel, o «al conseguirla, ocultarse» cuando ya terminó la celebración
    const hide = !g.visible || (g.whenReached === 'hide' && g.current >= g.target && !v.celebrating && Date.now() - g.reachedAt > (g.celebrateSec + 1) * 1000);
    el.classList.toggle('gone', hide);
  }
  requestAnimationFrame(() => {
    const used = {};
    for (const g of list) {
      const v = views.get(g.id);
      if (!v || v.el.classList.contains('gone')) continue;
      const k = g.position;
      place(v.el, g, used[k] || 0);
      used[k] = (used[k] || 0) + (v.el.offsetHeight || 120) * g.scale + 18;
    }
  });
}

// Los números suben poco a poco hasta la cantidad nueva.
function countTo(v, g) {
  const nums = v.el.querySelectorAll('.nums');
  const show = n => nums.forEach(x => {
    x.innerHTML = g.showNumbers ? `${esc(g.prefix)}${fmt(n)} <small>/ ${esc(g.prefix)}${fmt(g.target)}${g.unit ? ` ${esc(g.unit)}` : ''}</small>` : '';
  });
  cancelAnimationFrame(v.anim);
  const from = v.shown, to = g.current, t0 = performance.now(), dur = Math.abs(to - from) > 0 ? 1300 : 0;
  if (!dur) { v.shown = to; show(to); return; }
  const step = now => {
    const t = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - t, 3);
    v.shown = from + (to - from) * e;
    show(t >= 1 ? to : Math.round(v.shown));
    if (t < 1) v.anim = requestAnimationFrame(step);
  };
  v.anim = requestAnimationFrame(step);
}

function gain(g, ev) {
  const v = views.get(g.id);
  if (!v || !ev.amount) return;
  const el = v.el.querySelector('.gain');
  if (g.showLast) {
    el.textContent = `${ev.amount > 0 ? '+' : '−'}${g.prefix}${fmt(Math.abs(ev.amount))}${g.unit ? ` ${g.unit}` : ''}${ev.user ? ` · ${ev.user}` : ''}`;
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  }
  v.el.classList.remove('bump'); void v.el.offsetWidth; v.el.classList.add('bump');
  if (ev.amount > 0) sound('coin', g);
}

function celebrate(g) {
  const v = views.get(g.id);
  if (!v) return;
  v.celebrating = true;
  v.el.classList.remove('gone', 'party-out');
  v.el.classList.add('party');
  sound('fanfare', g);
  const r = v.el.getBoundingClientRect(), s = Math.min(innerWidth / W, innerHeight / H) || 1;
  burst((r.left + r.width / 2) / s, (r.top + r.height / 2) / s, 1);
  setTimeout(() => burst((r.left + r.width * 0.15) / s, (r.top + r.height / 2) / s, 0.6), 500);
  setTimeout(() => burst((r.left + r.width * 0.85) / s, (r.top + r.height / 2) / s, 0.6), 900);
  clearTimeout(v.partyTimer);
  v.partyTimer = setTimeout(() => {
    v.el.classList.add('party-out');
    setTimeout(() => { v.el.classList.remove('party', 'party-out'); v.celebrating = false; render(); }, 520);
  }, g.celebrateSec * 1000);
}

// ---------------- confeti ----------------
const ctx = $('fx').getContext('2d');
let bits = [], fxAnim = 0;
const COLORS = ['#ffd34d', '#ff5fa2', '#7c6cff', '#46d4ff', '#5bff9b', '#ffffff', '#ff8a3c'];
function burst(x, y, power) {
  for (let i = 0; i < 160 * power; i++) {
    const a = Math.random() * Math.PI * 2, sp = 8 + Math.random() * 16 * power;
    bits.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 10 * power, r: Math.random() * 6.28, vr: (Math.random() - .5) * .4,
      w: 8 + Math.random() * 10, h: 5 + Math.random() * 7, c: COLORS[(Math.random() * COLORS.length) | 0], life: 1, star: Math.random() < .15 });
  }
  if (!fxAnim) fxAnim = requestAnimationFrame(tick);
}
function tick() {
  ctx.clearRect(0, 0, W, H);
  bits = bits.filter(b => b.life > 0 && b.y < H + 40);
  for (const b of bits) {
    b.vx *= .985; b.vy = b.vy * .985 + .45; b.x += b.vx; b.y += b.vy; b.r += b.vr; b.life -= .006;
    ctx.save(); ctx.globalAlpha = Math.min(1, b.life * 2); ctx.translate(b.x, b.y); ctx.rotate(b.r); ctx.fillStyle = b.c;
    if (b.star) { ctx.font = '26px serif'; ctx.fillText('⭐', -13, 9); } else { ctx.scale(1, Math.cos(b.r * 3)); ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); }
    ctx.restore();
  }
  fxAnim = bits.length ? requestAnimationFrame(tick) : 0;
  if (!fxAnim) ctx.clearRect(0, 0, W, H);
}

// ---------------- sonidos (sintetizados, sin archivos) ----------------
let ac = null;
function sound(kind, g) {
  if (mute || !g.sound) return;
  try {
    ac ||= new AudioContext();
    const t = ac.currentTime;
    const note = (f, at, d, type = 'triangle', vol = .18) => {
      const o = ac.createOscillator(), v = ac.createGain();
      o.type = type; o.frequency.value = f;
      v.gain.setValueAtTime(0, t + at); v.gain.linearRampToValueAtTime(vol, t + at + .02); v.gain.exponentialRampToValueAtTime(.001, t + at + d);
      o.connect(v).connect(ac.destination); o.start(t + at); o.stop(t + at + d + .05);
    };
    if (kind === 'coin') { note(988, 0, .1, 'square', .07); note(1319, .08, .3, 'square', .07); }
    else [[523, 0], [659, .12], [784, .24], [1047, .36], [784, .52], [1047, .64]].forEach(([f, at], i) => { note(f, at, i === 5 ? .9 : .22, 'triangle', .2); note(f / 2, at, i === 5 ? .9 : .22, 'sine', .1); });
  } catch { /* sin audio */ }
}

// ---------------- datos ----------------
function setGoals(list, ev) {
  goals = normalizeGoals({ items: list }).items;
  render();
  if (!ev) return;
  const g = goals.find(x => x.id === ev.id);
  if (!g || (only && g.id !== only)) return;
  if (!ev.test) gain(g, ev);
  if (ev.reached) setTimeout(() => celebrate(g), ev.test ? 0 : 1300);
}

if (demo) {
  // Vista previa: una meta de ejemplo que se va llenando y celebra al llegar.
  const g = { id: 'demo', name: 'Meta de bits y KICKs', source: 'donations', target: 1000, current: 620, style: q.get('style') || 'candy', position: 'tc', width: 760, sound: !mute };
  const names = ['Ana', 'GatoNinja', 'pixel_pro', 'LunaMora'];
  setGoals([g]);
  let i = 0;
  setInterval(() => {
    const n = [50, 100, 120, 80][i % 4], user = names[i++ % 4];
    const reached = g.current < g.target && g.current + n >= g.target;
    g.current += n;
    setGoals([g], { id: 'demo', amount: n, user, reached });
    if (g.current >= g.target + 300) setTimeout(() => { g.current = 620; setGoals([g]); }, 4000);
  }, 2600);
} else {
  connect(msg => {
    if (msg.type === 'snapshot' || msg.type === 'config') { if (msg.config?.goals) setGoals(msg.config.goals.items); }
    else if (msg.type === 'goals') setGoals(msg.goals, msg.event);
  });
}
