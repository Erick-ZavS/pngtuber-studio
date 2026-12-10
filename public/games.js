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
    else if (kind === 'boom') { noise(0.9, 1, 500); tone(120, 30, 0.8, 'sawtooth', 0.4); }
    else if (kind === 'ding') { tone(1760, 1760, 0.5, 'sine', 0.25); tone(2640, 2640, 0.4, 'sine', 0.12, 0.05); }
    else if (kind === 'boing') { tone(180, 520, 0.18, 'sine', 0.35); tone(520, 160, 0.25, 'sine', 0.3, 0.18); }
    else if (kind === 'throw') noise(0.3, 0.2, 1400);
    else if (kind === 'fall') { tone(1400, 200, 0.6, 'sine', 0.18); }
    else if (kind === 'squish') { noise(0.2, 0.6, 600); tone(90, 40, 0.3, 'sine', 0.5); }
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
  intro.innerHTML = `<div class="who a">${face(f.a)}<span>${esc(f.a.name)}</span></div><div class="vs">VS</div><div class="who b">${face(f.b)}<span>${esc(f.b.name)}</span></div>`
    + (f.theme ? `<div class="mode">${esc(f.theme.icon)} ${esc(f.theme.name)}</div>` : '');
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
  const ground = AH - 30;
  // Algo que vuela por la arena (arma lanzada, cosa que cae del cielo…).
  function fly(e, frames, ms, size = 64) {
    const el = document.createElement('div');
    el.className = 'proj';
    el.style.fontSize = `${size}px`;
    el.textContent = e;
    arena.appendChild(el);
    const a = el.animate(frames, { duration: ms, fill: 'forwards' });
    return { el, done: a.finished.then(() => el, () => el) };
  }
  function weaponIn(A, e) {
    const arm = A.querySelector('.arm.f');
    arm.querySelector('.wpn')?.remove();
    const w = document.createElement('span');
    w.className = 'wpn'; w.textContent = e;
    arm.appendChild(w);
    return w;
  }
  // Sangre de dibujo animado (opcional): gotas que saltan y una mancha en el suelo.
  function blood(x, y, n, big) {
    if (!f.blood) return;
    for (let i = 0; i < n; i++) {
      const d = document.createElement('div');
      d.className = 'drop';
      const sz = (big ? 10 : 6) + Math.random() * (big ? 14 : 9);
      Object.assign(d.style, { left: `${x}px`, top: `${y}px`, width: `${sz}px`, height: `${sz * 1.2}px` });
      arena.appendChild(d);
      const dx = (Math.random() - 0.5) * (big ? 340 : 200), up = 60 + Math.random() * (big ? 160 : 90), fall = ground - y + Math.random() * 10;
      d.animate([{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${dx * 0.5}px, ${-up}px) scale(1)`, offset: 0.35 }, { transform: `translate(${dx}px, ${fall}px) scale(.8)` }],
        { duration: 650 + Math.random() * 350, easing: 'cubic-bezier(.3,.6,.6,1)', fill: 'forwards' }).finished.then(() => {
        d.remove();
        if (Math.random() < 0.6) stain(x + dx, sz * 2.6);
      }, () => d.remove());
    }
  }
  function stain(x, w) {
    const st = document.createElement('div');
    st.className = 'stain';
    Object.assign(st.style, { left: `${x}px`, top: `${ground - 4}px`, width: `${w}px`, height: `${w * 0.32}px` });
    arena.prepend(st);
  }
  function quip(text, side) {
    const q = document.createElement('div');
    q.className = `quip ${side}`;
    q.textContent = text;
    q.style.left = `${AX[side]}px`;
    arena.appendChild(q);
    q.animate([{ opacity: 0, transform: 'translate(-50%, 10px) scale(.7)' }, { opacity: 1, transform: 'translate(-50%, 0) scale(1)', offset: 0.15 }, { opacity: 1, transform: 'translate(-50%, 0) scale(1)', offset: 0.85 }, { opacity: 0, transform: 'translate(-50%, -10px) scale(.9)' }],
      { duration: 1500, fill: 'forwards' }).finished.then(() => q.remove(), () => q.remove());
  }
  const armSwing = (A, frames, dur) => A.querySelector('.arm.f').animate(frames.map(r => ({ rotate: `${r}deg` })), { duration: dur, easing: 'ease-in-out' });

  function attack(s) {
    const atk = s.by, def = atk === 'a' ? 'b' : 'a', dir = atk === 'a' ? 1 : -1;
    const A = el[atk], D = el[def], dash = dir * (AX.b - AX.a - 130);
    const dur = Math.min(900, f.stepMs - 40);
    const melee = ['punch', 'kick', 'special', 'melee', 'miss'].includes(s.move);
    let hitAt = dur * 0.42;
    if (melee) {
      sfx('whoosh');
      A.animate([{ translate: '0 0' }, { translate: `${dash}px 0`, offset: 0.3 }, { translate: `${dash}px 0`, offset: 0.65 }, { translate: '0 0' }], { duration: dur, easing: 'ease-in-out' });
    }
    const rig = A.querySelector('.rig');
    if (s.move === 'kick') A.querySelector('.leg.f').animate([{ rotate: '-6deg' }, { rotate: '-6deg', offset: 0.28 }, { rotate: '-98deg', offset: 0.42 }, { rotate: '-98deg', offset: 0.55 }, { rotate: '-6deg' }], { duration: dur });
    else if (s.move === 'special') {
      rig.animate([{ translate: '0 0', rotate: '0deg' }, { translate: '0 -110px', rotate: `${-360}deg`, offset: 0.35 }, { translate: '0 0', rotate: `${-360}deg`, offset: 0.48 }, { translate: '0 0', rotate: `${-360}deg` }], { duration: dur, easing: 'ease-out' });
      A.querySelector('.arm.f').animate([{ rotate: '-18deg' }, { rotate: '-160deg', offset: 0.35 }, { rotate: '-80deg', offset: 0.48 }, { rotate: '-18deg' }], { duration: dur });
      hitAt = dur * 0.48;
    } else if (s.move === 'melee' && s.weapon) {
      const w = weaponIn(A, s.weapon.e);
      armSwing(A, [-18, -40, -205, -75, -75, -18], dur);
      setTimeout(() => w.remove(), dur);
      hitAt = dur * 0.46;
    } else if (s.move === 'self' && s.weapon) {
      // Autogol: se pega con su propia arma
      const w = weaponIn(A, s.weapon.e);
      A.querySelector('.arm.f').animate([{ rotate: '-18deg' }, { rotate: '-200deg', offset: 0.35 }, { rotate: '-330deg', offset: 0.5 }, { rotate: '-330deg', offset: 0.65 }, { rotate: '-18deg' }], { duration: dur });
      setTimeout(() => w.remove(), dur);
      at(dur * 0.5, () => {
        sfx('hit');
        A.classList.add('hurt'); setTimeout(() => A.classList.remove('hurt'), 160);
        A.animate([{ rotate: '0deg' }, { rotate: `${-dir * 14}deg`, offset: 0.3 }, { rotate: `${dir * 8}deg`, offset: 0.6 }, { rotate: '0deg' }], { duration: 500 });
        star(arena, AX[atk], HEAD_Y + 40, false);
        pop(arena, 'pow crit', '¡AUTOGOL!', AX[atk], HEAD_Y - 30, { dy: -60, rot: dir * 6 });
        at(300, () => pop(arena, 'pow small', pick(['JAJAJA', 'XD', 'jajaj', '¿Qué haces?']), AX[def], HEAD_Y - 10, { dy: -40, dur: 1000 }));
      });
      return;
    } else if (s.move === 'throw' && s.weapon) {
      sfx('throw');
      armSwing(A, [-18, 40, -150, -60, -18], dur * 0.7);
      const x0 = AX[atk] + dir * 40, y0 = HEAD_Y + 90, x1 = AX[def] - dir * 10, y1 = HEAD_Y + 45;
      const { el: p } = fly(s.weapon.e, [
        { transform: `translate(${x0}px, ${y0}px) translate(-50%,-50%) rotate(0deg)`, opacity: 0 },
        { transform: `translate(${(x0 + x1) / 2}px, ${y0 - 150}px) translate(-50%,-50%) rotate(${dir * 360}deg)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${x1}px, ${y1}px) translate(-50%,-50%) rotate(${dir * 720}deg)`, opacity: 1 }
      ], dur * 0.4);
      setTimeout(() => p.animate([{ opacity: 1 }, { opacity: 0, transform: `translate(${x1 - dir * 60}px, ${ground - 20}px) translate(-50%,-50%) rotate(${dir * 900}deg)` }], { duration: 500, fill: 'forwards' }).finished.then(() => p.remove(), () => p.remove()), dur * 0.62);
      hitAt = dur * 0.62;
    } else if (s.move === 'sky' && s.weapon) {
      // Invoca algo que cae del cielo sobre el otro
      for (const arm of A.querySelectorAll('.arm')) arm.animate([{ rotate: '-18deg' }, { rotate: '-170deg', offset: 0.25 }, { rotate: '-170deg', offset: 0.7 }, { rotate: '-18deg' }], { duration: dur });
      pop(arena, 'pow small', '✨', AX[atk], HEAD_Y - 40, { dy: -90, dur: 700 });
      const x = AX[def], y1 = HEAD_Y + 10;
      const { el: p } = fly(s.weapon.e, [
        { transform: `translate(${x}px, -260px) translate(-50%,-50%) rotate(${dir * 20}deg)` },
        { transform: `translate(${x}px, ${y1}px) translate(-50%,-50%) rotate(0deg)` }
      ], dur * 0.35, 120);
      p.style.opacity = '0';
      at(dur * 0.22, () => { p.style.opacity = '1'; sfx('fall'); });
      hitAt = dur * 0.6;
      at(hitAt + 60, () => p.animate([{ transform: `translate(${x}px, ${y1}px) translate(-50%,-50%)`, opacity: 1 }, { transform: `translate(${x + dir * 120}px, ${y1 - 80}px) translate(-50%,-50%) rotate(${dir * 60}deg)`, opacity: 0 }], { duration: 520, fill: 'forwards' }).finished.then(() => p.remove(), () => p.remove()));
      p.getAnimations()[0].pause();
      at(dur * 0.22, () => p.getAnimations()[0]?.play());
    } else if (s.move === 'trip') {
      // Cáscara de plátano: el otro resbala
      armSwing(A, [-18, 30, -60, -18], dur * 0.5);
      const x1 = AX[def] - dir * 30;
      const { el: p } = fly('🍌', [
        { transform: `translate(${AX[atk] + dir * 40}px, ${HEAD_Y + 100}px) translate(-50%,-50%) rotate(0deg)` },
        { transform: `translate(${(AX[atk] + x1) / 2}px, ${HEAD_Y}px) translate(-50%,-50%) rotate(${dir * 300}deg)`, offset: 0.5 },
        { transform: `translate(${x1}px, ${ground - 18}px) translate(-50%,-50%) rotate(${dir * 540}deg)` }
      ], dur * 0.4, 46);
      at(dur * 0.5, () => { D.animate([{ rotate: '0deg', translate: '0 0' }, { rotate: `${dir * 85}deg`, translate: `${dir * 30}px -60px`, offset: 0.35 }, { rotate: `${dir * 90}deg`, translate: `${dir * 40}px 10px`, offset: 0.6 }, { rotate: '0deg', translate: '0 0' }], { duration: 900, easing: 'ease-out' }); sfx('boing'); });
      setTimeout(() => p.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: 'forwards' }).finished.then(() => p.remove(), () => p.remove()), dur + 400);
      hitAt = dur * 0.62;
    } else armSwing(A, [-18, -18, -104, -104, -18], dur);

    at(hitAt, () => {
      const cx = AX[def] - dir * 55, cy = s.move === 'kick' || s.move === 'trip' ? HEAD_Y + 110 : HEAD_Y + 50;
      if (s.move === 'miss') {
        D.animate([{ translate: '0 0' }, { translate: `${dir * 60}px -40px`, offset: 0.4 }, { translate: '0 0' }], { duration: 500, easing: 'ease-out' });
        pop(arena, 'pow', pick(['¡FALLÓ!', '¡ESQUIVA!', '¡NI CERCA!', '¡AIRE!']), AX[def], HEAD_Y - 30, { dy: -50, dur: 900 });
        return;
      }
      sfx(s.move === 'sky' ? 'squish' : s.crit ? 'crit' : 'hit');
      star(arena, cx, cy, s.crit);
      const word = s.ko && !s.weapon ? '¡ZASCA!' : s.weapon?.s || pick(s.crit ? ['¡CRÍTICO!', '¡BOOM!'] : s.move === 'kick' ? ['¡PATADA!', '¡ZAS!'] : ['¡POW!', '¡PAF!', '¡PUM!']);
      pop(arena, `pow${s.crit ? ' crit' : ''}`, word, cx, cy - 70, { dy: -60, rot: dir * -8 });
      pop(arena, 'dmg', `-${s.dmg}`, AX[def] + dir * 30, HEAD_Y - 10, { dx: dir * 40, dy: -80, dur: 1000 });
      blood(cx, cy, s.crit ? 12 : 6, s.crit);
      D.classList.add('hurt');
      setTimeout(() => D.classList.remove('hurt'), 160);
      if (s.move === 'sky' && !s.ko) D.animate([{ scale: '1 1' }, { scale: '1.3 .55', offset: 0.25 }, { scale: '.9 1.1', offset: 0.6 }, { scale: '1 1' }], { duration: 600, easing: 'ease-out' });
      else if (!s.ko && s.move !== 'trip') D.animate([{ translate: '0 0', rotate: '0deg' }, { translate: `${dir * 34}px 0`, rotate: `${dir * 10}deg`, offset: 0.3 }, { translate: '0 0', rotate: '0deg' }], { duration: 420, easing: 'ease-out' });
      if (s.crit) { arena.classList.remove('shake'); void arena.offsetWidth; arena.classList.add('shake'); }
      if (s.quip && !s.ko) at(250, () => quip(s.quip, def));
      setHp(s.hp);
      if (s.ko) knockout(def, dir, s.finisher);
    });
  }

  // 4. K.O. y ganador (cada pelea acaba de una forma distinta)
  function knockout(loser, dir, finisher = 'classic') {
    const winner = loser === 'a' ? 'b' : 'a';
    const L = el[loser], Wn = el[winner];
    L.classList.add('ko');
    L.querySelector('.rig').style.animation = 'none';
    const fall = () => L.animate([{ translate: '0 0', rotate: '0deg' }, { translate: `${dir * 90}px -60px`, rotate: `${dir * 40}deg`, offset: 0.35 }, { translate: `${dir * 140}px 0`, rotate: `${dir * 88}deg` }], { duration: 700, easing: 'ease-in', fill: 'forwards' });
    if (finisher === 'homerun') {
      // ¡Fuera del estadio! Sale volando y brilla en el cielo
      L.animate([{ translate: '0 0', rotate: '0deg', scale: '1' }, { translate: `${dir * 700}px -620px`, rotate: `${dir * 1080}deg`, scale: '.15' }], { duration: 1000, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' });
      at(1000, () => { sfx('ding'); pop(arena, 'pow', '✨', AX[loser] + dir * 520, 40, { dy: -10, dur: 900 }); });
      at(150, () => pop(arena, 'pow crit', '¡HOME RUN!', AX[loser], HEAD_Y - 60, { dy: -40, dur: 1200 }));
    } else if (finisher === 'squash') {
      // Aplastado como una tortita
      L.style.transformOrigin = '50% 100%';
      L.animate([{ scale: '1 1' }, { scale: '1.5 .14' }], { duration: 220, easing: 'ease-in', fill: 'forwards' });
      at(250, () => { sfx('squish'); pop(arena, 'pow small', pick(['¡Modo tortita!', '¡CHOF!', 'Ahora en 2D']), AX[loser], ground - 120, { dy: -40, dur: 1300 }); });
      blood(AX[loser], ground - 20, 16, true);
      at(300, () => f.blood && stain(AX[loser], 170));
    } else if (finisher === 'explode') {
      // ¡Boom! Chamuscado y con humo
      at(80, () => {
        sfx('boom');
        pop(arena, 'boom', '💥', AX[loser], HEAD_Y + 60, { dy: -10, dur: 900 });
        for (let i = 0; i < 6; i++) pop(arena, 'smoke', '💨', AX[loser] + (Math.random() - 0.5) * 140, HEAD_Y + 40 + Math.random() * 80, { dx: (Math.random() - 0.5) * 120, dy: -100 - Math.random() * 80, dur: 1500 });
        L.classList.add('burnt');
        blood(AX[loser], HEAD_Y + 60, 18, true);
      });
      fall();
    } else fall();
    if (finisher === 'tomb' || finisher === 'ghost') {
      // Humor negro: lápida y/o el alma que se va
      at(900, () => {
        L.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, fill: 'forwards' });
        if (finisher === 'tomb') {
          const t = document.createElement('div');
          t.className = 'tomb';
          t.innerHTML = `<span>🪦</span><b>RIP</b>`;
          t.style.left = `${AX[loser] + dir * 120}px`;
          arena.appendChild(t);
          t.animate([{ transform: 'translate(-50%, 60px)', opacity: 0 }, { transform: 'translate(-50%, 0)', opacity: 1 }], { duration: 600, easing: 'cubic-bezier(.3,1.5,.5,1)', fill: 'forwards' });
        }
        const g = document.createElement('div');
        g.className = 'ghost';
        g.innerHTML = `<i>😇</i>${L.querySelector('.head').outerHTML}`;
        g.style.left = `${AX[loser] + dir * 120}px`;
        arena.appendChild(g);
        g.animate([{ transform: 'translate(-50%, 0)', opacity: 0 }, { transform: 'translate(-50%, -40px)', opacity: 0.75, offset: 0.2 }, { transform: 'translate(-50%, -330px)', opacity: 0 }], { duration: 2600, easing: 'ease-in-out', fill: 'forwards' });
      });
    }
    at(250, () => { sfx('ko'); });
    const ko = document.createElement('div');
    ko.className = 'ko-txt'; ko.textContent = finisher === 'tomb' || finisher === 'ghost' ? 'R.I.P.' : 'K.O.';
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
      b.innerHTML = `🏆 ¡Gana ${esc(f[winner].name)}!${f.koText ? `<small>${esc(f.koText)}</small>` : ''}`;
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
