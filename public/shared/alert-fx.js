// Efectos de pantalla completa para las alertas: destellos, confeti, lluvia de monedas, corazones,
// fuegos artificiales y explosión. Se dibujan en un <canvas> de 1920x1080 detrás de las alertas.
const W = 1920, H = 1080;
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const pickOf = list => list[(Math.random() * list.length) | 0];
const PARTY = ['#ffffff', '#ffd23f', '#ff7ab6', '#7cf7ff', '#b98bff', '#7dffa8'];

const engines = new WeakMap();

class Engine {
  constructor(stage) {
    this.stage = stage;
    // Dos capas: la lluvia cae detrás de las letras y las explosiones van delante.
    const mk = cls => { const cv = document.createElement('canvas'); cv.className = cls; cv.width = W; cv.height = H; return cv; };
    this.canvas = mk('al-fx');
    this.back = mk('al-fx al-fx-back');
    this.g = this.canvas.getContext('2d');
    this.gb = this.back.getContext('2d');
    this.parts = [];
    this.emitters = [];
    this.running = false;
    this.last = 0;
  }

  start() {
    if (!this.canvas.isConnected) { this.stage.appendChild(this.canvas); this.stage.prepend(this.back); }
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const tick = now => {
      // Si el navegador va lento se simula en pasos pequeños para que el efecto dure lo mismo.
      let dt = Math.max(0, Math.min(0.25, (now - this.last) / 1000));
      this.last = now;
      try {
        while (dt > 0.05) { this.step(0.05, now, false); dt -= 0.05; }
        this.step(dt, now, true);
      } catch (err) { console.error(err); this.parts = []; this.emitters = []; }
      if (this.parts.length || this.emitters.length) requestAnimationFrame(tick);
      else { this.running = false; this.g.clearRect(0, 0, W, H); this.gb.clearRect(0, 0, W, H); this.canvas.remove(); this.back.remove(); }
    };
    requestAnimationFrame(tick);
  }

  step(dt, now, draw) {
    // emisores: generan partículas mientras duran
    this.emitters = this.emitters.filter(e => {
      if (e.stopped || now > e.until) return false;
      if (now < e.from) return true;
      if (e.once) { e.once(this); return false; } // acción única con retraso (p. ej. una explosión más)
      e.acc += e.rate * dt;
      while (e.acc >= 1) { e.acc--; e.spawn(this); }
      return true;
    });
    const { g, gb } = this;
    if (draw) { g.clearRect(0, 0, W, H); gb.clearRect(0, 0, W, H); }
    const next = [];
    for (const p of this.parts) {
      p.age += dt;
      if (p.age >= p.life) { p.onDeath?.(this, p); continue; }
      p.vx *= p.drag ** (dt * 60);
      p.vy = p.vy * p.drag ** (dt * 60) + p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.y > H + 80 && p.vy > 0) continue;
      if (draw) DRAW[p.kind](p.back ? gb : g, p, p.age / p.life);
      next.push(p);
    }
    for (const x of [g, gb]) { x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; }
    this.parts = next.length > 2600 ? next.slice(-2600) : next;
  }

  add(p) {
    this.parts.push({ vx: 0, vy: 0, grav: 0, drag: 1, rot: 0, vr: 0, age: 0, life: 1, size: 6, color: '#fff', ...p });
  }

  emit(e) {
    const now = performance.now();
    const em = { acc: 0, from: now + (e.delay || 0), until: now + (e.delay || 0) + e.ms, stopped: false, ...e };
    this.emitters.push(em);
    return em;
  }
}

// ---------------- dibujo de cada tipo de partícula ----------------
function star(g, r) {
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, rr = i % 2 ? r * 0.28 : r;
    g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  g.closePath();
}
function heart(g, s) {
  g.beginPath();
  g.moveTo(0, s * 0.35);
  g.bezierCurveTo(-s * 1.1, -s * 0.3, -s * 0.5, -s * 1.1, 0, -s * 0.45);
  g.bezierCurveTo(s * 0.5, -s * 1.1, s * 1.1, -s * 0.3, 0, s * 0.35);
  g.closePath();
}
const fadeOut = k => (k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3);

