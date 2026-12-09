// Juegos para OBS (fuente de navegador de 1920x1080 con audio): peleas entre espectadores.
// El servidor manda la pelea entera (quién gana y cada golpe); aquí solo se dibuja.
// Opciones: ?demo=1 (fondo para probar) · ?pos=bl|bc|br · ?scale=1.2 · ?sound=0
import { connect } from '/shared/client.js';

const W = 1920, H = 1080;
const q = new URLSearchParams(location.search);
const stage = document.getElementById('stage');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
if (q.get('demo') === '1') document.documentElement.classList.add('demo-bg');

function fit() { stage.style.transform = `scale(${Math.min(innerWidth / W, innerHeight / H) || 1})`; }
addEventListener('resize', fit);
fit();

let cfg = { position: 'bc', scale: 1, sound: true };
const opt = () => ({
  position: /^b(l|c|r)$/.test(q.get('pos') || '') ? q.get('pos') : cfg.position,
  scale: Number(q.get('scale')) || cfg.scale || 1,
  sound: q.get('sound') === '0' ? false : cfg.sound !== false
});

// ---------------- sonidos (sintetizados, sin archivos) ----------------
let ac = null;
function sfx(kind) {
  if (!opt().sound) return;
  try {
    ac ||= new AudioContext();
    const t = ac.currentTime, out = ac.createGain();
    out.connect(ac.destination);
    const tone = (f0, f1, dur, type = 'sine', vol = 0.3, at = 0) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t + at); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + at + dur);
      g.gain.setValueAtTime(vol, t + at); g.gain.exponentialRampToValueAtTime(0.001, t + at + dur);
      o.connect(g); g.connect(out); o.start(t + at); o.stop(t + at + dur + 0.02);
    };
    const noise = (dur, vol, freq) => {
      const b = ac.createBuffer(1, Math.floor(ac.sampleRate * dur), ac.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2);
      const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      s.buffer = b; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol;
      s.connect(f); f.connect(g); g.connect(out); s.start(t);
    };
    if (kind === 'hit') { noise(0.14, 0.7, 1800); tone(160, 60, 0.16, 'sine', 0.5); }
    else if (kind === 'crit') { noise(0.25, 0.9, 2600); tone(220, 40, 0.3, 'triangle', 0.6); }
    else if (kind === 'whoosh') noise(0.18, 0.25, 900);
    else if (kind === 'beep') tone(660, 660, 0.12, 'square', 0.12);
    else if (kind === 'go') { tone(880, 880, 0.25, 'square', 0.14); tone(1320, 1320, 0.25, 'square', 0.08, 0.02); }
    else if (kind === 'ko') { tone(300, 60, 0.9, 'sawtooth', 0.22); noise(0.4, 0.5, 700); }
    else if (kind === 'win') [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.18, 'triangle', 0.2, i * 0.12));
  } catch { /* sin audio */ }
}

// ---------------- piezas ----------------
const face = (f, cls = 'pfp') => f.avatar
  ? `<img class="${cls}" style="--c:${esc(f.color)}" src="${esc(f.avatar)}" alt="" referrerpolicy="no-referrer" onerror="this.outerHTML='<div class=&quot;${cls}&quot; style=&quot;--c:${esc(f.color)}&quot;>${esc(f.name[0] || '?').toUpperCase()}</div>'">`
  : `<div class="${cls}" style="--c:${esc(f.color)}">${esc((f.name || '?')[0]).toUpperCase()}</div>`;

function fighterEl(f, side) {
  const el = document.createElement('div');
  el.className = `fighter ${side}`;
  el.style.setProperty('--c', f.color);
  el.innerHTML = `<div class="shadow"></div><div class="rig">
      <div class="part leg k"></div><div class="part arm k"></div><div class="part torso"></div><div class="part leg f"></div>
      <div class="head">${f.avatar ? `<img src="${esc(f.avatar)}" alt="" referrerpolicy="no-referrer">` : esc((f.name || '?')[0]).toUpperCase()}</div>
      <div class="part arm f"></div><div class="crown">👑</div></div>`;
  const img = el.querySelector('.head img');
  if (img) img.onerror = () => { img.parentElement.textContent = (f.name || '?')[0].toUpperCase(); };
  return el;
}

