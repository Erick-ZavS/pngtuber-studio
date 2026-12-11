// Decoración por festividades para OBS (fuente de navegador de 1920x1080, encima de todo).
// Guirnaldas arriba, adornos en las esquinas de abajo y partículas (nieve, hojas, pétalos, murciélagos…).
// Opciones: ?theme=navidad (ignora lo elegido en el panel) · ?parts=top,corners,particles · ?bg=1 fondo para probar
import { connect } from '/shared/client.js';
import { normalizeDecor, decorForDate, DECOR_THEMES } from '/shared/defaults.js';
import { runEffect } from '/shared/alert-fx.js';

const W = 1920, H = 1080, NS = 'http://www.w3.org/2000/svg';
const q = new URLSearchParams(location.search);
if (q.get('bg') === '1') document.body.classList.add('bg');
const stage = document.getElementById('stage');
const rand = (a, b) => a + Math.random() * (b - a);
const pickOf = list => list[(Math.random() * list.length) | 0];
const fit = () => { stage.style.transform = `scale(${innerWidth / W}, ${innerHeight / H})`; };
addEventListener('resize', fit);
fit();

// ---------------- adornos de arriba (SVG) ----------------
function svg(h) {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', `0 0 ${W} ${h}`);
  s.setAttribute('width', W); s.setAttribute('height', h);
  s.classList.add('dc-top');
  return s;
}
const el = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent?.appendChild(e); return e; };
// Cuerda que cuelga en «swags» de un lado a otro: devuelve el path y una función para obtener puntos.
function sagRope(swags, sag, y0 = 6) {
  const seg = W / swags;
  let d = `M0 ${y0}`;
  for (let i = 0; i < swags; i++) d += ` Q${seg * i + seg / 2} ${y0 + sag * 2} ${seg * (i + 1)} ${y0}`;
  const at = x => { // punto de la curva en x
    const i = Math.min(swags - 1, Math.floor(x / seg)), t = (x - i * seg) / seg;
    return y0 + 2 * (1 - t) * t * sag * 2;
  };
  return { d, at };
}