const DRAW = {
  spark(g, p, k) {
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85) * (p.alpha ?? 1);
    g.fillStyle = p.color;
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.rot);
    star(g, p.size * (1 - k * 0.4));
    g.fill();
    g.restore();
  },
  streak(g, p, k) {
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 1 - k;
    g.strokeStyle = p.color;
    g.lineWidth = p.size * (1 - k * 0.6);
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045);
    g.lineTo(p.x, p.y);
    g.stroke();
  },
  paper(g, p, k) {
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = fadeOut(k);
    g.fillStyle = p.color;
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.rot);
    g.scale(1, Math.cos(p.age * p.flip));
    if (p.round) { g.beginPath(); g.arc(0, 0, p.size * 0.6, 0, TAU); g.fill(); }
    else g.fillRect(-p.size, -p.size * 0.45, p.size * 2, p.size * 0.9);
    g.restore();
    p.vx += Math.sin(p.age * 3 + p.phase) * 6; // vaivén al caer
  },
  coin(g, p, k) {
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = fadeOut(k);
    const sx = Math.abs(Math.cos(p.age * p.flip)) * 0.85 + 0.15;
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.rot * 0.2);
    g.scale(sx, 1);
    g.beginPath(); g.arc(0, 0, p.size, 0, TAU);
    g.fillStyle = '#b07a00'; g.fill();
    g.beginPath(); g.arc(-p.size * 0.08, -p.size * 0.06, p.size * 0.86, 0, TAU);
    g.fillStyle = '#ffd23f'; g.fill();
    g.beginPath(); g.arc(-p.size * 0.08, -p.size * 0.06, p.size * 0.6, 0, TAU);
    g.strokeStyle = '#c99400'; g.lineWidth = p.size * 0.12; g.stroke();
    g.beginPath(); g.ellipse(-p.size * 0.35, -p.size * 0.38, p.size * 0.22, p.size * 0.1, -0.7, 0, TAU);
    g.fillStyle = 'rgba(255,255,255,.75)'; g.fill();
    g.restore();
  },
  heart(g, p, k) {
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = (k < 0.1 ? k / 0.1 : fadeOut(k)) * 0.95;
    g.fillStyle = p.color;
    g.save();
    g.translate(p.x + Math.sin(p.age * 2.4 + p.phase) * 18, p.y);
    g.rotate(Math.sin(p.age * 2 + p.phase) * 0.25);
    heart(g, p.size);
    g.fill();
    g.restore();
  },
  ring(g, p, k) {
    g.globalCompositeOperation = 'lighter';
    const e = 1 - (1 - k) ** 3;
    g.globalAlpha = (1 - k) * 0.9;
    g.strokeStyle = p.color;
    g.lineWidth = p.size * (1 - k) + 1;
    g.beginPath();
    g.arc(p.x, p.y, Math.max(0, p.r0 + (p.r1 - p.r0) * e), 0, TAU);
    g.stroke();
  },
  flash(g, p, k) {
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = (1 - k) ** 2 * 0.6;
    const grd = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, 1100);
    grd.addColorStop(0, '#ffffff');
    grd.addColorStop(0.25, p.color);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
  },
  emote(g, p, k) {
    if (!p.img.complete || !p.img.naturalWidth) return;
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = k < 0.06 ? k / 0.06 : fadeOut(k);
    const r = p.img.naturalHeight / p.img.naturalWidth || 1;
    g.save();
    g.translate(p.x, p.y);
    g.rotate(Math.sin(p.age * 2 + p.phase) * 0.3);
    g.drawImage(p.img, -p.size / 2, -p.size * r / 2, p.size, p.size * r);
    g.restore();
  },
  rocket(g, p) {
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 1;
    g.strokeStyle = p.color;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(p.x, p.y);
    g.lineTo(p.x - p.vx * 0.06, p.y - p.vy * 0.06);
    g.stroke();
  }
};