function pop(arena, cls, text, x, y, { dx = 0, dy = -70, dur = 900, rot = 0 } = {}) {
  const el = document.createElement('div');
  el.className = cls;
  el.textContent = text;
  el.style.left = `${x}px`; el.style.top = `${y}px`;
  arena.appendChild(el);
  el.animate([
    { transform: `translate(-50%, -50%) scale(.2) rotate(${rot}deg)`, opacity: 0 },
    { transform: `translate(-50%, -50%) scale(1.15) rotate(${rot}deg)`, opacity: 1, offset: 0.2 },
    { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1) rotate(${rot}deg)`, opacity: 0 }
  ], { duration: dur, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove());
}
function star(arena, x, y, big) {
  const el = document.createElement('div');
  el.className = 'star';
  el.style.left = `${x}px`; el.style.top = `${y}px`;
  arena.appendChild(el);
  el.animate([{ transform: 'scale(.2) rotate(0deg)', opacity: 1 }, { transform: `scale(${big ? 1.8 : 1.2}) rotate(40deg)`, opacity: 0 }], { duration: 380, easing: 'ease-out', fill: 'forwards' })
    .finished.then(() => el.remove(), () => el.remove());
}

// ---------------- pelea ----------------
const AH = 470, AX = { a: 250, b: 510 }, HEAD_Y = AH - 30 - 175;
let current = null;

function play(f) {
  current?.cleanup(true);
  const o = opt();
  const arena = document.createElement('div');
  arena.className = `arena p-${o.position}`;
  arena.style.setProperty('--sc', o.scale);
  stage.appendChild(arena);
  const timers = [];
  const at = (ms, fn) => timers.push(setTimeout(fn, ms));
  const state = { arena, ended: false };
  current = state;
  state.cleanup = (now) => {
    timers.forEach(clearTimeout);
    if (now) { arena.remove(); return; }
    arena.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(30px)' }], { duration: 600, fill: 'forwards' }).finished.then(() => arena.remove(), () => arena.remove());
    if (current === state) current = null;
  };

  // 1. presentación: quién contra quién
  const intro = document.createElement('div');
  intro.className = 'intro';
  intro.innerHTML = `<div class="who a">${face(f.a)}<span>${esc(f.a.name)}</span></div><div class="vs">VS</div><div class="who b">${face(f.b)}<span>${esc(f.b.name)}</span></div>`;
  arena.appendChild(intro);
  intro.animate([{ transform: 'translateY(60px) scale(.8)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 500, easing: 'cubic-bezier(.3,1.5,.5,1)' });
  sfx('whoosh');

  // los muñequitos entran corriendo desde los lados
  const el = { a: fighterEl(f.a, 'a'), b: fighterEl(f.b, 'b') };
  for (const s of ['a', 'b']) { el[s].style.left = `${AX[s]}px`; el[s].style.opacity = '0'; arena.appendChild(el[s]); }
  at(900, () => {
    for (const s of ['a', 'b']) {
      el[s].style.opacity = '1';
      el[s].animate([{ translate: `${s === 'a' ? -420 : 420}px 0` }, { translate: '0 0' }], { duration: 800, easing: 'cubic-bezier(.2,.9,.3,1.1)' });
    }
  });
  // 2. cuenta atrás 3-2-1
  const count = document.createElement('div');
  count.className = 'count';
  const step = (n, ms) => at(ms, () => {
    count.textContent = n; count.className = `count${n === '¡PELEA!' ? ' go' : ''}`;
    if (!count.isConnected) arena.appendChild(count);
    count.animate([{ transform: 'scale(2.2)', opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: 0.25 }, { transform: 'scale(.9)', opacity: 1, offset: 0.75 }, { transform: 'scale(.6)', opacity: 0 }], { duration: 950, fill: 'forwards' });
    sfx(n === '¡PELEA!' ? 'go' : 'beep');
  });
  step('3', f.introMs - 3000); step('2', f.introMs - 2000); step('1', f.introMs - 1000); step('¡PELEA!', f.introMs);
  // la presentación se convierte en las barras de vida
  const hud = document.createElement('div');
  hud.className = 'hud';
  hud.innerHTML = `<div class="bar a"><div class="nm">${esc(f.a.name)}</div><div class="hp"><i></i></div></div><div class="bar b"><div class="nm">${esc(f.b.name)}</div><div class="hp"><i></i></div></div>`;
  at(f.introMs - 300, () => {
    intro.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-30px) scale(.9)' }], { duration: 300, fill: 'forwards' }).finished.then(() => intro.remove(), () => intro.remove());
    arena.appendChild(hud);
    hud.animate([{ opacity: 0, transform: 'translateY(-20px)' }, { opacity: 1, transform: 'none' }], { duration: 400 });
  });
  const setHp = hp => {
    for (const s of ['a', 'b']) {
      const i = hud.querySelector(`.bar.${s} i`);
      i.style.width = `${Math.max(0, hp[s])}%`;
      i.classList.toggle('low', hp[s] <= 30);
    }
  };

  // 3. los golpes
  f.script.forEach((s, i) => at(f.introMs + 250 + i * f.stepMs, () => attack(s)));
  function attack(s) {
    const atk = s.by, def = atk === 'a' ? 'b' : 'a', dir = atk === 'a' ? 1 : -1;
    const A = el[atk], D = el[def], dash = dir * (AX.b - AX.a - 130);
    const dur = Math.min(900, f.stepMs - 40);
    sfx('whoosh');
    A.animate([{ translate: '0 0' }, { translate: `${dash}px 0`, offset: 0.3 }, { translate: `${dash}px 0`, offset: 0.65 }, { translate: '0 0' }], { duration: dur, easing: 'ease-in-out' });
    const rig = A.querySelector('.rig');
    if (s.move === 'kick') A.querySelector('.leg.f').animate([{ rotate: '-6deg' }, { rotate: '-6deg', offset: 0.28 }, { rotate: '-98deg', offset: 0.42 }, { rotate: '-98deg', offset: 0.55 }, { rotate: '-6deg' }], { duration: dur });
    else if (s.move === 'special') {
      rig.animate([{ translate: '0 0', rotate: '0deg' }, { translate: '0 -110px', rotate: `${-360}deg`, offset: 0.35 }, { translate: '0 0', rotate: `${-360}deg`, offset: 0.48 }, { translate: '0 0', rotate: `${-360}deg` }], { duration: dur, easing: 'ease-out' });
      A.querySelector('.arm.f').animate([{ rotate: '-18deg' }, { rotate: '-160deg', offset: 0.35 }, { rotate: '-80deg', offset: 0.48 }, { rotate: '-18deg' }], { duration: dur });
    } else A.querySelector('.arm.f').animate([{ rotate: '-18deg' }, { rotate: '-18deg', offset: 0.3 }, { rotate: '-104deg', offset: 0.42 }, { rotate: '-104deg', offset: 0.55 }, { rotate: '-18deg' }], { duration: dur });

    const hitAt = dur * (s.move === 'special' ? 0.48 : 0.42);
    at(hitAt, () => {
      const cx = AX[def] - dir * 55, cy = s.move === 'kick' ? HEAD_Y + 110 : HEAD_Y + 50;
      if (s.move === 'miss') {
        D.animate([{ translate: '0 0' }, { translate: `${dir * 60}px -40px`, offset: 0.4 }, { translate: '0 0' }], { duration: 500, easing: 'ease-out' });
        pop(arena, 'pow', '¡FALLÓ!', AX[def], HEAD_Y - 30, { dy: -50, dur: 900 });
        return;
      }
      sfx(s.crit ? 'crit' : 'hit');
      star(arena, cx, cy, s.crit);
      pop(arena, `pow${s.crit ? ' crit' : ''}`, s.ko ? '¡ZASCA!' : pick(s.crit ? ['¡CRÍTICO!', '¡BOOM!'] : s.move === 'kick' ? ['¡PATADA!', '¡ZAS!'] : ['¡POW!', '¡PAF!', '¡PUM!']), cx, cy - 70, { dy: -60, rot: dir * -8 });
      pop(arena, 'dmg', `-${s.dmg}`, AX[def] + dir * 30, HEAD_Y - 10, { dx: dir * 40, dy: -80, dur: 1000 });
      D.classList.add('hurt');
      setTimeout(() => D.classList.remove('hurt'), 160);
      if (!s.ko) D.animate([{ translate: '0 0', rotate: '0deg' }, { translate: `${dir * 34}px 0`, rotate: `${dir * 10}deg`, offset: 0.3 }, { translate: '0 0', rotate: '0deg' }], { duration: 420, easing: 'ease-out' });
      if (s.crit) { arena.classList.remove('shake'); void arena.offsetWidth; arena.classList.add('shake'); }
      setHp(s.hp);
      if (s.ko) knockout(def, dir);
    });
  }

  // 4. K.O. y ganador
  function knockout(loser, dir) {
    const winner = loser === 'a' ? 'b' : 'a';
    const L = el[loser], Wn = el[winner];
    L.classList.add('ko');
    L.querySelector('.rig').style.animation = 'none';
    L.animate([{ translate: '0 0', rotate: '0deg' }, { translate: `${dir * 90}px -60px`, rotate: `${dir * 40}deg`, offset: 0.35 }, { translate: `${dir * 140}px 0`, rotate: `${dir * 88}deg` }], { duration: 700, easing: 'ease-in', fill: 'forwards' });
    at(250, () => { sfx('ko'); });
    const ko = document.createElement('div');
    ko.className = 'ko-txt'; ko.textContent = 'K.O.';
    at(350, () => {
      arena.appendChild(ko);
      ko.animate([{ transform: 'scale(3)', opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: 0.3 }, { transform: 'scale(1)', opacity: 1, offset: 0.8 }, { transform: 'scale(.8)', opacity: 0 }], { duration: 1300, fill: 'forwards' });
    });
    at(1100, () => {
      Wn.classList.add('win');
      sfx('win');
      Wn.animate([{ translate: '0 0' }, { translate: '0 -70px', offset: 0.25 }, { translate: '0 0', offset: 0.5 }, { translate: '0 -50px', offset: 0.75 }, { translate: '0 0' }], { duration: 1100, easing: 'ease-in-out' });
      const b = document.createElement('div');
      b.className = 'banner';
      b.textContent = `🏆 ¡Gana ${f[winner].name}!`;
      arena.appendChild(b);
      b.animate([{ transform: 'translateY(30px) scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 500, easing: 'cubic-bezier(.3,1.6,.5,1)' });
      for (let i = 0; i < 10; i++) pop(arena, 'pow', pick(['🎉', '✨', '⭐']), AX[winner] + (Math.random() - 0.5) * 200, HEAD_Y + Math.random() * 80, { dx: (Math.random() - 0.5) * 160, dy: -120 - Math.random() * 80, dur: 1400 });
    });
  }
  // por si no llega el final (servidor reiniciado): se recoge solo
  at(f.introMs + f.script.length * f.stepMs + f.koMs + 8000, () => state.cleanup());
  state.f = f;
  return state;
}
const pick = list => list[Math.floor(Math.random() * list.length)];

// 5. ranking al terminar
function ranking(state, list, sec) {
  if (!state || state.ended) return;
  state.ended = true;
  if (!sec || !list?.length) { setTimeout(() => state.cleanup(), 800); return; }
  const arena = state.arena;
  arena.querySelectorAll('.hud, .banner, .ko-txt').forEach(e => e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' }));
  arena.querySelectorAll('.fighter').forEach(e => e.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(20px)' }], { duration: 400, fill: 'forwards' }));
  const r = document.createElement('div');
  r.className = 'rank';
  const medal = i => ['🥇', '🥈', '🥉'][i] || `${i + 1}`;
  r.innerHTML = `<h3>🏆 Ranking de peleas</h3>${list.map((u, i) => `<div class="row"><span class="pos">${medal(i)}</span>${face({ ...u, color: '#7c6cff' })}<span class="nm">${esc(u.name)}</span><span class="wl"><b>${u.wins}</b> V · ${u.fights} P</span></div>`).join('')}`;
  setTimeout(() => {
    arena.appendChild(r);
    r.animate([{ opacity: 0, transform: 'translateY(40px) scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 500, easing: 'cubic-bezier(.3,1.4,.5,1)' });
    [...r.querySelectorAll('.row')].forEach((row, i) => row.animate([{ opacity: 0, transform: 'translateX(-30px)' }, { opacity: 1, transform: 'none' }], { duration: 400, delay: 200 + i * 110, fill: 'backwards' }));
  }, 350);
  setTimeout(() => state.cleanup(), sec * 1000 + 400);
}

connect(msg => {
  if (msg.config?.games?.fight) cfg = msg.config.games.fight;
  if (msg.type === 'fight') play(msg.fight);
  else if (msg.type === 'fightEnd' && current?.f?.id === msg.id) ranking(current, msg.ranking, msg.rankingSec);
});