const TOPS = {
  // Luces de colores que parpadean
  lights(s, colors) {
    const g = svg(150), rope = sagRope(4, 34, 4);
    el('path', { d: rope.d, fill: 'none', stroke: '#1f3b22', 'stroke-width': 4 }, g);
    const defs = el('defs', {}, g);
    colors.forEach((c, i) => {
      const rg = el('radialGradient', { id: `glow${i}` }, defs);
      el('stop', { offset: '0', 'stop-color': c, 'stop-opacity': '.9' }, rg);
      el('stop', { offset: '1', 'stop-color': c, 'stop-opacity': '0' }, rg);
    });
    let n = 0;
    for (let x = 30; x < W; x += 64 * s, n++) {
      const y = rope.at(x), ci = n % colors.length, c = colors[ci];
      const b = el('g', { class: 'bulb', style: `animation-delay:${(n % 3) * -0.55}s;animation-duration:${1.4 + (n % 4) * 0.2}s`, transform: `translate(${x} ${y}) rotate(${(n % 2 ? 1 : -1) * 12})` }, g);
      el('circle', { cx: 0, cy: 26 * s, r: 26 * s, fill: `url(#glow${ci})` }, b);
      el('rect', { x: -5 * s, y: 0, width: 10 * s, height: 9 * s, rx: 2, fill: '#5d6b5f' }, b);
      el('ellipse', { cx: 0, cy: 20 * s, rx: 8 * s, ry: 13 * s, fill: c, stroke: 'rgba(255,255,255,.5)', 'stroke-width': 1.5 }, b);
      el('ellipse', { cx: -3 * s, cy: 15 * s, rx: 2.2 * s, ry: 4 * s, fill: 'rgba(255,255,255,.7)' }, b);
    }
    return g;
  },
  // Papel picado (Día de Muertos)
  papel(s, colors) {
    const g = svg(220), rope = sagRope(3, 18, 8);
    el('path', { d: rope.d, fill: 'none', stroke: 'rgba(255,255,255,.75)', 'stroke-width': 2.5 }, g);
    const fw = 120 * s, fh = 150 * s, step = fw + 14;
    let n = 0;
    for (let x = 10; x + fw < W; x += step, n++) {
      const y = rope.at(x + fw / 2);
      const f = el('g', { class: 'flag', style: `animation-delay:${-n * 0.37}s` }, g);
      const id = `pp${n}`;
      const m = el('mask', { id }, g);
      el('rect', { x, y, width: fw, height: fh, fill: '#fff' }, m);
      // recortes: flor central, rombos y borde de picos
      const cx = x + fw / 2, cy = y + fh * 0.45;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        el('ellipse', { cx: cx + Math.cos(a) * 18 * s, cy: cy + Math.sin(a) * 18 * s, rx: 9 * s, ry: 5 * s, transform: `rotate(${(a * 180) / Math.PI} ${cx + Math.cos(a) * 18 * s} ${cy + Math.sin(a) * 18 * s})`, fill: '#000' }, m);
      }
      el('circle', { cx, cy, r: 7 * s, fill: '#000' }, m);
      for (let k = 0; k < 4; k++) el('rect', { x: x + 14 * s + k * 26 * s, y: y + fh * 0.8, width: 9 * s, height: 9 * s, transform: `rotate(45 ${x + 18 * s + k * 26 * s} ${y + fh * 0.8 + 4 * s})`, fill: '#000' }, m);
      let zig = `M${x} ${y + fh}`;
      for (let k = 0; k <= 8; k++) zig += ` L${x + (fw / 8) * k} ${y + fh - (k % 2 ? 12 * s : 0)}`;
      el('path', { d: zig + ` L${x + fw} ${y + fh + 2} L${x} ${y + fh + 2}Z`, fill: '#000' }, m);
      el('rect', { x, y, width: fw, height: fh, fill: colors[n % colors.length], mask: `url(#${id})`, opacity: '.95' }, f);
    }
    return g;
  },
  // Banderines triangulares (verano)
  bunting(s, colors) {
    const g = svg(170), rope = sagRope(3, 26, 6);
    el('path', { d: rope.d, fill: 'none', stroke: '#fff', 'stroke-width': 3 }, g);
    const fw = 70 * s; let n = 0;
    for (let x = 12; x + fw < W; x += fw + 10, n++) {
      const y1 = rope.at(x), y2 = rope.at(x + fw);
      const f = el('g', { class: 'flag', style: `animation-delay:${-n * 0.29}s` }, g);
      el('path', { d: `M${x} ${y1} L${x + fw} ${y2} L${x + fw / 2} ${(y1 + y2) / 2 + 90 * s}Z`, fill: colors[n % colors.length], stroke: 'rgba(0,0,0,.15)' }, f);
      el('circle', { cx: x + fw / 2, cy: (y1 + y2) / 2 + 30 * s, r: 7 * s, fill: 'rgba(255,255,255,.55)' }, f);
    }
    return g;
  },
  // Carámbanos con nieve (invierno)
  icicles(s) {
    const g = svg(170);
    const defs = el('defs', {}, g);
    const lg = el('linearGradient', { id: 'ice', x1: 0, x2: 0, y1: 0, y2: 1 }, defs);
    el('stop', { offset: 0, 'stop-color': '#ffffff' }, lg);
    el('stop', { offset: 1, 'stop-color': '#9fd8ff', 'stop-opacity': '.5' }, lg);
    let d = 'M0 0 L0 22';
    for (let x = 0; x <= W; x += 40) d += ` Q${x + 20} ${30 + rand(-6, 6)} ${x + 40} 22`;
    el('path', { d: d + ` L${W} 0Z`, fill: '#f4fbff' }, g);
    for (let x = 8; x < W; x += rand(18, 46) * s) {
      const h = rand(30, 120) * s, w = rand(8, 18) * s;
      el('path', { d: `M${x} 20 L${x + w} 20 L${x + w * 0.45} ${20 + h}Z`, fill: 'url(#ice)' }, g);
    }
    return g;
  },
  // Telarañas en las esquinas y una araña que baja y sube (Halloween)
  webs(s) {
    const g = svg(420);
    const web = (cx, flip) => {
      const R = 300 * s, k = flip ? -1 : 1;
      const w = el('g', { stroke: 'rgba(255,255,255,.55)', 'stroke-width': 1.6, fill: 'none' }, g);
      const angs = [0, 15, 32, 50, 68, 90].map(a => (a * Math.PI) / 180);
      for (const a of angs) el('line', { x1: cx, y1: 0, x2: cx + k * Math.cos(a) * R, y2: Math.sin(a) * R }, w);
      for (let r = 50 * s; r < R; r += 48 * s) {
        let d = '';
        angs.forEach((a, i) => {
          const x = cx + k * Math.cos(a) * r, y = Math.sin(a) * r;
          if (!i) d = `M${x} ${y}`;
          else { const pa = (angs[i - 1] + a) / 2, pr = r * 0.86; d += ` Q${cx + k * Math.cos(pa) * pr} ${Math.sin(pa) * pr} ${x} ${y}`; }
        });
        el('path', { d }, w);
      }
    };
    web(0, false); web(W, true);
    const sp = el('g', { class: 'spider' }, g);
    el('line', { x1: 380, y1: -400, x2: 380, y2: 120, stroke: 'rgba(255,255,255,.6)', 'stroke-width': 1.5 }, sp);
    const t = el('text', { x: 380, y: 160, 'font-size': 64 * s, 'text-anchor': 'middle' }, sp);
    t.textContent = '🕷️';
    return g;
  },
  // Guirnalda de emojis (corazones, flores, hojas, estrellas…)
  emojis(s, _c, list) {
    const g = svg(170), rope = sagRope(4, 22, 6);
    el('path', { d: rope.d, fill: 'none', stroke: 'rgba(255,255,255,.65)', 'stroke-width': 2.5 }, g);
    let n = 0;
    for (let x = 30; x < W; x += 76 * s, n++) {
      const t = el('text', { x, y: rope.at(x) + 44 * s, 'font-size': 46 * s, 'text-anchor': 'middle', class: 'flag', style: `animation-delay:${-n * 0.31}s` }, g);
      t.textContent = list[n % list.length];
    }
    return g;
  }
};

