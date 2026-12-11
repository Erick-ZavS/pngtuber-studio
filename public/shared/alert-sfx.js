// Efectos de sonido de las alertas, sintetizados con WebAudio (no necesitan archivos).
let audioCtx = null;
function ctx() {
  audioCtx ??= new AudioContext();
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}

// ---------------- piezas básicas ----------------
// Nota con envolvente: sube rápido y se apaga de forma exponencial.
function tone(c, out, { f, f2, t = 0, d = 0.3, type = 'sine', vol = 0.5, attack = 0.008, detune = 0, vibrato = 0 }) {
  const t0 = c.currentTime + 0.03 + t;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.detune.value = detune;
  o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + d);
  if (vibrato) {
    const lfo = c.createOscillator(), lg = c.createGain();
    lfo.frequency.value = 5.5;
    lg.gain.value = vibrato;
    lfo.connect(lg).connect(o.frequency);
    lfo.start(t0 + 0.15);
    lfo.stop(t0 + d + 0.1);
  }
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  o.connect(g).connect(out);
  o.start(t0);
  o.stop(t0 + d + 0.05);
}

let noiseBuf = null;
function noise(c, out, { t = 0, d = 0.3, vol = 0.4, type = 'bandpass', f = 1000, f2, q = 1, attack = 0.005 }) {
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const t0 = c.currentTime + 0.03 + t;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const fl = c.createBiquadFilter();
  fl.type = type;
  fl.Q.value = q;
  fl.frequency.setValueAtTime(f, t0);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + d);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  src.connect(fl).connect(g).connect(out);
  src.start(t0);
  src.stop(t0 + d + 0.05);
}

// Campana: parciales inarmónicos que dan el brillo metálico.
function bell(c, out, f, t, d = 1.4, vol = 0.35) {
  tone(c, out, { f, t, d, vol });
  tone(c, out, { f: f * 2.76, t, d: d * 0.55, vol: vol * 0.35 });
  tone(c, out, { f: f * 5.4, t, d: d * 0.3, vol: vol * 0.15 });
}

// Metal de fanfarria: dos sierras desafinadas por un filtro que se abre.
function brass(c, out, f, t, d, vol = 0.18) {
  const fl = c.createBiquadFilter();
  fl.type = 'lowpass';
  fl.Q.value = 2;
  const t0 = c.currentTime + 0.03 + t;
  fl.frequency.setValueAtTime(600, t0);
  fl.frequency.exponentialRampToValueAtTime(3800, t0 + 0.08);
  fl.frequency.exponentialRampToValueAtTime(1400, t0 + d);
  fl.connect(out);
  tone(c, fl, { f, t, d, type: 'sawtooth', vol, attack: 0.03, detune: -8, vibrato: d > 0.5 ? 4 : 0 });
  tone(c, fl, { f, t, d, type: 'sawtooth', vol, attack: 0.03, detune: 8 });
}

const N = { C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, D6: 1174.7, E6: 1318.5, G6: 1568, A6: 1760, C7: 2093 };

