// Recompensas de puntos de canal en OBS (fuente de navegador de 1920x1080 con «Controlar audio mediante OBS»):
// sonido, imagen/GIF/video, texto, efectos y lluvia de emotes. Los canjes se muestran de uno en uno.
// Opciones: ?mute=1 sin sonido · ?bg=1 fondo para probar
import { connect } from '/shared/client.js';
import { playSound } from '/shared/alert-sfx.js';
import { runEffect, loadImages } from '/shared/alert-fx.js';

const W = 1920, H = 1080;
const q = new URLSearchParams(location.search);
if (q.get('bg') === '1') document.body.classList.add('bg');
const stage = document.getElementById('stage');
const fit = () => { stage.style.transform = `scale(${innerWidth / W}, ${innerHeight / H})`; };
addEventListener('resize', fit);
fit();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isVideo = u => /\.(webm|mp4)(\?|#|$)/i.test(u);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const queue = [];
let busy = false;
const seen = new Set();

// Caja de la recompensa según la posición (tl, cc, br…) y el tamaño (% del ancho).
function box(item) {
  const w = (W * item.mediaSize) / 100, h = item.media ? Math.min(H * 0.9, w * 0.75) : 160;
  const [v, hz] = item.mediaPos;
  const x = hz === 'l' ? 60 : hz === 'r' ? W - w - 60 : (W - w) / 2;
  const y = v === 't' ? 50 : v === 'b' ? H - h - 120 : (H - h) / 2;
  return { x, y, w, h };
}

async function play(fx) {
  const item = fx.item, vol = (fx.volume ?? 0.8) * item.soundVolume;
  const b = box(item);
  const el = document.createElement('div');
  el.className = 'rw';
  el.style.cssText = `left:${b.x}px;top:${b.y}px;width:${b.w}px;--c:${item.color}`;
  let video = null;
  if (item.media) {
    const m = document.createElement('div');
    m.className = 'media';
    m.style.cssText = `width:${b.w}px;height:${b.h}px`;
    if (isVideo(item.media)) {
      video = document.createElement('video');
      video.src = item.media; video.autoplay = true; video.playsInline = true;
      video.muted = item.mediaMuted || q.get('mute') === '1';
      video.volume = Math.min(1, vol);
      m.appendChild(video);
    } else {
      const img = new Image(); img.src = item.media; m.appendChild(img);
    }
    el.appendChild(m);
  }
  if (fx.text && item.textStyle !== 'none') {
    const t = document.createElement('div');
    t.className = item.textStyle === 'big' ? 'big' : 'pill';
    t.innerHTML = esc(fx.text);
    el.appendChild(t);
  }
  if (el.children.length) stage.appendChild(el);
  if (q.get('mute') !== '1') playSound(item.sound, vol);
  const ms = item.durationSec * 1000;
  const fxBox = item.media ? b : { x: W / 2 - 300, y: H / 2 - 150, w: 600, h: 300 };
  const effect = item.effect !== 'none' ? runEffect(stage, item.effect, { box: fxBox, colors: [item.color, '#ffffff'], intensity: 1, duration: ms }) : null;
  const rain = item.emoteRain && fx.emotes?.length
    ? runEffect(stage, 'emotes', { box: fxBox, intensity: item.emoteAmount, duration: ms, images: loadImages(fx.emotes) }) : null;
  // Un video dura lo que dure (hasta 60 s); lo demás, los segundos elegidos.
  if (video) {
    await new Promise(r => { video.onended = r; video.onerror = () => setTimeout(r, ms); setTimeout(r, 60000); video.play().catch(() => setTimeout(r, ms)); });
  } else await sleep(ms);
  effect?.stop(); rain?.stop();
  el.classList.add('out');
  await sleep(450);
  el.remove();
}

async function pump() {
  if (busy) return;
  busy = true;
  while (queue.length) {
    try { await play(queue.shift()); } catch (e) { console.error(e); }
    await sleep(250);
  }
  busy = false;
}

connect(msg => {
  if (msg.type !== 'rewardFx' || seen.has(msg.fx.id)) return;
  seen.add(msg.fx.id);
  if (queue.length < 30) queue.push(msg.fx);
  pump();
});