// ---------------- generadores ----------------
function burstSparks(e, x, y, n, colors, speed = 700) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), s = rand(0.25, 1) * speed;
    e.add({ kind: 'streak', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, drag: 0.94, grav: 260, life: rand(0.7, 1.4), size: rand(2, 4.5), color: pickOf(colors) });
  }
}
function burstPaper(e, x, y, n, colors, speed = 900, up = 0.6) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), s = rand(0.3, 1) * speed;
    e.add({ kind: 'paper', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * up, drag: 0.955, grav: 520, life: rand(3, 5.5), size: rand(6, 11), rot: rand(0, TAU), vr: rand(-6, 6), flip: rand(4, 10), phase: rand(0, TAU), round: Math.random() < 0.25, color: pickOf(colors) });
  }
}
const rainPaper = colors => e => e.add({ back: true, kind: 'paper', x: rand(-40, W + 40), y: -20, vx: rand(-60, 60), vy: rand(120, 260), drag: 0.99, grav: 160, life: 8, size: rand(6, 11), rot: rand(0, TAU), vr: rand(-5, 5), flip: rand(4, 10), phase: rand(0, TAU), round: Math.random() < 0.25, color: pickOf(colors) });
const rainCoin = (sizeK = 1) => e => e.add({ back: true, kind: 'coin', x: rand(20, W - 20), y: -40, vx: rand(-40, 40), vy: rand(200, 380), drag: 0.995, grav: 420, life: 7, size: rand(14, 26) * sizeK, flip: rand(5, 11), rot: rand(-1, 1) });
function burstCoins(e, x, y, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(-Math.PI * 0.95, -Math.PI * 0.05), s = rand(400, 1100);
    e.add({ kind: 'coin', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, drag: 0.985, grav: 1300, life: 4.5, size: rand(16, 28), flip: rand(5, 11), rot: rand(-1, 1) });
  }
}
function firework(e, colors, k) {
  const x = rand(W * 0.12, W * 0.88), ty = rand(H * 0.12, H * 0.45);
  const vy = -Math.sqrt(2 * 900 * (H + 20 - ty));
  e.add({
    kind: 'rocket', x, y: H + 20, vx: rand(-60, 60), vy, grav: 900, life: Math.abs(vy) / 900, color: '#ffe9b0',
    onDeath: (eng, p) => {
      const c = [pickOf(colors), pickOf(colors), '#ffffff'];
      burstSparks(eng, p.x, p.y, Math.round(70 * k), c, rand(420, 620));
      for (let i = 0; i < 14 * k; i++) eng.add({ kind: 'spark', x: p.x + rand(-60, 60), y: p.y + rand(-60, 60), vy: rand(20, 80), life: rand(0.6, 1.2), size: rand(4, 8), color: '#ffffff', vr: rand(-3, 3) });
    }
  });
}