// ---------------- sonidos ----------------
const SFX = {
  // Gran ocasión: explosión + fanfarria + brillo
  epic(c, o) { SFX.boom(c, o); SFX.tada(c, o, 0.18); SFX.magic(c, o, 0.75, 0.5); },
  tada(c, o, t = 0) {
    for (const f of [N.C5, N.E5, N.G5]) brass(c, o, f, t, 0.13);
    for (const f of [N.C5, N.E5, N.G5, N.C6]) brass(c, o, f, t + 0.17, 1.3);
    noise(c, o, { t: t + 0.17, d: 0.9, vol: 0.08, type: 'highpass', f: 7000 }); // platillo
  },
  cash(c, o) {
    tone(c, o, { f: 190, f2: 120, d: 0.08, type: 'square', vol: 0.25 });          // «ka»
    noise(c, o, { d: 0.06, vol: 0.5, f: 3200, q: 2 });
    bell(c, o, 2637, 0.07, 1.1, 0.3);                                             // «ching»
    bell(c, o, 3520, 0.1, 1.3, 0.25);
    noise(c, o, { t: 0.07, d: 0.5, vol: 0.06, type: 'highpass', f: 8000 });
  },
  coins(c, o) {
    for (let i = 0; i < 7; i++) {
      const t = i * 0.09 + Math.random() * 0.05, k = 1 + (Math.random() - 0.5) * 0.12;
      tone(c, o, { f: 987.8 * k, t, d: 0.07, type: 'square', vol: 0.12 });
      tone(c, o, { f: 1318.5 * k, t: t + 0.06, d: 0.3, type: 'square', vol: 0.12 });
    }
  },
  levelup(c, o) {
    [N.C5, N.E5, N.G5, N.C6, N.E6, N.G6].forEach((f, i) => tone(c, o, { f, t: i * 0.065, d: 0.12, type: 'square', vol: 0.14 }));
    tone(c, o, { f: N.C7, t: 0.4, d: 0.7, type: 'square', vol: 0.13, vibrato: 12 });
    tone(c, o, { f: 130.8, t: 0.4, d: 0.6, type: 'triangle', vol: 0.4 });
  },
  magic(c, o, t = 0, k = 1) {
    [N.C6, N.D6, N.E6, N.G6, N.A6, N.C7, N.G6, N.C7].forEach((f, i) => bell(c, o, f, t + i * 0.055, 0.7, 0.12 * k));
    noise(c, o, { t, d: 1.2, vol: 0.07 * k, type: 'highpass', f: 6000, attack: 0.4 });
  },
  bell(c, o) { bell(c, o, N.C6, 0, 1.6, 0.4); bell(c, o, N.G6, 0.16, 1.8, 0.32); },
  airhorn(c, o, t0 = 0) {
    for (const [t1, d] of [[0, 0.17], [0.24, 0.17], [0.48, 0.95]]) {
      const t = t0 + t1;
      const fl = c.createBiquadFilter();
      fl.type = 'lowpass';
      fl.frequency.value = 2400;
      fl.Q.value = 4;
      fl.connect(o);
      for (const [f, det] of [[466, 0], [466, 14], [233, -6], [699, 5]]) {
        tone(c, fl, { f: f * 1.06, f2: f, t, d, type: 'sawtooth', vol: 0.11, attack: 0.02, detune: det });
      }
    }
  },
  boom(c, o, t = 0, k = 1) {
    tone(c, o, { f: 120, f2: 32, t, d: 1.1, vol: 0.9 * k, attack: 0.005 });
    noise(c, o, { t, d: 1.4, vol: 0.7 * k, type: 'lowpass', f: 1400, f2: 90, attack: 0.003 });
    noise(c, o, { t, d: 0.12, vol: 0.4 * k, f: 2500 });
  },
  // 5000+: tres estallidos, fanfarria y bocina
  supernova(c, o) {
    SFX.boom(c, o); SFX.tada(c, o, 0.18);
    SFX.boom(c, o, 0.9, 0.7); SFX.boom(c, o, 1.5, 0.7); SFX.airhorn(c, o, 1.9);
    SFX.boom(c, o, 2.6); SFX.magic(c, o, 2.7, 0.7);
  },
  // 10000+: subida de tensión, gran estallido, fanfarria doble y brillo
  legendary(c, o) {
    noise(c, o, { d: 1.2, vol: 0.4, f: 200, f2: 6000, q: 2, attack: 1.1 });          // subida
    tone(c, o, { f: 110, f2: 880, d: 1.2, type: 'sawtooth', vol: 0.08, attack: 1.1 });
    SFX.boom(c, o, 1.2, 1.1); SFX.tada(c, o, 1.35);
    SFX.magic(c, o, 2, 0.8); SFX.tada(c, o, 2.9); SFX.boom(c, o, 2.8, 0.8);
  },
  rocket(c, o) {
    noise(c, o, { d: 1.1, vol: 0.35, f: 300, f2: 4000, q: 3, attack: 0.3 });
    tone(c, o, { f: 300, f2: 1600, d: 1, vol: 0.12, attack: 0.3 });
    noise(c, o, { t: 1.05, d: 0.6, vol: 0.5, type: 'lowpass', f: 1500, f2: 120 });
    SFX.magic(c, o, 1.1, 0.6);
  },
  // sonidos de la versión anterior
  chime(c, o) { tone(c, o, { f: 880, d: 0.5, vol: 0.6 }); tone(c, o, { f: 1318.5, t: 0.12, d: 0.7, vol: 0.6 }); },
  pop(c, o) { tone(c, o, { f: 600, d: 0.12, type: 'triangle', vol: 0.4 }); tone(c, o, { f: 900, t: 0.05, d: 0.12, type: 'triangle', vol: 0.4 }); },
  coin(c, o) { tone(c, o, { f: 987.8, d: 0.09, type: 'square', vol: 0.2 }); tone(c, o, { f: 1318.5, t: 0.08, d: 0.4, type: 'square', vol: 0.2 }); },
  fanfare(c, o) { [N.C5, N.E5, N.G5].forEach((f, i) => brass(c, o, f, i * 0.15, 0.16)); brass(c, o, N.C6, 0.45, 0.8); },
  sparkle(c, o) { [1568, 2093, 2637, 3136].forEach((f, i) => tone(c, o, { f, t: i * 0.07, d: 0.3 + i * 0.08, vol: 0.4 })); },
  whoosh(c, o) { noise(c, o, { d: 0.7, vol: 0.6, f: 300, f2: 3000, q: 1.2, attack: 0.3 }); },

  // ---- lanzamientos al avatar ----
  // Silbido corto de algo que pasa volando.
  swish(c, o) { noise(c, o, { d: 0.32, vol: 0.5, f: 700, f2: 2600, q: 1.6, attack: 0.12 }); },
  // Golpe blando y húmedo (pastel, crema).
  splat(c, o) {
    noise(c, o, { d: 0.35, vol: 0.9, type: 'lowpass', f: 1800, f2: 200, attack: 0.002 });
    noise(c, o, { t: 0.02, d: 0.18, vol: 0.35, f: 900, q: 3 });
    tone(c, o, { f: 140, f2: 60, d: 0.22, vol: 0.6, attack: 0.002 });
    for (let i = 0; i < 4; i++) noise(c, o, { t: 0.08 + i * 0.05 + Math.random() * 0.03, d: 0.05, vol: 0.15, f: 1500 + Math.random() * 1500, q: 6 });
  },
  // Aplastón más jugoso (tomate).
  squish(c, o) {
    noise(c, o, { d: 0.25, vol: 0.8, type: 'lowpass', f: 2600, f2: 300, attack: 0.002 });
    tone(c, o, { f: 320, f2: 90, d: 0.16, type: 'triangle', vol: 0.4, attack: 0.002 });
    noise(c, o, { t: 0.05, d: 0.2, vol: 0.25, f: 1200, f2: 500, q: 5 });
  },
  // Golpe de dibujos animados (pelota, zapato).
  bonk(c, o) {
    tone(c, o, { f: 520, f2: 180, d: 0.16, type: 'triangle', vol: 0.7, attack: 0.002 });
    tone(c, o, { f: 1040, f2: 360, d: 0.09, type: 'square', vol: 0.12, attack: 0.002 });
    noise(c, o, { d: 0.04, vol: 0.5, f: 3000, q: 1 });
  },
  // Muelle.
  // Trombón triste («wah wah wah wahhh»).
  sad(c, o) {
    [[392, 0, 0.42], [370, 0.45, 0.42], [349.2, 0.9, 0.42], [329.6, 1.35, 1.3]].forEach(([f, t, d], i) =>
      tone(c, o, { f, f2: i === 3 ? 311 : undefined, t, d, type: 'sawtooth', vol: 0.32, attack: 0.04, vibrato: i === 3 ? 9 : 0 }));
  },
  // Alarma de peligro (sirena que sube y baja).
  alarm(c, o) {
    for (let i = 0; i < 4; i++) tone(c, o, { f: 520, f2: 880, t: i * 0.36, d: 0.34, type: 'square', vol: 0.18, attack: 0.01 });
  },
  // Latido del corazón.
  heartbeat(c, o) {
    for (let i = 0; i < 3; i++) {
      tone(c, o, { f: 70, f2: 40, t: i * 0.8, d: 0.2, vol: 0.9, attack: 0.004 });
      tone(c, o, { f: 60, f2: 36, t: i * 0.8 + 0.22, d: 0.24, vol: 0.7, attack: 0.004 });
    }
  },
  boing(c, o) { tone(c, o, { f: 140, f2: 520, d: 0.5, type: 'triangle', vol: 0.5, vibrato: 30 }); },
  // Golpe seco y grave.
  thud(c, o) {
    tone(c, o, { f: 110, f2: 45, d: 0.3, vol: 0.9, attack: 0.002 });
    noise(c, o, { d: 0.12, vol: 0.4, type: 'lowpass', f: 600, attack: 0.002 });
  },
  // Bofetada.
  smack(c, o) {
    noise(c, o, { d: 0.09, vol: 0.9, type: 'highpass', f: 1500, attack: 0.001 });
    noise(c, o, { d: 0.2, vol: 0.4, type: 'lowpass', f: 900, f2: 200, attack: 0.002 });
  },
  // ---- ruleta ----
  // Cae desde arriba: silbido que baja, golpe al aterrizar y un pequeño rebote.
  wheelDrop(c, o) {
    noise(c, o, { d: 0.55, vol: 0.45, f: 2600, f2: 400, q: 1.4, attack: 0.25 });
    tone(c, o, { f: 900, f2: 220, d: 0.55, type: 'triangle', vol: 0.12, attack: 0.2 });
    tone(c, o, { f: 120, f2: 48, t: 0.55, d: 0.35, vol: 0.9, attack: 0.002 });
    noise(c, o, { t: 0.55, d: 0.18, vol: 0.45, type: 'lowpass', f: 900, attack: 0.002 });
    tone(c, o, { f: 95, f2: 55, t: 0.78, d: 0.18, vol: 0.4, attack: 0.002 });
    noise(c, o, { t: 0.55, d: 0.5, vol: 0.06, type: 'highpass', f: 7000 });
  },
  // Clic de la aguja al pasar por cada opción.
  wheelTick(c, o) {
    tone(c, o, { f: 2200, f2: 1300, d: 0.035, type: 'square', vol: 0.1, attack: 0.001 });
    noise(c, o, { d: 0.025, vol: 0.35, f: 4200, q: 3, attack: 0.001 });
  },
  // Resultado: redoble corto y fanfarria con brillo.
  wheelWin(c, o) {
    for (let i = 0; i < 6; i++) noise(c, o, { t: i * 0.045, d: 0.05, vol: 0.25, f: 1800, q: 1.5, attack: 0.002 });
    for (const f of [N.C5, N.E5, N.G5]) brass(c, o, f, 0.28, 0.12);
    for (const f of [N.C5, N.E5, N.G5, N.C6]) brass(c, o, f, 0.42, 1.1);
    [N.C6, N.E6, N.G6, N.C7].forEach((f, i) => bell(c, o, f, 0.45 + i * 0.07, 0.9, 0.14));
    noise(c, o, { t: 0.42, d: 0.9, vol: 0.08, type: 'highpass', f: 7000 });
  },
  // Vuelve a subir: silbido ascendente.
  wheelRise(c, o) {
    noise(c, o, { d: 0.6, vol: 0.45, f: 300, f2: 3200, q: 1.3, attack: 0.35 });
    tone(c, o, { f: 220, f2: 900, d: 0.6, type: 'triangle', vol: 0.1, attack: 0.3 });
  },
  // ---- contador de tiempo ----
  // Tic de reloj (últimos segundos).
  timerTick(c, o) {
    tone(c, o, { f: 1500, f2: 1100, d: 0.05, type: 'triangle', vol: 0.35, attack: 0.001 });
    noise(c, o, { d: 0.03, vol: 0.25, f: 3500, q: 4, attack: 0.001 });
  },
  // Se acabó el tiempo: tres pitidos de alarma y una campana.
  timerAlarm(c, o) {
    for (let r = 0; r < 3; r++) for (let i = 0; i < 2; i++) tone(c, o, { f: 1760, t: r * 0.42 + i * 0.12, d: 0.09, type: 'square', vol: 0.16, attack: 0.002 });
    bell(c, o, N.C6, 1.3, 1.6, 0.4);
    bell(c, o, N.G6, 1.42, 1.8, 0.3);
  },
  // ---- mano ----
  // Palmadita suave (caricia).
  pat(c, o) {
    noise(c, o, { d: 0.08, vol: 0.35, type: 'lowpass', f: 1200, attack: 0.004 });
    tone(c, o, { f: 220, f2: 160, d: 0.08, type: 'sine', vol: 0.15, attack: 0.003 });
  },
  // Puñetazo: golpe grave con chasquido.
  punch(c, o) {
    tone(c, o, { f: 150, f2: 40, d: 0.32, vol: 1, attack: 0.001 });
    noise(c, o, { d: 0.06, vol: 0.7, type: 'highpass', f: 2200, attack: 0.001 });
    noise(c, o, { d: 0.25, vol: 0.5, type: 'lowpass', f: 800, f2: 150, attack: 0.002 });
  },
  // Cáscara que se rompe (huevo).
  crack(c, o) {
    for (let i = 0; i < 5; i++) noise(c, o, { t: i * 0.018, d: 0.03, vol: 0.5, f: 2500 + Math.random() * 3000, q: 4, attack: 0.001 });
    noise(c, o, { t: 0.06, d: 0.3, vol: 0.5, type: 'lowpass', f: 1500, f2: 250 });
  }
};

