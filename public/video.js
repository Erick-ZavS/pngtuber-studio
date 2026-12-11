// Videos en pantalla para OBS (fuente de navegador de 1920x1080 con «Controlar audio mediante OBS»).
// Reproduce la cola de videos (YouTube, Twitch, Kick, TikTok o .mp4) y los shoutouts (!so) con su tarjeta.
// Opciones en la URL: ?preview=1 (vista previa del panel: sin sonido y sin avisar al servidor) · ?bg=1 (fondo para probar)
import { connect } from '/shared/client.js';
import { normalizeVideos } from '/shared/defaults.js';

const W = 1920, H = 1080, MARGIN = 40;
const q = new URLSearchParams(location.search);
const preview = q.get('preview') === '1';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
document.documentElement.classList.toggle('demo-bg', q.get('bg') === '1');

// Se escala con «zoom» y no con «transform»: el reproductor de Twitch no arranca solo si cree que
// está deformado, tapado o transparente (lo comprueba para evitar reproducciones ocultas).
function fit() {
  const k = Math.min(innerWidth / W, innerHeight / H) || 1;
  if ('zoom' in document.body.style) $('stage').style.zoom = k; else $('stage').style.transform = `scale(${k})`;
}
addEventListener('resize', fit);
fit();

const ICONS = {
  youtube: ['#ff0000', '<path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8zM10 15V9l5.2 3z"/>'],
  twitch: ['#9146ff', '<path d="M4.3 3 3 6.4v13.3h4.6V22h2.6l2.4-2.3h3.6L21 15V3zm15.2 11.2-2.8 2.8h-4.6l-2.4 2.4V17H5.9V4.6h13.6zM16.7 7.8v4.8h-1.6V7.8zm-4.4 0v4.8h-1.6V7.8z"/>'],
  kick: ['#53fc18', '<path fill="#000" d="M4 3h5v5h2V6h2V4h2V3h5v6h-2v2h-2v2h2v2h2v6h-5v-1h-2v-2h-2v-2H9v5H4z"/>'],
  tiktok: ['#111', '<path d="M16.6 3c.4 2.2 1.8 3.6 4 3.8v3.1a7 7 0 0 1-4-1.3v6.3a5.9 5.9 0 1 1-5.9-5.9l.9.1v3.2a2.8 2.8 0 1 0 1.9 2.6V3z"/>'],
  file: ['#7c6cff', '<path d="M8 5v14l11-7z"/>']
};
const NAMES = { youtube: 'YouTube', twitch: 'Twitch', kick: 'Kick', tiktok: 'TikTok', file: 'Video' };

let cfg = normalizeVideos({}), state = { current: null, queue: [] }, offset = 0;
let shownId = '', box = null, endTimer = null, tick = null, yt = null, ytReady = null, hls = null, startTimer = null;
const done = new Set(); // videos que ya terminaron aquí (no se repiten mientras llega el siguiente)
const SO_H = 132;      // alto que ocupa la tarjeta del shoutout encima del video