// ---------------- temas ----------------
const THEMES = {
  navidad: { top: ['lights', ['#ff4d4d', '#ffd84d', '#4dff88', '#4dc3ff', '#ff7af0']], left: ['🎄', '🎁'], right: ['🎁', '⛄'], mound: '#f4fbff',
    particles: [['snow', 1]] },
  anonuevo: { top: ['lights', ['#ffd700', '#fff4c2', '#ffb84d', '#ffffff']], left: ['🥂', '🎉'], right: ['🍾', '🎊'], mound: null,
    particles: [['confetti', 0.7]], fireworks: true },
  invierno: { top: ['icicles'], left: ['⛄', '🌲'], right: ['🌲', '❄️'], mound: '#f4fbff', particles: [['snow', 1.2]] },
  sanvalentin: { top: ['emojis', null, ['💖', '💗', '💘', '💕', '❤️']], left: ['💝', '🌹'], right: ['🧸', '💌'], mound: null, particles: [['heart', 0.8]] },
  primavera: { top: ['emojis', null, ['🌸', '🌼', '🌷', '🌺', '🍃']], left: ['🌷', '🌻'], right: ['🌼', '🐝'], mound: '#7ccf6a', particles: [['petal', 1]] },
  verano: { top: ['bunting', ['#ff5f7e', '#ffd23f', '#3ddc97', '#4fc3f7', '#ff8a4c']], left: ['🌴', '🏖️'], right: ['🍉', '🕶️'], mound: '#f3d38b', particles: [['bubble', 0.6], ['sun', 0.4]] },
  otono: { top: ['emojis', null, ['🍁', '🍂', '🍁', '🌰']], left: ['🍂', '🍄'], right: ['🎃', '🍂'], mound: '#b0662f', particles: [['leaf', 1]] },
  halloween: { top: ['webs'], left: ['🎃', '🪦'], right: ['👻', '🎃'], mound: null, particles: [['bat', 0.5], ['leaf', 0.35, ['#ff7a1a', '#8a4dff', '#3a3a3a']]], fog: true },
  muertos: { top: ['papel', ['#ff4fa3', '#ff8a1a', '#ffd23f', '#8a4dff', '#3ddc97', '#4fc3f7']], left: ['💀', '🕯️'], right: ['🌼', '💀'], mound: null,
    particles: [['marigold', 1]] }
};