// ---------------- efectos ----------------
const EFFECTS = {
  sparkles(e, { box, colors, k, ms }) {
    return [e.emit({
      ms, rate: 36 * k, spawn: en => {
        const x = box.x + rand(-0.08, 1.08) * box.w, y = box.y + rand(-0.15, 1.15) * box.h;
        en.add({ kind: 'spark', x, y, vy: rand(-50, -10), life: rand(0.7, 1.5), size: rand(5, 13), rot: rand(0, 1), vr: rand(-2, 2), color: pickOf([...colors, '#ffffff']) });
      }
    })];
  },
  confetti(e, { box, colors, k, ms }) {
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2, c = [...colors, ...PARTY];
    burstPaper(e, cx, cy, Math.round(110 * k), c);
    return [e.emit({ ms: Math.min(ms, 3500), rate: 70 * k, spawn: rainPaper(c) }), ...EFFECTS.sparkles(e, { box, colors, k: k * 0.5, ms })];
  },
  coins(e, { box, k, ms, colors }) {
    burstCoins(e, box.x + box.w / 2, box.y + box.h / 2, Math.round(18 * k));
    return [e.emit({ ms: Math.min(ms, 4000), rate: 22 * k, spawn: rainCoin() }), ...EFFECTS.sparkles(e, { box, colors, k: k * 0.5, ms })];
  },
  hearts(e, { box, colors, k, ms }) {
    return [e.emit({
      ms: Math.min(ms, 4500), rate: 14 * k, spawn: en => en.add({
        kind: 'heart', x: box.x + rand(0, box.w), y: box.y + box.h + rand(0, 40), vy: rand(-170, -90), life: rand(2.2, 3.6), size: rand(12, 26), phase: rand(0, TAU), color: pickOf([...colors, '#ff7ab6', '#ff4f8b'])
      })
    })];
  },
  fireworks(e, { colors, k, ms }) {
    const c = [...colors, ...PARTY];
    firework(e, c, k);
    return [e.emit({ ms: Math.min(ms, 6000), rate: 1.6 * k, spawn: en => firework(en, c, k) })];
  },
  explosion(e, { box, colors, k, ms, coins }) {
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2, c = [...colors, ...PARTY];
    e.add({ kind: 'flash', x: cx, y: cy, life: 0.7, color: colors[0] });
    e.add({ kind: 'ring', x: cx, y: cy, r0: 20, r1: 1300, life: 1.1, size: 26, color: colors[0] });
    e.add({ kind: 'ring', x: cx, y: cy, r0: 10, r1: 900, life: 1.3, size: 14, color: colors[1] || '#ffffff' });
    burstSparks(e, cx, cy, Math.round(220 * k), [...c, '#ffffff'], 1500);
    burstPaper(e, cx, cy, Math.round(200 * k), c, 1500, 0.35);
    if (coins) burstCoins(e, cx, cy, Math.round(40 * k));
    const em = [
      e.emit({ delay: 500, ms: Math.min(ms, 5000), rate: 90 * k, spawn: rainPaper(c) }),
      e.emit({ delay: 900, ms: Math.min(ms, 7000), rate: 1.4 * k, spawn: en => firework(en, c, k) }),
      e.emit({
        delay: 300, ms, rate: 26 * k, spawn: en => en.add({ kind: 'spark', x: rand(0, W), y: rand(0, H), vy: rand(-30, -5), life: rand(0.8, 1.6), size: rand(5, 14), vr: rand(-2, 2), color: pickOf([...colors, '#ffffff']) })
      })
    ];
    if (coins) em.push(e.emit({ delay: 400, ms: Math.min(ms, 5000), rate: 28 * k, spawn: rainCoin(1.1) }));
    return em;
  },
  // Lluvia de emotes del chat: estallido inicial y luego caen desde arriba
  emotes(e, { box, k, ms, images }) {
    if (!images?.length) return [];
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    for (let i = 0; i < Math.round(14 * k); i++) {
      const a = rand(-Math.PI * 0.95, -Math.PI * 0.05), s = rand(500, 1100);
      e.add({ kind: 'emote', img: pickOf(images), x: cx, y: cy, vx: Math.cos(a) * s, vy: Math.sin(a) * s, drag: 0.985, grav: 1100, life: 3.5, size: rand(56, 96), phase: rand(0, TAU) });
    }
    return [e.emit({
      delay: 300, ms: Math.min(ms, 9000), rate: 9 * k, spawn: en => en.add({ back: true, kind: 'emote', img: pickOf(images), x: rand(40, W - 40), y: -60, vx: rand(-40, 40), vy: rand(160, 320), drag: 0.995, grav: 260, life: 7, size: rand(48, 92), phase: rand(0, TAU) })
    })];
  },
  // 2000+: explosión doble, más fuegos artificiales y lluvia continua
  mega(e, o) {
    const { box, colors, k, ms, coins } = o, c = [...colors, ...PARTY];
    const em = EFFECTS.explosion(e, o);
    em.push(e.emit({ delay: 1200, ms: 1000, once: en => blast(en, box.x + box.w / 2, box.y + box.h / 2, colors, k * 0.8, 0.8, coins) }));
    em.push(e.emit({ delay: 600, ms: Math.min(ms, 9000), rate: 2.6 * k, spawn: en => firework(en, c, k) }));
    em.push(e.emit({ delay: 400, ms: Math.min(ms, 8000), rate: 40 * k, spawn: rainPaper(c) }));
    return em;
  },
  // 5000+: tres explosiones (centro, izquierda, derecha), rayos de luz y tormenta de monedas
  supernova(e, o) {
    const { box, colors, k, ms, coins } = o, c = [...colors, ...PARTY];
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    const em = EFFECTS.mega(e, o);
    em.push(e.emit({ delay: 900, ms: 1000, once: en => blast(en, W * 0.18, H * 0.35, colors, k * 0.7, 0.7, coins) }));
    em.push(e.emit({ delay: 1500, ms: 1000, once: en => blast(en, W * 0.82, H * 0.35, colors, k * 0.7, 0.7, coins) }));
    em.push(e.emit({ delay: 2600, ms: 1000, once: en => blast(en, cx, cy, colors, k, 1.1, coins) }));
    em.push(e.emit({ delay: 200, ms: Math.min(ms, 10000), rate: 50 * k, spawn: glitter(colors) }));
    if (coins) em.push(e.emit({ delay: 800, ms: Math.min(ms, 9000), rate: 10 * k, spawn: rainCoin(1.3) }));
    return em;
  },
  // 10000+: todo lo anterior más espirales de arcoíris y oleadas de explosiones durante toda la alerta
  legendary(e, o) {
    const { box, colors, k, ms, coins } = o;
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    const em = EFFECTS.supernova(e, o);
    let a = 0;
    em.push(e.emit({
      delay: 300, ms: Math.min(ms, 6000), rate: 160 * k, spawn: en => {
        a += 0.27;
        for (const arm of [0, Math.PI]) {
          const ang = a + arm, s = rand(520, 720);
          en.add({ kind: 'streak', x: cx, y: cy, vx: Math.cos(ang) * s, vy: Math.sin(ang) * s, drag: 0.97, grav: 60, life: rand(1, 1.6), size: rand(2.5, 4.5), color: `hsl(${(a * 40) % 360} 100% 65%)` });
        }
      }
    }));
    const rainbow = Array.from({ length: 8 }, (_, i) => `hsl(${i * 45} 100% 62%)`);
    em.push(e.emit({ delay: 600, ms: Math.min(ms, 12000), rate: 70 * k, spawn: rainPaper([...rainbow, ...colors]) }));
    for (let t = 4000; t < ms - 1500; t += 2600) {
      em.push(e.emit({ delay: t, ms: 1000, once: en => blast(en, rand(W * 0.2, W * 0.8), rand(H * 0.2, H * 0.6), [...colors, pickOf(rainbow)], k * 0.7, 0.75, coins) }));
    }
    return em;
  }
};

