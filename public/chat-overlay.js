// Chat en pantalla para OBS (fuente de navegador de 1920x1080):
// stickers y emotes que pone el chat, globos de texto (!decir) y rachas de emotes.
import { connect } from '/shared/client.js';
import { runEffect } from '/shared/alert-fx.js';

const W = 1920, H = 1080;
const stage = document.getElementById('stage');
const q = new URLSearchParams(location.search);
const only = q.get('show') ? new Set(q.get('show').split(',')) : null; // ?show=sticker,text,streak

function fit() {
  const s = Math.min(innerWidth / W, innerHeight / H) || 1;
  stage.style.transform = `scale(${s})`;
}
addEventListener('resize', fit);
fit();

const rand = (a, b) => a + Math.random() * (b - a);
const live = { sticker: [], text: [] };

// Zona de la pantalla para cada posición pedida en el chat.
function spot(place, w, h) {
  const m = 40;
  const zones = {
    top: [m, W - w - m, m, H * 0.3 - h / 2],
    bottom: [m, W - w - m, H * 0.7 - h / 2, H - h - m],
    left: [m, W * 0.3 - w / 2, m, H - h - m],
    right: [W * 0.7 - w / 2, W - w - m, m, H - h - m],
    center: [W / 2 - w / 2 - 120, W / 2 - w / 2 + 120, H / 2 - h / 2 - 80, H / 2 - h / 2 + 80],
    random: [m, W - w - m, m, H - h - m]
  };
  const [x1, x2, y1, y2] = zones[place] || zones.random;
  // Probar varias posiciones y quedarse con la que menos se solapa con lo que ya hay.
  let best = null, bestScore = Infinity;
  for (let i = 0; i < 12; i++) {
    const x = rand(x1, Math.max(x1, x2)), y = rand(y1, Math.max(y1, y2));
    let score = 0;
    // La zona de la racha (derecha, al centro) cuenta como ocupada mientras se ve.
    const busy = streakEl ? [...live.sticker, ...live.text, { x: W - 600, y: H / 2 - 170, w: 600, h: 340 }] : [...live.sticker, ...live.text];
    for (const o of busy) {
      const dx = Math.max(0, Math.min(x + w, o.x + o.w) - Math.max(x, o.x)), dy = Math.max(0, Math.min(y + h, o.y + o.h) - Math.max(y, o.y));
      score += dx * dy;
    }
    if (score < bestScore) { best = { x, y }; bestScore = score; }
  }
  return best;
}

function remove(kind, entry, out) {
  const i = live[kind].indexOf(entry);
  if (i < 0) return;
  live[kind].splice(i, 1);
  const a = entry.el.animate(out, { duration: 450, easing: 'cubic-bezier(.55,0,.75,.2)', fill: 'forwards' });
  const done = () => entry.el.remove();
  a.finished.then(done, done);
  setTimeout(done, 700);
}

function addEntry(kind, el, item, w, h) {
  const p = spot(item.place, w, h);
  Object.assign(el.style, { left: `${p.x}px`, top: `${p.y}px` });
  stage.appendChild(el);
  const entry = { el, x: p.x, y: p.y, w, h };
  live[kind].push(entry);
  while (live[kind].length > (item.max || 6)) remove(kind, live[kind][0], [{ opacity: 1 }, { opacity: 0, transform: 'scale(.8)' }]);
  setTimeout(() => remove(kind, entry, kind === 'sticker'
    ? [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.3) rotate(25deg)' }]
    : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-30px)', filter: 'blur(6px)' }]), item.duration * 1000);
  return entry;
}

function sticker(item) {
  const el = document.createElement('div');
  el.className = 'co-sticker';
  const img = document.createElement('img');
  img.src = item.url;
  img.alt = '';
  img.style.width = img.style.height = `${item.size}px`;
  const who = document.createElement('span');
  who.className = 'who';
  who.textContent = item.user;
  el.append(img, who);
  addEntry('sticker', el, item, item.size, item.size + 36);
  el.animate([
    { opacity: 0, transform: 'scale(.2) rotate(-30deg)' },
    { opacity: 1, transform: 'scale(1.15) rotate(6deg)', offset: 0.6 },
    { opacity: 1, transform: 'scale(1) rotate(0)' }
  ], { duration: 650, easing: 'cubic-bezier(.34,1.56,.64,1)' });
}

function bubble(item) {
  const el = document.createElement('div');
  el.className = 'co-text';
  el.style.setProperty('--c', item.color || '#9b8cff');
  const who = document.createElement('div');
  who.className = 'who';
  who.textContent = item.user;
  const plat = document.createElement('i');
  plat.textContent = item.platform === 'kick' ? 'Kick' : 'Twitch';
  who.appendChild(plat);
  const msg = document.createElement('div');
  msg.className = 'msg';
  for (const p of item.parts) {
    if (p.t === 'emote') {
      const img = document.createElement('img');
      img.src = p.url;
      img.alt = p.name;
      msg.appendChild(img);
    } else msg.appendChild(document.createTextNode(p.v));
  }
  el.append(who, msg);
  stage.appendChild(el);
  const w = Math.min(620, el.offsetWidth || 400), h = el.offsetHeight || 120;
  el.remove();
  addEntry('text', el, { ...item, place: item.place || 'random' }, w, h);
  el.animate([
    { opacity: 0, transform: 'translateY(30px) scale(.9)', filter: 'blur(6px)' },
    { opacity: 1, transform: 'none', filter: 'blur(0)' }
  ], { duration: 600, easing: 'cubic-bezier(.16,1,.3,1)' });
}

// ---------------- rachas ----------------
let streakEl = null, streakTimer = null;
function streak(item) {
  clearTimeout(streakTimer);
  if (!streakEl || streakEl.dataset.name !== item.name) {
    streakEl?.remove();
    streakEl = document.createElement('div');
    streakEl.className = 'co-streak';
    streakEl.dataset.name = item.name;
    streakEl.innerHTML = '<span class="ring"></span><img alt=""><div class="num"><span class="x"></span><span class="lbl">Racha</span></div>';
    streakEl.querySelector('img').src = item.url;
    stage.appendChild(streakEl);
    streakEl.animate([{ opacity: 0, transform: 'translate(200px, -50%)' }, { opacity: 1, transform: 'translate(0, -50%)' }], { duration: 600, easing: 'cubic-bezier(.16,1,.3,1)' });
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
  if (item.count >= 8) runEffect(stage, 'confetti', { box: { x: W - 520, y: H / 2 - 120, w: 470, h: 240 }, colors: ['#ffd23f', '#ff7ab6'], intensity: 0.8, duration: 1500 });
  el.querySelector('.lbl').textContent = '¡Racha!';
  const a = el.animate([
    { opacity: 1, transform: 'translate(0, -50%) scale(1)' },
    { opacity: 1, transform: 'translate(0, -50%) scale(1.15)', offset: 0.3 },
    { opacity: 0, transform: 'translate(120px, -50%) scale(.9)' }
  ], { duration: 1400, delay: 600, easing: 'ease-in', fill: 'forwards' });
  const done = () => el.remove();
  a.finished.then(done, done);
  setTimeout(done, 2500);
}

connect(msg => {
  if (msg.type !== 'chatOverlay') return;
  const item = msg.item;
  const kind = item.kind === 'streakEnd' ? 'streak' : item.kind;
  if (only && !only.has(kind)) return;
  if (item.kind === 'sticker') sticker(item);
  else if (item.kind === 'text') bubble(item);
  else if (item.kind === 'streak') streak(item);
  else if (item.kind === 'streakEnd') endStreak(item);
});