// ---------------- partículas (canvas) ----------------
const canvas = document.createElement('canvas');
canvas.width = W; canvas.height = H;
const ctx = canvas.getContext('2d');
let parts = [], spawners = [], raf = 0, last = 0, density = 1, sizeK = 1;

function heartPath(c, r) {
  c.beginPath(); c.moveTo(0, r * 0.35);
  c.bezierCurveTo(r, -r * 0.4, r * 0.5, -r * 1.1, 0, -r * 0.45);
  c.bezierCurveTo(-r * 0.5, -r * 1.1, -r, -r * 0.4, 0, r * 0.35);
}
function leafPath(c, r) {
  c.beginPath(); c.moveTo(0, -r);
  for (let i = 1; i <= 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  c.closePath();
}
const MAKERS = {
  snow: () => ({ x: rand(0, W), y: -10, vx: rand(-15, 15), vy: rand(40, 110), r: rand(1.5, 5) * sizeK, sw: rand(0.5, 2), ph: rand(0, 6), glyph: Math.random() < 0.08, life: 99 }),
  confetti: () => ({ x: rand(0, W), y: -10, vx: rand(-30, 30), vy: rand(90, 170), r: rand(5, 9) * sizeK, rot: rand(0, 6), vr: rand(-5, 5), c: pickOf(['#ffd700', '#ff5f7e', '#4fc3f7', '#3ddc97', '#ffffff', '#c26cf5']), sw: rand(1, 3), ph: rand(0, 6), life: 99 }),
  heart: () => ({ x: rand(0, W), y: H + 20, vx: rand(-10, 10), vy: rand(-80, -40), r: rand(8, 18) * sizeK, c: pickOf(['#ff4f7e', '#ff7ab6', '#ff2d55', '#ffc2d6']), sw: rand(0.6, 1.6), ph: rand(0, 6), life: 99 }),
  petal: () => ({ x: rand(0, W), y: -10, vx: rand(10, 50), vy: rand(40, 90), r: rand(6, 11) * sizeK, rot: rand(0, 6), vr: rand(-2, 2), c: pickOf(['#ffc2d6', '#ffb0cc', '#fff0f5', '#ffd6e5']), sw: rand(1, 2), ph: rand(0, 6), life: 99 }),
  leaf: o => ({ x: rand(0, W), y: -20, vx: rand(-20, 30), vy: rand(50, 100), r: rand(10, 18) * sizeK, rot: rand(0, 6), vr: rand(-2.5, 2.5), c: pickOf(o?.[2] || ['#e8641e', '#c43c1c', '#f0a81e', '#8a4b1e']), sw: rand(1, 2.5), ph: rand(0, 6), life: 99 }),
  marigold: () => ({ x: rand(0, W), y: -10, vx: rand(-15, 15), vy: rand(50, 100), r: rand(4, 8) * sizeK, rot: rand(0, 6), vr: rand(-4, 4), c: pickOf(['#ff8a1a', '#ffb31a', '#ffd23f', '#ff6a00']), sw: rand(1, 2), ph: rand(0, 6), life: 99 }),
  bubble: () => ({ x: rand(0, W), y: H + 20, vx: rand(-10, 10), vy: rand(-70, -35), r: rand(8, 22) * sizeK, sw: rand(0.6, 1.4), ph: rand(0, 6), life: 99 }),
  sun: () => ({ x: rand(0, W), y: rand(0, H * 0.6), vx: 0, vy: 0, r: rand(3, 7) * sizeK, life: rand(1.2, 2.4), t0: rand(1.2, 2.4) }),
  bat: () => { const left = Math.random() < 0.5; return { x: left ? -60 : W + 60, y: rand(120, 520), vx: (left ? 1 : -1) * rand(140, 240), vy: 0, r: rand(30, 52) * sizeK, sw: rand(1.5, 3), ph: rand(0, 6), amp: rand(20, 60), life: 99, flip: !left }; }
};
const RATES = { snow: 26, confetti: 22, heart: 5, petal: 9, leaf: 6, marigold: 14, bubble: 3, sun: 4, bat: 0.35 };

function drawP(p, t) {
  ctx.save();
  ctx.translate(p.x, p.y);
  switch (p.kind) {
    case 'snow':
      if (p.glyph) { ctx.font = `${p.r * 6}px "Segoe UI Emoji", sans-serif`; ctx.globalAlpha = 0.85; ctx.fillText('❄', 0, 0); break; }
      ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.shadowColor = 'rgba(255,255,255,.8)'; ctx.shadowBlur = p.r * 2;
      ctx.beginPath(); ctx.arc(0, 0, p.r, 0, 6.283); ctx.fill(); break;
    case 'confetti':
      ctx.rotate(p.rot); ctx.scale(1, Math.cos(t * 4 + p.ph)); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); break;
    case 'heart':
      ctx.fillStyle = p.c; ctx.globalAlpha = Math.min(1, p.y / 300); ctx.rotate(Math.sin(t * 2 + p.ph) * 0.25); heartPath(ctx, p.r); ctx.fill(); break;
    case 'petal': case 'marigold':
      ctx.rotate(p.rot); ctx.scale(1, Math.cos(t * 3 + p.ph)); ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, 6.283); ctx.fill(); break;
    case 'leaf':
      ctx.rotate(p.rot); ctx.scale(Math.cos(t * 2 + p.ph), 1); ctx.fillStyle = p.c; leafPath(ctx, p.r); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(0, -p.r * 0.8); ctx.lineTo(0, p.r * 0.9); ctx.stroke(); break;
    case 'bubble':
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2; ctx.fillStyle = 'rgba(160,220,255,.12)';
      ctx.beginPath(); ctx.arc(0, 0, p.r, 0, 6.283); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.beginPath(); ctx.arc(-p.r * 0.35, -p.r * 0.35, p.r * 0.2, 0, 6.283); ctx.fill(); break;
    case 'sun': {
      const k = Math.sin((1 - p.life / p.t0) * Math.PI);
      ctx.globalAlpha = k; ctx.fillStyle = '#fff6c2'; ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 16;
      ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, r = i % 2 ? p.r * 0.35 : p.r * 2; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.fill(); break;
    }
    case 'bat':
      ctx.font = `${p.r}px "Segoe UI Emoji", sans-serif`; ctx.textAlign = 'center';
      if (p.flip) ctx.scale(-1, 1);
      ctx.scale(1, 0.75 + Math.abs(Math.sin(t * 12 + p.ph)) * 0.35); ctx.fillText('🦇', 0, 0); break;
  }
  ctx.restore();
}