// Una explosión completa en (x, y): destello, ondas, chispas, confeti y monedas.
function blast(e, x, y, colors, k, scale = 1, coins = false) {
  const c = [...colors, ...PARTY];
  e.add({ kind: 'flash', x, y, life: 0.6, color: colors[0] });
  e.add({ kind: 'ring', x, y, r0: 10, r1: 1100 * scale, life: 1.1, size: 22, color: colors[0] });
  e.add({ kind: 'ring', x, y, r0: 5, r1: 700 * scale, life: 1.3, size: 12, color: colors[1] || '#ffffff' });
  burstSparks(e, x, y, Math.round(180 * k), [...c, '#ffffff'], 1400 * scale);
  burstPaper(e, x, y, Math.round(140 * k), c, 1300 * scale, 0.35);
  if (coins) burstCoins(e, x, y, Math.round(14 * k));
}

// Purpurina por toda la pantalla
const glitter = colors => en => en.add({ kind: 'spark', x: rand(0, W), y: rand(0, H), vy: rand(-40, 10), life: rand(0.6, 1.4), size: rand(6, 16), vr: rand(-3, 3), color: pickOf([...colors, '#ffffff', '#ffe680']) });

// Lanza un efecto. Devuelve { stop() } para dejar de generar partículas (las que ya hay se desvanecen solas).
export function runEffect(stage, name, { box, colors = ['#ffffff'], intensity = 1, duration = 5000, coins = false, images = null } = {}) {
  const fx = EFFECTS[name];
  if (!fx || !stage) return { stop() {} };
  let e = engines.get(stage);
  if (!e) { e = new Engine(stage); engines.set(stage, e); }
  const ems = fx(e, { box, colors, k: intensity, ms: duration, coins, images }) || [];
  e.start();
  return { stop() { for (const em of ems) em.stopped = true; } };
}

// Precarga imágenes de emotes para la lluvia (se dibujan cuando terminan de cargar).
export function loadImages(urls) {
  return (urls || []).slice(0, 8).map(u => { const i = new Image(); i.src = u; return i; });
}