// La vista previa del panel solo avisa de la duración y del final (nunca de errores: va sin sonido
// y podría fallar donde OBS no falla).
const post = (action, body) => {
  if (preview && action === 'error') return;
  fetch(`/api/videos/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {});
};

// Tamaño y sitio de la caja según la configuración (los videos verticales son más estrechos).
function layout(el, it) {
  const vertical = it.vertical || it.platform === 'tiktok';
  let w = cfg.width, h = Math.round(w * 9 / 16);
  if (vertical) { h = Math.min(H - 2 * MARGIN - 90, Math.round(cfg.width * 0.85)); w = Math.round(h * 9 / 16); }
  if (it.kind === 'card') { w = Math.min(cfg.width, 900); h = 300; }
  const [r, c] = cfg.position;
  const infoH = cfg.showInfo && it.kind !== 'card' ? 90 : 0;
  const soH = it.so && it.kind !== 'card' ? SO_H : 0;
  if (soH && h + infoH + soH > H - 2 * MARGIN) { const k = (H - 2 * MARGIN - infoH - soH) / h; h = Math.round(h * k); w = Math.round(w * k); }
  const x = c === 'l' ? MARGIN : c === 'r' ? W - MARGIN - w : (W - w) / 2;
  const y = r === 't' ? MARGIN + soH : r === 'b' ? H - MARGIN - h - infoH : (H - h - infoH + soH) / 2;
  Object.assign(el.style, { left: `${x + cfg.offsetX}px`, top: `${y + cfg.offsetY}px`, width: `${w}px`, height: `${h}px` });
}

function infoHtml(it) {
  const [bg, svg] = ICONS[it.platform] || ICONS.file;
  const sub = [it.channel, it.by && it.by !== 'Streamer' ? `pedido por ${it.by}` : ''].filter(Boolean).join(' · ') || NAMES[it.platform] || '';
  return `<div class="info"><span class="pf" style="background:${bg}"><svg viewBox="0 0 24 24">${svg}</svg></span>
    <div class="tx"><div class="t">${esc(it.title)}</div><div class="s">${esc(sub)}</div></div><div class="bar"><i id="vbar"></i></div></div>`;
}
function soHtml(so) {
  return `<div class="so ${so.platform === 'kick' ? 'kick' : ''}">${so.avatar ? `<img src="${esc(so.avatar)}" alt="">` : ''}
    <div><div class="k">${so.raid ? '¡Gracias por la raid!' : '¡Sigan a!'}</div><div class="n">${esc(so.name)}</div>
    <div class="g">${so.game ? `🎮 ${esc(so.game)} · ` : ''}${esc(so.url)}</div></div></div>`;
}

function clearMedia() {
  clearTimeout(endTimer); clearInterval(tick); clearTimeout(startTimer);
  ttHandler = null;
  try { yt?.destroy(); } catch { /* */ }
  yt = null;
  try { hls?.destroy(); } catch { /* */ }
  hls = null;
}
function hide() {
  clearMedia();
  const old = box;
  box = null; shownId = '';
  if (!old) return;
  old.classList.remove('show'); old.classList.add('out');
  setTimeout(() => old.remove(), 500);
}

function show(it) {
  hide();
  shownId = it.id;
  const el = document.createElement('div');
  el.className = `vbox fr-${cfg.frame}${it.kind === 'card' ? ' card-only' : ''}`;
  el.innerHTML = `<div class="media" id="media"></div>${it.so ? soHtml(it.so) : ''}${cfg.showInfo && it.kind !== 'card' ? infoHtml(it) : ''}`;
  if (cfg.position[0] === 'b' && el.querySelector('.info')) el.querySelector('.info').classList.add('bottom');
  layout(el, it);
  $('stage').append(el);
  box = el;
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('show')));
  // Twitch: el reproductor se crea cuando la caja ya terminó de aparecer (si no, se queda en pausa).
  const media = el.querySelector('#media');
  if (it.kind.startsWith('twitch')) startTimer = setTimeout(() => { if (shownId === it.id) play(it, media); }, 750);
  else if (it.kind !== 'card') play(it, media);
  armEnd(it);
}

// Segundos que lleva sonando (si la fuente se abre a mitad de un video, empieza por donde va).
const elapsed = it => Math.max(0, (Date.now() + offset - (it.startedAt || Date.now())) / 1000);
const limit = it => {
  const max = it.maxSec || cfg.maxSec;
  let sec = it.duration ? it.duration - (it.start || 0) : 0;
  if (max) sec = sec ? Math.min(sec, max) : max;
  if (it.kind === 'card') sec = it.duration || 8;
  if (!sec && it.kind === 'twitch-clip') sec = 60; // clips de Twitch sin datos: duran como mucho 60 s
  return sec;
};
// Corta el video al llegar al máximo (o al final de los que no avisan, como los clips de Twitch).
function armEnd(it) {
  clearTimeout(endTimer);
  const sec = limit(it);
  if (!sec) return;
  endTimer = setTimeout(() => { if (shownId === it.id) finish(it); }, Math.max(300, (sec - elapsed(it)) * 1000 + 600));
}
// Se reproduce una sola vez: al terminar se quita enseguida y se avisa al servidor para pasar al siguiente.
function finish(it) {
  if (done.has(it.id)) return;
  done.add(it.id);
  if (done.size > 50) done.delete(done.values().next().value);
  if (shownId === it.id) hide();
  post('ended', { id: it.id });
}
// Algunos reproductores (shorts de YouTube, TikTok) vuelven a empezar solos en vez de avisar del final.
function watchLoop(it, cur, total) {
  if (!(total > 0) || shownId !== it.id) return;
  const st = (it._loop ||= { max: 0 });
  if (cur >= total - 0.35) return finish(it);
  if (st.max > Math.max(2, total * 0.7) && cur < st.max - 1.5) return finish(it);
  st.max = Math.max(st.max, cur);
}
function progress(cur, total) {
  const b = document.getElementById('vbar');
  if (b && total > 0) b.style.width = `${Math.min(100, (cur / total) * 100)}%`;
}

function play(it, media) {
  const host = location.hostname;
  const mute = preview;
  const skipTo = Math.floor((it.start || 0) + (elapsed(it) > 3 ? elapsed(it) : 0));
  const iframe = src => { media.innerHTML = `<iframe src="${esc(src)}" allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe>`; };
  switch (it.kind) {
    case 'youtube': playYoutube(it, media, skipTo, mute); break;
    case 'twitch-clip': iframe(`https://clips.twitch.tv/embed?clip=${encodeURIComponent(it.clip)}&parent=${host}&autoplay=true&muted=${mute}`); break;
    case 'twitch-vod': iframe(`https://player.twitch.tv/?video=v${it.vod}&parent=${host}&autoplay=true&muted=${mute}&time=${skipTo}s`); break;
    case 'twitch-live': iframe(`https://player.twitch.tv/?channel=${encodeURIComponent(it.live)}&parent=${host}&autoplay=true&muted=${mute}`); break;
    case 'tiktok': playTiktok(it, media, mute); break;
    default: playFile(it, media, skipTo, mute);
  }
}