function frame(now) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
  const t = now / 1000;
  for (const s of spawners) {
    s.acc += dt * s.rate * density;
    while (s.acc >= 1 && parts.length < 260) { s.acc -= 1; parts.push({ kind: s.kind, ...MAKERS[s.kind](s.opt) }); }
    if (s.acc > 1) s.acc = 1;
  }
  ctx.clearRect(0, 0, W, H);
  parts = parts.filter(p => {
    p.x += (p.vx + Math.sin(t * (p.sw || 1) + (p.ph || 0)) * 18) * dt;
    p.y += p.vy * dt;
    if (p.kind === 'bat') p.y += Math.cos(t * p.sw + p.ph) * p.amp * dt;
    if (p.vr) p.rot += p.vr * dt;
    if (p.kind === 'sun') p.life -= dt;
    const alive = p.life > 0 && p.y < H + 40 && p.y > -80 && p.x > -120 && p.x < W + 120;
    if (alive) drawP(p, t);
    return alive;
  });
}

// ---------------- montar el tema ----------------
let current = '', fireTimer = null;
function apply(cfgDecor) {
  const d = normalizeDecor(cfgDecor || {});
  const want = q.get('theme') || d.theme;
  const theme = want === 'auto' ? decorForDate() : want;
  const partsOn = q.get('parts') ? Object.fromEntries(['top', 'corners', 'particles'].map(p => [p, q.get('parts').split(',').includes(p)])) : d.parts;
  const key = JSON.stringify([theme, partsOn, d.scale, d.density]);
  stage.style.opacity = d.opacity;
  density = d.density;
  if (key === current) return;
  current = key;
  stage.innerHTML = '';
  parts = []; spawners = [];
  clearInterval(fireTimer);
  const th = THEMES[theme];
  if (!th || !DECOR_THEMES[theme]) return; // «none» o tema desconocido
  sizeK = d.scale;
  if (th.fog && partsOn.particles) { const f = document.createElement('div'); f.className = 'dc-fog'; stage.appendChild(f); }
  if (partsOn.particles) {
    stage.appendChild(canvas);
    spawners = th.particles.map(([kind, k, opt]) => ({ kind, rate: RATES[kind] * k, acc: 0, opt: opt ? [null, null, opt] : null }));
    // Año Nuevo: fuegos artificiales de vez en cuando
    if (th.fireworks) {
      const fx = document.createElement('div'); fx.style.cssText = 'left:0;top:0;width:1920px;height:1080px'; stage.appendChild(fx);
      const boom = () => runEffect(fx, 'fireworks', { box: { x: 0, y: 0, w: W, h: H * 0.6 }, colors: ['#ffd700', '#ff5f7e', '#4fc3f7'], intensity: 0.35 * density, duration: 2500 });
      boom(); fireTimer = setInterval(boom, 9000);
    }
  }
  if (partsOn.top) {
    const [kind, colors, list] = th.top;
    stage.appendChild(TOPS[kind](d.scale, colors || [], list));
  }
  if (partsOn.corners) {
    for (const side of ['l', 'r']) {
      const c = document.createElement('div');
      c.className = `dc-corner ${side}`;
      const list = side === 'l' ? th.left : th.right;
      c.innerHTML = (th.mound ? `<div class="mound" style="background:${th.mound}"></div>` : '')
        + list.map((e, i) => `<span style="font-size:${(i ? 74 : 110) * d.scale}px;animation-delay:${-i * 1.3 - (side === 'r' ? 0.7 : 0)}s">${e}</span>`).join('');
      stage.appendChild(c);
    }
  }
}
cancelAnimationFrame(raf);
raf = requestAnimationFrame(frame);

// Si está en «Automático», al cambiar el día puede cambiar de festividad (solo se rehace si cambia).
let lastCfg = null;
setInterval(() => apply(lastCfg), 30 * 60 * 1000);
connect(msg => {
  if (msg.type === 'snapshot' || msg.type === 'config') { lastCfg = msg.config?.decor; apply(lastCfg); }
});
