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
  hud.innerHTML = ['a', 'b'].map(s => `<div class="bar ${s}"><div class="nm">${esc(f[s].name)}</div><div class="hp"><b class="ghost"></b><i></i><em class="num">100</em></div></div>`).join('');
  at(f.introMs - 300, () => {
    intro.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-30px) scale(.9)' }], { duration: 300, fill: 'forwards' }).finished.then(() => intro.remove(), () => intro.remove());
    arena.appendChild(hud);
    hud.animate([{ opacity: 0, transform: 'translateY(-20px)' }, { opacity: 1, transform: 'none' }], { duration: 400 });
  });
  // Barras de vida: cada golpe baja la barra a su manera (style = chip | chunk | drain | shatter | heal).
  // Detrás queda una barra «fantasma» que baja con retraso, como en los juegos de lucha.
  const prevHp = { a: 100, b: 100 };
  const setHp = (hp, style = 'chip', hits = null) => {
    for (const side of ['a', 'b']) {
      const bar = hud.querySelector(`.bar.${side}`), i = bar.querySelector('i'), g = bar.querySelector('.ghost'), n = bar.querySelector('.num');
      const from = prevHp[side], to = Math.max(0, Math.min(100, hp[side]));
      if (from === to) continue;
      prevHp[side] = to;
      const set = v => { i.style.width = `${v}%`; i.classList.toggle('low', v <= 30); i.classList.toggle('crit', v > 0 && v <= 15); n.textContent = Math.round(v); };
      const flash = cls => { bar.classList.remove(cls); void bar.offsetWidth; bar.classList.add(cls); };
      i.style.transitionDuration = ''; i.style.transitionTimingFunction = '';
      if (to > from) { // se cura: la barra brilla en verde y sube
        flash('healing');
        i.style.transitionDuration = '.9s';
        set(to); g.style.width = `${to}%`;
        continue;
      }
      if (style === 'drain') { // veneno: baja despacio y se pone verde
        flash('poisoned');
        i.style.transitionDuration = '1.8s'; i.style.transitionTimingFunction = 'linear';
        set(to);
        setTimeout(() => { g.style.width = `${to}%`; }, 1800);
        continue;
      }
      if (style === 'chunk' && hits?.length > 1) { // combo: baja a trozos, un golpe tras otro
        let v = from;
        hits.forEach((h, k) => setTimeout(() => { v = k === hits.length - 1 ? to : Math.max(to, v - h); set(v); flash('chunked'); }, k * 150));
      } else set(to);
      if (style === 'shatter') { // golpe brutal: la barra tiembla y salen trocitos volando
        flash('crack');
        for (let k = 0; k < 9; k++) {
          const p = document.createElement('span');
          p.className = 'shard';
          p.style[side === 'a' ? 'left' : 'right'] = `${to + Math.random() * (from - to)}%`;
          bar.querySelector('.hp').after(p);
          const dx = (side === 'a' ? 1 : -1) * (20 + Math.random() * 90), dy = 30 + Math.random() * 90;
          p.animate([{ transform: 'translate(0,0) rotate(0deg)', opacity: 1 }, { transform: `translate(${dx}px, ${dy}px) rotate(${Math.random() * 540}deg)`, opacity: 0 }],
            { duration: 700 + Math.random() * 400, easing: 'cubic-bezier(.2,.6,.5,1)', fill: 'forwards' }).finished.then(() => p.remove(), () => p.remove());
        }
      }
      setTimeout(() => { g.style.width = `${to}%`; }, style === 'chunk' ? 700 : 480);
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
    const melee = ['punch', 'kick', 'special', 'melee', 'miss', 'combo', 'slam', 'slap', 'lag', 'counter'].includes(s.move);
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
    } else if (s.move === 'heal') {
      // Merienda en plena pelea: se cura y la barra sube
      const { el: p } = fly(s.weapon?.e || '🍗', [
        { transform: `translate(${AX[atk] + dir * 60}px, ${HEAD_Y + 120}px) translate(-50%,-50%) scale(.6)`, opacity: 0 },
        { transform: `translate(${AX[atk] + dir * 30}px, ${HEAD_Y + 60}px) translate(-50%,-50%) scale(1)`, opacity: 1, offset: 0.4 },
        { transform: `translate(${AX[atk]}px, ${HEAD_Y + 40}px) translate(-50%,-50%) scale(.2)`, opacity: 0 }
      ], dur, 58);
      armSwing(A, [-18, -140, -140, -18], dur);
      at(dur * 0.7, () => {
        p.remove(); sfx('ding');
        pop(arena, 'pow small', '¡ÑAM!', AX[atk], HEAD_Y - 20, { dy: -40, dur: 800 });
        pop(arena, 'dmg heal', `+${s.heal}`, AX[atk], HEAD_Y - 10, { dy: -90, dur: 1100 });
        A.animate([{ filter: 'none' }, { filter: 'drop-shadow(0 0 18px #5ee08f) brightness(1.3)', offset: 0.3 }, { filter: 'none' }], { duration: 900 });
        if (s.quip) quip(s.quip, atk);
        setHp(s.hp, 'heal');
      });
      return;
    } else if (s.move === 'counter') {
      // Lo para en seco y le devuelve el golpe: pierde vida el que atacaba
      armSwing(A, [-18, -18, -104, -104, -18], dur);
      at(dur * 0.32, () => {
        D.querySelector('.arm.f').animate([{ rotate: '-18deg' }, { rotate: '-120deg', offset: 0.3 }, { rotate: '-60deg', offset: 0.6 }, { rotate: '-18deg' }], { duration: 500 });
        pop(arena, 'pow small', '¡BLOQUEO!', AX[def] + dir * 40, HEAD_Y - 110, { dy: -30, dur: 650 });
        sfx('ding');
      });
      at(dur * 0.55, () => {
        sfx('hit');
        star(arena, AX[atk] + dir * 60, HEAD_Y + 50, false);
        pop(arena, 'pow crit', '¡CONTRA!', AX[atk] - dir * 30, HEAD_Y - 20, { dy: -60, rot: dir * 8 });
        if (s.dmg) pop(arena, 'dmg', `-${s.dmg}`, AX[atk] - dir * 30, HEAD_Y - 10, { dx: -dir * 40, dy: -80, dur: 1000 });
        A.classList.add('hurt'); setTimeout(() => A.classList.remove('hurt'), 160);
        A.animate([{ translate: `${dash}px 0`, rotate: '0deg' }, { translate: `${-dir * 30}px -30px`, rotate: `${-dir * 18}deg`, offset: 0.4 }, { translate: '0 0', rotate: '0deg' }], { duration: 500, easing: 'ease-out' });
        if (s.quip) at(200, () => quip(s.quip, def));
        setHp(s.hp, s.bar);
      });
      return;
    } else if (s.move === 'combo') {
      // Tres golpes seguidos a toda velocidad
      armSwing(A, [-18, -104, -30, -104, -30, -104, -18], dur);
      A.querySelector('.leg.f').animate([{ rotate: '-6deg' }, { rotate: '-6deg', offset: 0.5 }, { rotate: '-80deg', offset: 0.62 }, { rotate: '-6deg' }], { duration: dur });
      (s.hits || []).forEach((h, k) => at(dur * 0.3 + k * 120, () => {
        sfx('hit');
        star(arena, AX[def] - dir * 55, HEAD_Y + 40 + k * 25, false);
        pop(arena, 'dmg', `-${h}`, AX[def] + dir * (20 + k * 25), HEAD_Y - 10 + k * 20, { dx: dir * 30, dy: -70, dur: 900 });
        D.animate([{ translate: '0 0' }, { translate: `${dir * 18}px 0`, offset: 0.4 }, { translate: '0 0' }], { duration: 160 });
      }));
      at(dur * 0.3 + 380, () => pop(arena, 'pow crit', pick(['¡COMBO x3!', '¡TRIPLE!', '¡RATATATÁ!']), AX[def], HEAD_Y - 60, { dy: -50, rot: dir * -6 }));
      at(dur * 0.3, () => { setHp(s.hp, 'chunk', s.hits); if (s.ko) knockout(def, dir, s.finisher); else if (s.quip) at(500, () => quip(s.quip, def)); });
      return;
    } else if (s.move === 'slam') {
      // Suplex: lo levanta por encima de la cabeza y lo estampa contra el suelo
      for (const arm of A.querySelectorAll('.arm')) arm.animate([{ rotate: '-18deg' }, { rotate: '-18deg', offset: 0.3 }, { rotate: '-170deg', offset: 0.5 }, { rotate: '-90deg', offset: 0.7 }, { rotate: '-18deg' }], { duration: dur });
      at(dur * 0.3, () => D.animate([{ translate: '0 0', rotate: '0deg' }, { translate: `${-dir * 120}px -190px`, rotate: `${-dir * 180}deg`, offset: 0.55 }, { translate: `${-dir * 170}px 0`, rotate: `${-dir * 270}deg`, offset: 0.8 }, { translate: '0 0', rotate: '0deg' }], { duration: 900, easing: 'ease-in' }));
      hitAt = dur * 0.3 + 620;
    } else if (s.move === 'slap') {
      // Cachetada de telenovela: la cabeza da media vuelta
      A.querySelector('.arm.f').animate([{ rotate: '-18deg' }, { rotate: '-150deg', offset: 0.3 }, { rotate: '-60deg', offset: 0.45 }, { rotate: '-18deg' }], { duration: dur });
      at(dur * 0.42, () => D.querySelector('.head').animate([{ rotate: '0deg' }, { rotate: `${dir * 70}deg`, offset: 0.2 }, { rotate: `${-dir * 20}deg`, offset: 0.6 }, { rotate: '0deg' }], { duration: 650, easing: 'ease-out' }));
      hitAt = dur * 0.42;
    } else if (s.move === 'lag') {
      // El atacante se congela y aparece de golpe al lado del otro
      A.animate([{ opacity: 1, translate: '0 0' }, { opacity: 0.2, translate: '6px 0', offset: 0.1 }, { opacity: 1, translate: '-4px 0', offset: 0.2 }, { opacity: 0.3, translate: '0 0', offset: 0.3 }, { opacity: 1, translate: '0 0', offset: 0.35 }],
        { duration: dur, easing: 'steps(6)' });
      pop(arena, 'pow glitch', pick(['LAG', 'PING 999', 'DESYNC']), AX[atk], HEAD_Y - 40, { dy: -30, dur: 900 });
      armSwing(A, [-18, -18, -18, -104, -18], dur);
      hitAt = dur * 0.55;
    } else if (s.move === 'spell' && s.weapon) {
      // Hechizo: brazos arriba y el proyectil sale recto y brillante
      for (const arm of A.querySelectorAll('.arm')) arm.animate([{ rotate: '-18deg' }, { rotate: '-150deg', offset: 0.25 }, { rotate: '-80deg', offset: 0.45 }, { rotate: '-18deg' }], { duration: dur });
      pop(arena, 'pow small', '✨', AX[atk], HEAD_Y - 30, { dy: -60, dur: 700 });
      const x0 = AX[atk] + dir * 50, x1 = AX[def] - dir * 10, y = HEAD_Y + 60;
      const { el: p } = fly(s.weapon.e, [
        { transform: `translate(${x0}px, ${y}px) translate(-50%,-50%) scale(.4)`, opacity: 0 },
        { transform: `translate(${x0 + dir * 30}px, ${y - 20}px) translate(-50%,-50%) scale(1.2)`, opacity: 1, offset: 0.25 },
        { transform: `translate(${x1}px, ${y}px) translate(-50%,-50%) scale(1)`, opacity: 1 }
      ], dur * 0.55, 72);
      p.classList.add('magic');
      setTimeout(() => p.animate([{ opacity: 1 }, { opacity: 0, transform: `translate(${x1}px, ${y - 40}px) translate(-50%,-50%) scale(2)` }], { duration: 300, fill: 'forwards' }).finished.then(() => p.remove(), () => p.remove()), dur * 0.55);
      hitAt = dur * 0.56;
    } else if (s.move === 'poison' && s.weapon) {
      // Le hace tragar algo dudoso: se pone verde y la vida baja poco a poco
      sfx('throw');
      armSwing(A, [-18, 40, -150, -60, -18], dur * 0.7);
      const x0 = AX[atk] + dir * 40, y0 = HEAD_Y + 90, x1 = AX[def] - dir * 10, y1 = HEAD_Y + 45;
      const { el: p } = fly(s.weapon.e, [
        { transform: `translate(${x0}px, ${y0}px) translate(-50%,-50%) rotate(0deg)`, opacity: 0 },
        { transform: `translate(${(x0 + x1) / 2}px, ${y0 - 150}px) translate(-50%,-50%) rotate(${dir * 200}deg)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${x1}px, ${y1}px) translate(-50%,-50%) rotate(${dir * 360}deg)`, opacity: 1 }
      ], dur * 0.4);
      setTimeout(() => p.remove(), dur * 0.62);
      at(dur * 0.62, () => {
        D.classList.add('sick'); at(1900, () => D.classList.remove('sick'));
        for (let k = 0; k < 4; k++) at(k * 300, () => pop(arena, 'pow small', pick(['🤢', '🫧', '💚']), AX[def] + (Math.random() - 0.5) * 60, HEAD_Y + 20, { dy: -80, dur: 1000 }));
      });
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
      const word = s.move === 'slam' && !s.weapon ? pick(['¡SUPLEX!', '¡PLANCHA!', '¡A LA LONA!']) : s.ko && !s.weapon ? '¡ZASCA!' : s.weapon?.s || pick(s.crit ? ['¡CRÍTICO!', '¡BOOM!'] : s.move === 'kick' ? ['¡PATADA!', '¡ZAS!'] : ['¡POW!', '¡PAF!', '¡PUM!']);
      pop(arena, `pow${s.crit ? ' crit' : ''}`, word, cx, cy - 70, { dy: -60, rot: dir * -8 });
      pop(arena, 'dmg', `-${s.dmg}`, AX[def] + dir * 30, HEAD_Y - 10, { dx: dir * 40, dy: -80, dur: 1000 });
      blood(cx, cy, s.crit ? 12 : 6, s.crit);
      D.classList.add('hurt');
      setTimeout(() => D.classList.remove('hurt'), 160);
      if (s.move === 'sky' && !s.ko) D.animate([{ scale: '1 1' }, { scale: '1.3 .55', offset: 0.25 }, { scale: '.9 1.1', offset: 0.6 }, { scale: '1 1' }], { duration: 600, easing: 'ease-out' });
      else if (!s.ko && s.move !== 'trip') D.animate([{ translate: '0 0', rotate: '0deg' }, { translate: `${dir * 34}px 0`, rotate: `${dir * 10}deg`, offset: 0.3 }, { translate: '0 0', rotate: '0deg' }], { duration: 420, easing: 'ease-out' });
      if (s.crit) { arena.classList.remove('shake'); void arena.offsetWidth; arena.classList.add('shake'); }
      if (s.quip && !s.ko) at(250, () => quip(s.quip, def));
      setHp(s.hp, s.bar, s.hits);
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
    } else if (finisher === 'frog') {
      // Convertido en rana
      at(120, () => {
        sfx('boing');
        pop(arena, 'boom', '✨', AX[loser], HEAD_Y + 80, { dy: -10, dur: 700 });
        L.animate([{ opacity: 1, scale: '1' }, { opacity: 0, scale: '.2' }], { duration: 300, fill: 'forwards' });
        const fr = document.createElement('div');
        fr.className = 'proj frog'; fr.textContent = '🐸';
        arena.appendChild(fr);
        const x = AX[loser], y = ground - 50;
        fr.animate([
          { transform: `translate(${x}px, ${y}px) translate(-50%,-50%) scale(.2)` },
          { transform: `translate(${x}px, ${y}px) translate(-50%,-50%) scale(1.1)`, offset: 0.15 },
          { transform: `translate(${x + dir * 60}px, ${y - 90}px) translate(-50%,-50%) scale(1)`, offset: 0.35 },
          { transform: `translate(${x + dir * 120}px, ${y}px) translate(-50%,-50%) scale(1)`, offset: 0.5 },
          { transform: `translate(${x + dir * 180}px, ${y - 70}px) translate(-50%,-50%) scale(1)`, offset: 0.7 },
          { transform: `translate(${x + dir * 240}px, ${y}px) translate(-50%,-50%) scale(1)` }
        ], { duration: 2200, fill: 'forwards' });
        at(500, () => pop(arena, 'pow small', '¡CROAC!', x + dir * 80, y - 120, { dy: -40, dur: 1100 }));
      });
    } else if (finisher === 'orbit') {
      // Sale disparado hacia arriba y se queda en órbita
      L.animate([{ translate: '0 0', rotate: '0deg', scale: '1' }, { translate: `${dir * 40}px -900px`, rotate: `${dir * 720}deg`, scale: '.3' }], { duration: 1100, easing: 'cubic-bezier(.5,0,.8,.6)', fill: 'forwards' });
      at(150, () => pop(arena, 'pow crit', pick(['¡A LA LUNA!', '¡HASTA EL INFINITO!', '¡DESPEGUE!']), AX[loser] + dir * 60, HEAD_Y - 150, { dy: -40, dur: 1200 }));
      at(1000, () => { sfx('ding'); pop(arena, 'pow', '🛰️', AX[loser] + dir * 40, 30, { dy: -10, dur: 1200 }); });
    } else if (finisher === 'spin') {
      // Da vueltas como peonza y cae mareado
      L.animate([{ rotate: '0deg' }, { rotate: `${dir * 1440}deg` }], { duration: 900, easing: 'cubic-bezier(.2,.8,.4,1)' }).finished.then(fall, fall);
      at(500, () => pop(arena, 'pow small', '💫', AX[loser], HEAD_Y - 20, { dy: -40, dur: 1200 }));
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
