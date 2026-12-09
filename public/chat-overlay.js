// Pantalla de moderadores para OBS (fuente de navegador de 1920x1080):
// textos y stickers que colocan el streamer y sus moderadores (con enlace privado), y rachas de emotes del chat.
// El chat normal no puede escribir aquí.
import { connect } from '/shared/client.js';
import { runEffect } from '/shared/alert-fx.js';

const W = 1920, H = 1080;
const stage = document.getElementById('stage');
const q = new URLSearchParams(location.search);
const only = q.get('show') ? new Set(q.get('show').split(',')) : null; // ?show=board,streak

function fit() {
  const s = Math.min(innerWidth / W, innerHeight / H) || 1;
  stage.style.transform = `scale(${s})`;
}
addEventListener('resize', fit);
fit();

// ---------------- pizarra ----------------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shown = new Map(); // id -> elemento

function itemHtml(it) {
  if (it.kind === 'sticker') return `<img src="${esc(it.url)}" alt="" style="width:${it.size}px">`;
  const body = it.parts.map(p => (p.t === 'emote' ? `<img src="${esc(p.url)}" alt="">` : esc(p.v))).join('');
  return `<div class="bd-text${it.bg ? ' bg' : ''}" style="font-size:${it.size}px;color:${it.color};font-family:'${esc(it.font)}';${it.bg ? `background:${it.bg}` : ''}">${body}</div>`;
}
const place = it => `translate(${it.x}px, ${it.y}px) translate(-50%, -50%) rotate(${it.rot}deg)`;

function renderBoard(items) {
  if (only && !only.has('board')) return;
  const keep = new Set(items.map(i => i.id));
  for (const [id, el] of shown) {
    if (keep.has(id)) continue;
    shown.delete(id);
    const a = el.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.6 }], { duration: 400, easing: 'cubic-bezier(.55,0,.75,.2)', fill: 'forwards' });
    const done = () => el.remove();
    a.finished.then(done, done);
    setTimeout(done, 700);
  }
  for (const it of items) {
    let el = shown.get(it.id);
    const html = itemHtml(it);
    if (!el) {
      el = document.createElement('div');
      el.className = `bd-item bd-${it.kind}`;
      el.style.transform = place(it);
      el.innerHTML = html;
      el.dataset.html = html;
      shown.set(it.id, el);
      stage.appendChild(el);
      el.animate([
        { opacity: 0, scale: 0.3, rotate: '-12deg' },
        { opacity: 1, scale: 1.12, rotate: '4deg', offset: 0.6 },
        { opacity: 1, scale: 1, rotate: '0deg' }
      ], { duration: 600, easing: 'cubic-bezier(.34,1.56,.64,1)' });
    } else {
      if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
      el.style.transform = place(it);
    }
    el.style.zIndex = it.z;
  }
}

// ---------------- rachas ----------------
let streakEl = null, streakTimer = null, streakCfg = { position: 'mr', scale: 1 };
// Hacia dónde entra y sale según el lado de la pantalla.
const streakDir = () => {
  const p = /^(t|m|b)(l|c|r)$/.test(q.get('streak') || '') ? q.get('streak') : streakCfg.position || 'mr';
  return { p, dx: p[1] === 'l' ? -1 : p[1] === 'r' ? 1 : 0, dy: p[1] === 'c' ? (p[0] === 'b' ? 1 : -1) : 0 };
};
const off = (d, k) => `translate(${d.dx * k}px, ${d.dy * k}px)`;
function streak(item) {
  clearTimeout(streakTimer);
  if (!streakEl || streakEl.dataset.name !== item.name) {
    streakEl?.remove();
    streakEl = document.createElement('div');
    const d = streakDir();
    streakEl.className = `co-streak r-${d.p[0]} c-${d.p[1]}`;
    streakEl.style.setProperty('--sk-scale', String(streakCfg.scale || 1));
    streakEl.dataset.name = item.name;
    streakEl.innerHTML = '<span class="ring"></span><img alt=""><div class="num"><span class="x"></span><span class="lbl">Racha</span></div>';
    streakEl.querySelector('img').src = item.url;
    stage.appendChild(streakEl);
    streakEl.animate([{ opacity: 0, transform: off(d, 200) }, { opacity: 1, transform: 'none' }], { duration: 600, easing: 'cubic-bezier(.16,1,.3,1)' });
  }
  streakEl.querySelector('.x').textContent = `x${item.count}`;
  const hot = item.count >= 10;
  streakEl.classList.toggle('hot', hot);
  streakEl.style.setProperty('--glow-solid', hot ? '#ff5a5a' : item.count >= 6 ? '#ff9f1c' : '#ffd23f');
  streakEl.style.setProperty('--glow', hot ? 'rgba(255,90,90,.7)' : 'rgba(255,210,63,.6)');
  streakEl.classList.remove('bump');
  void streakEl.offsetWidth;
  streakEl.classList.add('bump');
  runEffect(stage, 'sparkles', { box: { x: W - 520, y: H / 2 - 120, w: 470, h: 240 }, colors: ['#ffd23f', '#ffffff'], intensity: Math.min(2, 0.4 + item.count / 10), duration: 700 });
  // Si nadie sigue la racha en un buen rato, se esconde sola.
  streakTimer = setTimeout(() => endStreak({ count: item.count }), 60000);
}

function endStreak(item) {
  clearTimeout(streakTimer);
  const el = streakEl;
  streakEl = null;
  if (!el) return;
  if (item.count >= 8) {
    const r = el.getBoundingClientRect(), s = stage.getBoundingClientRect(), k = W / (s.width || W);
    runEffect(stage, 'confetti', { box: { x: (r.left - s.left) * k, y: (r.top - s.top) * k, w: r.width * k, h: r.height * k }, colors: ['#ffd23f', '#ff7ab6'], intensity: 0.8, duration: 1500 });
  }
  const d = streakDir();
  el.querySelector('.lbl').textContent = '¡Racha!';
  const a = el.animate([
    { opacity: 1, transform: 'scale(1)' },
    { opacity: 1, transform: 'scale(1.15)', offset: 0.3 },
    { opacity: 0, transform: `${off(d, 120)} scale(.9)` }
  ], { duration: 1400, delay: 600, easing: 'ease-in', fill: 'forwards' });
  const done = () => el.remove();
  a.finished.then(done, done);
  setTimeout(done, 2500);
}

connect(msg => {
  if (msg.config?.chat?.streak) streakCfg = msg.config.chat.streak; // snapshot y config
  if (msg.type === 'snapshot') renderBoard(msg.board || []);
  else if (msg.type === 'board') renderBoard(msg.items);
  else if (msg.type === 'chatOverlay') {
    if (only && !only.has('streak')) return;
    if (msg.item.kind === 'streak') streak(msg.item);
    else if (msg.item.kind === 'streakEnd') endStreak(msg.item);
  }
});