function playFile(it, media, skipTo, mute) {
  media.innerHTML = '<video autoplay playsinline></video>';
  const v = media.querySelector('video');
  v.volume = cfg.volume; v.muted = mute;
  v.onloadedmetadata = () => {
    if (skipTo > 1 && skipTo < v.duration - 2) v.currentTime = skipTo;
    if (!it.duration && Number.isFinite(v.duration)) { it.duration = Math.round(v.duration); post('duration', { id: it.id, seconds: v.duration }); armEnd(it); }
  };
  v.ontimeupdate = () => progress(v.currentTime, Math.min(v.duration || 0, limit(it) || Infinity));
  v.loop = false;
  v.onended = () => finish(it);
  v.onerror = () => { if (!hls) post('error', { id: it.id, text: 'el navegador no pudo abrir el video' }); };
  if (it.hls) {
    // Listas .m3u8 (clips y videos de Kick): con hls.js; si no carga, el reproductor del navegador.
    loadScript('https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.min.js').then(() => {
      if (shownId !== it.id) return;
      if (!window.Hls?.isSupported()) { v.src = it.src; return; }
      hls = new window.Hls();
      hls.loadSource(it.src);
      hls.attachMedia(v);
      hls.on(window.Hls.Events.ERROR, (_e, d) => { if (d.fatal) post('error', { id: it.id, text: 'no se pudo cargar el video' }); });
    }).catch(() => { v.src = it.src; });
  } else v.src = it.src;
  v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
}

const scripts = new Map();
function loadScript(src) {
  if (!scripts.has(src)) scripts.set(src, new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.head.append(s); }));
  return scripts.get(src);
}

