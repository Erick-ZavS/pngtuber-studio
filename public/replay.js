// Repeticiones para OBS (fuente de navegador a pantalla completa, por encima del juego).
// El servidor mueve el juego en OBS; aquí se dibuja lo de encima con la misma curva y duración:
// el marco del directo en pequeño, la etiqueta «REPETICIÓN», viñeta, barras de cine y progreso.
// Opciones en la URL: ?demo=1 (simula el juego y la repetición en bucle, para ver cómo queda)
import { connect } from '/shared/client.js';
import { normalizeReplay } from '/shared/defaults.js';

const q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const stage = $('stage'), frame = $('frame');
const demo = q.get('demo') === '1';
document.documentElement.classList.toggle('demo', demo);
document.documentElement.classList.toggle('demo-bg', demo || q.get('bg') === '1');

let W = 1920, H = 1080;
function fit() {
  stage.style.width = `${W}px`; stage.style.height = `${H}px`;
  stage.style.transform = `scale(${Math.min(innerWidth / W, innerHeight / H) || 1})`;
}
addEventListener('resize', fit);
fit();

const setRect = (el, r) => Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
const nextFrame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
let settleTimer, cfg = normalizeReplay();

async function enter(m) {
  if (m.canvas) { W = m.canvas.w; H = m.canvas.h; fit(); }
  stage.style.setProperty('--ms', `${m.ms}ms`);
  // La etiqueta va en el lado contrario al directo en pequeño, para no taparlo.
  const right = String(m.corner || 'br').endsWith('l');
  $('badge').className = `badge ${right ? 'r' : 'l'}`;
  $('label').textContent = m.label || 'REPETICIÓN';
  $('reason').textContent = m.reason || '';
  frame.classList.toggle('b', String(m.corner || '').startsWith('b'));
  stage.classList.toggle('pip-t', String(m.corner || '').startsWith('t'));
  stage.classList.toggle('pip-b', String(m.corner || '').startsWith('b'));
  // Marco: aparece donde está el juego y viaja con él hasta la esquina.
  frame.style.transition = 'none';
  frame.classList.add('full');
  setRect(frame, m.from);
  if (demo) { $('demo-game').style.transition = 'none'; setRect($('demo-game'), m.from); }
  await nextFrame();
  frame.style.transition = '';
  if (demo) $('demo-game').style.transition = '';
  stage.classList.add('on');
  frame.classList.remove('full');
  setRect(frame, m.rect);
  if (demo) setRect($('demo-game'), m.rect);
  const sw = $('sweep'); sw.classList.remove('go'); void sw.offsetWidth; sw.classList.add('go');
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => stage.classList.add('settled'), m.ms);
  // progreso de la repetición
  const bar = $('bar');
  bar.style.transition = 'none'; bar.style.width = '0';
  await nextFrame();
  bar.style.transition = `width ${Math.max(0, m.durMs - m.ms)}ms linear`;
  bar.style.width = '100%';
}

function leave(m) {
  clearTimeout(settleTimer);
  stage.style.setProperty('--ms', `${m.ms}ms`);
  stage.classList.remove('settled');
  if (m.from) {
    setRect(frame, m.from);
    frame.classList.add('full');
    if (demo) setRect($('demo-game'), m.from);
  }
  stage.classList.remove('on');
}

function onMessage(m) {
  if ((m.type === 'snapshot' || m.type === 'config') && m.config?.replay) cfg = m.config.replay;
  if (demo || m.type !== 'replay') return;
  if (m.phase === 'in') enter(m);
  else if (m.phase === 'out') leave(m);
  else if (m.phase === 'done') stage.classList.remove('on', 'settled');
}
connect(onMessage);

// ---------------- demo (vista previa del panel) ----------------
// Calcula lo mismo que el servidor (src/replay.js) con un juego a pantalla completa.
if (demo) {
  const cycle = async () => {
    const c = cfg, pw = W * c.size, ph = (H * c.size), m = c.margin;
    const rect = { x: c.corner.endsWith('l') ? m : W - m - pw, y: c.corner.startsWith('t') ? m : H - m - ph, w: pw, h: ph };
    const from = { x: 0, y: 0, w: W, h: H };
    const dur = 5200;
    enter({ phase: 'in', ms: c.transitionMs, durMs: dur, from, rect, corner: c.corner, label: c.label, reason: 'Rampage · Anti Mage', canvas: { w: W, h: H } });
    setTimeout(() => leave({ phase: 'out', ms: c.transitionMs, from }), dur - c.transitionMs);
    setTimeout(cycle, dur + 1800);
  };
  setRect($('demo-game'), { x: 0, y: 0, w: W, h: H });
  setTimeout(cycle, 700);
}
