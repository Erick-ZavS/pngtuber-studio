// Voz del chat: fuente de navegador para OBS (con «Controlar audio mediante OBS»).
// Reproduce en orden los mensajes que el servidor convierte en voz y, mientras suena, manda el volumen
// para que la mascota (el avatar con la fuente «Voz del chat») mueva la boca y brille.
// Opciones: ?debug=1 muestra qué se está leyendo.
import { connect } from '/shared/client.js';

const q = new URLSearchParams(location.search);
if (q.get('debug') === '1') document.body.classList.add('debug');
const $ = id => document.getElementById(id);

let volume = 0.8;
const queue = [];
let current = null;   // { item, stop() }
let ctx = null, analyser = null, gain = null, buf = null;

const ws = connect(msg => {
  if (msg.type === 'snapshot' || msg.type === 'config') volume = msg.config?.chat?.tts?.volume ?? volume;
  if (gain) gain.gain.value = volume;
  if (msg.type === 'chatTts') { queue.push(msg.item); next(); }
  else if (msg.type === 'chatTtsControl') {
    if (msg.action === 'clear') queue.length = 0;
    current?.stop();
  }
}, () => {}, '?role=tts');

function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    gain = ctx.createGain();
    gain.gain.value = volume;
    analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    buf = new Float32Array(analyser.fftSize);
    gain.connect(analyser);
    analyser.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
$('unlock').onclick = () => { audio().resume().then(() => { $('unlock').classList.remove('show'); next(); }); };

// ---------------- volumen -> mascota ----------------
let speaking = false, lastSend = 0, holdUntil = 0, smooth = 0;
function sendLevel(level, force) {
  const now = performance.now();
  const sp = level > 0.06 || now < holdUntil;
  if (level > 0.06) holdUntil = now + 160;
  if (!force && sp === speaking && now - lastSend < 33) return;
  speaking = sp;
  lastSend = now;
  ws.send({ type: 'level', source: 'tts', speaking: sp, shouting: false, level: sp ? Math.min(1, 0.2 + level * 0.8) : 0 });
}
function meter() {
  if (current?.kind === 'audio' && analyser) {
    analyser.getFloatTimeDomainData(buf);
    let s = 0;
    for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
    const db = 20 * Math.log10(Math.max(Math.sqrt(s / buf.length), 1e-6));
    const norm = Math.min(1, Math.max(0, (db + 50) / 40));
    smooth = norm > smooth ? norm : smooth * 0.75 + norm * 0.25;
    sendLevel(smooth);
  } else if (current?.kind === 'speech') {
    // La voz del navegador no deja medir el volumen: se simula un habla natural.
    const t = performance.now() / 1000;
    sendLevel(Math.max(0, 0.45 + 0.35 * Math.sin(t * 13) * Math.sin(t * 3.1)));
  } else if (speaking) sendLevel(0, true);
}
// Con un temporizador (no con requestAnimationFrame): sigue midiendo aunque la página no se pinte.
setInterval(meter, 33);

// ---------------- cola ----------------
async function next() {
  if (current || !queue.length) return;
  const item = queue.shift();
  $('now').textContent = `🔊 ${item.text}`;
  try {
    if (item.url) await playUrl(item);
    else await speak(item);
  } catch (e) {
    if (e?.name === 'NotAllowedError' || ctx?.state === 'suspended') { $('unlock').classList.add('show'); queue.unshift(item); current = null; return; }
    console.warn('[voz del chat]', e);
  }
  current = null;
  $('now').textContent = '';
  sendLevel(0, true);
  setTimeout(next, 250); // pequeña pausa entre mensajes
}

async function playUrl(item) {
  const c = audio();
  if (c.state === 'suspended') { await c.resume(); if (c.state === 'suspended') throw Object.assign(new Error('bloqueado'), { name: 'NotAllowedError' }); }
  const data = await (await fetch(item.url)).arrayBuffer();
  const ab = await c.decodeAudioData(data);
  await new Promise(resolve => {
    const src = c.createBufferSource();
    src.buffer = ab;
    src.connect(gain);
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    src.onended = finish;
    current = { kind: 'audio', item, stop: () => { try { src.stop(); } catch { /* ya parado */ } finish(); } };
    src.start();
    setTimeout(finish, ab.duration * 1000 + 1500); // por si no llega «ended»
  });
}

function speak(item) {
  return new Promise(resolve => {
    if (!('speechSynthesis' in window)) { resolve(); return; }
    const u = new SpeechSynthesisUtterance(item.text);
    u.lang = 'es-MX';
    u.volume = volume;
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    u.onend = finish;
    u.onerror = finish;
    current = { kind: 'speech', item, stop: () => { speechSynthesis.cancel(); finish(); } };
    speechSynthesis.speak(u);
    setTimeout(finish, 1000 + item.text.length * 120); // tope por si el navegador no avisa
  });
}

// En un navegador normal hay que pulsar la página para poder sonar; en OBS no.
setTimeout(() => { try { if (audio().state === 'suspended') $('unlock').classList.add('show'); } catch { /* sin audio */ } }, 400);