function playYoutube(it, media, skipTo, mute) {
  media.innerHTML = '<div id="ytp"></div>';
  ytReady ||= new Promise(ok => { window.onYouTubeIframeAPIReady = ok; loadScript('https://www.youtube.com/iframe_api'); });
  ytReady.then(() => {
    if (shownId !== it.id) return;
    yt = new YT.Player('ytp', {
      videoId: it.ytId,
      playerVars: { autoplay: 1, controls: 0, rel: 0, modestbranding: 1, playsinline: 1, iv_load_policy: 3, start: skipTo, disablekb: 1, loop: 0 },
      events: {
        onReady: e => {
          if (mute) e.target.mute(); else { e.target.unMute(); e.target.setVolume(Math.round(cfg.volume * 100)); }
          e.target.playVideo();
          const d = e.target.getDuration();
          if (d && !it.duration) { it.duration = Math.round(d); post('duration', { id: it.id, seconds: d }); armEnd(it); }
          clearInterval(tick);
          tick = setInterval(() => {
            try {
              const cur = yt.getCurrentTime(), total = yt.getDuration();
              progress(cur - (it.start || 0), limit(it) || total);
              watchLoop(it, cur, total);
            } catch { /* */ }
          }, 400);
        },
        onStateChange: e => { if (e.data === YT.PlayerState.ENDED && shownId === it.id) finish(it); },
        onError: e => post('error', { id: it.id, text: [101, 150].includes(e.data) ? 'su autor no deja verlo fuera de YouTube' : `error ${e.data} de YouTube` })
      }
    });
  });
}

// Reproductor oficial de TikTok: avisa por postMessage del estado y del tiempo.
function playTiktok(it, media, mute) {
  const opts = 'autoplay=1&loop=0&controls=0&progress_bar=0&play_button=0&volume_control=0&fullscreen_button=0&timestamp=0&music_info=0&description=0&rel=0&native_context_menu=0&closed_caption=0';
  media.innerHTML = `<iframe src="https://www.tiktok.com/player/v1/${encodeURIComponent(it.tiktok)}?${opts}" allow="autoplay; fullscreen"></iframe>`;
  const frame = media.querySelector('iframe');
  const send = type => frame.contentWindow?.postMessage({ 'x-tiktok-player': true, type }, '*');
  ttHandler = e => {
    if (e.source !== frame.contentWindow || !e.data?.['x-tiktok-player']) return;
    const { type, value } = e.data;
    if (type === 'onPlayerReady') { if (!mute) send('unMute'); send('play'); }
    else if (type === 'onCurrentTime' && value) {
      progress(value.currentTime, value.duration);
      watchLoop(it, value.currentTime, value.duration);
      if (!it.duration && value.duration) { it.duration = Math.round(value.duration); post('duration', { id: it.id, seconds: value.duration }); armEnd(it); }
    } else if (type === 'onStateChange' && value === 0 && shownId === it.id) finish(it);
    else if (type === 'onError') post('error', { id: it.id, text: 'TikTok no deja reproducir este video' });
  };
}
let ttHandler = null;
addEventListener('message', e => ttHandler?.(e));

function render() {
  const it = state.current;
  if (!cfg.enabled || !it || done.has(it.id)) { if (shownId) hide(); return; }
  if (it.id !== shownId) show(it);
  else if (box) { layout(box, it); armEnd(it); }
}

connect(msg => {
  if (msg.type === 'snapshot') {
    cfg = normalizeVideos(msg.config?.videos);
    if (msg.videos) { state = msg.videos; offset = (msg.videos.now || Date.now()) - Date.now(); }
    render();
  } else if (msg.type === 'config' && msg.config?.videos) {
    const prev = JSON.stringify(cfg);
    cfg = normalizeVideos(msg.config.videos);
    if (prev !== JSON.stringify(cfg) && state.current) { const it = state.current; hide(); if (cfg.enabled) show(it); }
  } else if (msg.type === 'videos') {
    state = msg.state;
    offset = (msg.state.now || Date.now()) - Date.now();
    render();
  }
});