export const BUILTIN_SOUNDS = Object.keys(SFX);

// Reproduce un sonido incluido o un archivo (URL). Devuelve el <audio> si es un archivo.
export function playSound(sound, volume) {
  if (!sound || sound === 'none' || volume <= 0) return null;
  try {
    if (SFX[sound]) {
      const c = ctx();
      const master = c.createGain();
      master.gain.value = Math.min(1, volume) * 0.55;
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      master.connect(comp).connect(c.destination);
      SFX[sound](c, master);
      return null;
    }
    const a = new Audio(sound);
    a.volume = Math.max(0, Math.min(1, volume));
    a.play().catch(() => {});
    return a;
  } catch { return null; /* sin audio disponible */ }
}

// Música de fondo durante la alerta: entra y sale con un fundido.
export function playMusic(url, volume) {
  if (!url || volume <= 0) return { stop() {} };
  const a = new Audio(url);
  a.loop = true;
  a.volume = 0;
  a.play().catch(() => {});
  const target = Math.max(0, Math.min(1, volume));
  let timer = null;
  const fade = (to, ms, done) => {
    clearInterval(timer);
    const from = a.volume, t0 = performance.now();
    timer = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      a.volume = Math.max(0, Math.min(1, from + (to - from) * k));
      if (k >= 1) { clearInterval(timer); done?.(); }
    }, 30);
  };
  fade(target, 500);
  return { stop(ms = 700) { fade(0, ms, () => { a.pause(); a.src = ''; }); } };
}
