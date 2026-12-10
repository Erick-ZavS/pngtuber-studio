// Reproductor del bot de música. Ábrelo como fuente de navegador en OBS (con "Controlar audio vía OBS").
// Toca la canción actual de la cola con el reproductor oficial de YouTube y avisa al servidor cuando termina.
// Opciones: ?widget=0 solo audio · ?audio=0 solo la tarjeta «sonando ahora» (sin sonido, para otra escena)
//           ?pos=tl|tc|tr|ml|mr|bl|bc|br y ?scale=1.2 para ignorar lo elegido en el panel.
import { connect } from '/shared/client.js';

const q = new URLSearchParams(location.search);
const showWidget = q.get('widget') !== '0';
const withAudio = q.get('audio') !== '0';
const $ = id => document.getElementById(id);
const PAUSE_HIDE_MS = 60_000;
let pauseHide = null, pausedKey = '';
let player = null, ready = false, state = null, loadedId = null, reportedDuration = null;

const W = 1920, H = 1080;
function fit() { $('stage').style.transform = `scale(${Math.min(innerWidth / W, innerHeight / H) || 1})`; }
addEventListener('resize', fit);
fit();

const post = (action, body) => fetch(`/api/music/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {});

function apply() {
  widget();
  lyricsSetup();
  if (!withAudio || !ready || !state) return;
  const cur = state.current;
  player.setVolume(Math.round((state.volume ?? 0.4) * 100));
  if (!cur) {
    if (loadedId) { player.stopVideo(); loadedId = null; }
  } else if (cur.id !== loadedId) {
    loadedId = cur.id;
    reportedDuration = null;
    player.loadVideoById(cur.videoId);
    checkAutoplay();
  } else if (!state.paused && player.getPlayerState() === YT.PlayerState.PAUSED) player.playVideo();
  if (state.paused && cur) player.pauseVideo();
}

function widget() {
  const cur = state?.current, w = state?.widget || {};
  const pos = /^(t|m|b)(l|c|r)$/.test(q.get('pos') || '') ? q.get('pos') : w.position || 'bl';
  const scale = Number(q.get('scale')) || w.scale || 1;
  $('np-wrap').className = `np-wrap pos-${pos}`;
  $('np-wrap').style.scale = scale;
  // En pausa más de 1 minuto la tarjeta se va desvaneciendo; vuelve al reanudar o cambiar de canción.
  const paused = !!state?.paused && !!cur;
  if (!paused) { clearTimeout(pauseHide); pauseHide = null; pausedKey = ''; $('np').classList.remove('idle'); }
  else if (pausedKey !== cur.id) {
    pausedKey = cur.id;
    clearTimeout(pauseHide);
    $('np').classList.remove('idle');
    pauseHide = setTimeout(() => $('np').classList.add('idle'), PAUSE_HIDE_MS);
  }
  $('np').classList.toggle('show', showWidget && w.show !== false && !!cur);
  $('np').classList.toggle('paused', paused);
  if (!cur) return;
  const img = `https://i.ytimg.com/vi/${cur.videoId}/mqdefault.jpg`;
  if ($('np-img').getAttribute('src') !== img) { $('np-img').src = img; $('np-bar').style.width = '0'; }
  $('np-t').textContent = cur.title;
  $('np-a').textContent = `${cur.author ? `${cur.author} · ` : ''}pedida por ${cur.user}`;
}

// ---------------- letra (LRCLIB) ----------------
// ?lyrics=0 la oculta en esta fuente · ?lyrics=1 la muestra aunque esté apagada en el panel.
let ly = null, lyFor = '', lyLine = -2, lyProgress = { t: 0, at: 0 };
function lyOpts() {
  const o = { ...(state?.lyrics || {}) };
  if (q.get('lyrics') === '0') o.show = false;
  if (q.get('lyrics') === '1') o.show = true;
  if (/^(t|m|b)(l|c|r)$/.test(q.get('lypos') || '')) o.position = q.get('lypos');
  return o;
}
function lyricsSetup() {
  const o = lyOpts(), cur = state?.current;
  $('ly-wrap').className = `ly-wrap pos-${o.position || 'bc'}`;
  $('ly-wrap').style.scale = o.scale || 1;
  // Si comparte sitio con la tarjeta «sonando ahora», la letra se pone justo encima (o debajo) de ella.
  const w = state?.widget || {}, cardPos = /^(t|m|b)(l|c|r)$/.test(q.get('pos') || '') ? q.get('pos') : w.position || 'bl';
  const cardOn = showWidget && w.show !== false && !!cur;
  const same = cardOn && cardPos === (o.position || 'bc') && cardPos[0] !== 'm';
  $('ly-wrap').style.setProperty('--m', same ? `${Math.round(40 + ($('np').offsetHeight || 104) * (Number(q.get('scale')) || w.scale || 1) + 24)}px` : '60px');
  $('ly').className = `ly st-${o.style || 'karaoke'}`;
  $('ly').style.setProperty('--fg', o.color || '#fff');
  $('ly').style.setProperty('--hl', o.highlight || '#ffd34d');
  if (!o.show || !cur) { ly = null; lyFor = cur?.id && o.show ? lyFor : ''; return; }
  if (lyFor === cur.id) return;
  lyFor = cur.id; ly = null; lyLine = -2;
  fetch(`/api/music/lyrics?id=${encodeURIComponent(cur.id)}`).then(r => r.json()).then(r => { if (lyFor === cur.id && r.found) ly = r; }).catch(() => {});
}
function nowSec() {
  if (withAudio && ready) return player.getCurrentTime?.() || 0;
  return lyProgress.t + (state?.paused ? 0 : (performance.now() - lyProgress.at) / 1000);
}
function setLine(el, text, cls = '') {
  if (el.dataset.v === text + cls) return false;
  el.dataset.v = text + cls;
  el.textContent = text;
  el.className = `ly-line ${el.id === 'ly-cur' ? 'cur' : 'next'} ${cls}`;
  void el.offsetWidth; el.classList.add('in');
  return true;
}
function lyTick() {
  requestAnimationFrame(lyTick);
  const o = lyOpts(), box = $('ly');
  const usable = ly && (ly.synced || (o.plain && ly.plain));
  const visible = !!(o.show && state?.current && usable);
  box.classList.toggle('show', visible);
  box.classList.toggle('idle', visible && $('np').classList.contains('idle'));
  if (!visible) return;
  const t = nowSec() + (o.offsetMs || 0) / 1000;
  if (ly.synced) {
    const L = ly.lines;
    let i = -1;
    while (i + 1 < L.length && L[i + 1].t <= t) i++;
    const cur = L[i], next = L[i + 1];
    // Antes de la primera línea o en una pausa larga sin letra: ♪
    const gap = !cur || (!cur.text && (!next || next.t - t > 1));
    if (i !== lyLine) {
      lyLine = i;
      setLine($('ly-cur'), gap ? '♪ ♪ ♪' : cur.text, gap ? 'pause' : 'k');
      setLine($('ly-next'), next?.text || '');
    }
    if (!gap) {
      const end = next ? next.t : cur.t + 4;
      $('ly-cur').style.setProperty('--k', Math.max(0, Math.min(1, (t - cur.t) / Math.max(0.5, end - cur.t))).toFixed(3));
    }
  } else {
    // Sin tiempos: la letra pasa sola repartida a lo largo de la canción.
    const lines = ly.plain.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const d = state.current.duration || ly.duration || 180;
    const i = Math.min(lines.length - 1, Math.floor((t / d) * lines.length));
    if (i !== lyLine) { lyLine = i; setLine($('ly-cur'), lines[i] || '♪', ''); setLine($('ly-next'), lines[i + 1] || ''); }
  }
}
requestAnimationFrame(lyTick);

const setBar = (t, d) => { $('np-bar').style.width = d ? `${Math.min(100, (t / d) * 100)}%` : '0'; };

// Fuera de OBS el navegador puede bloquear el sonido hasta que se haga clic en la página.
function checkAutoplay() {
  setTimeout(() => {
    if (!state?.current || state.paused) return;
    const s = player.getPlayerState();
    if (s === YT.PlayerState.UNSTARTED || s === YT.PlayerState.CUED) $('unlock').classList.add('show');
  }, 2500);
}
$('unlock').onclick = () => { $('unlock').classList.remove('show'); player?.playVideo(); };

const ws = connect(msg => {
  if (msg.type === 'snapshot') state = msg.music;
  else if (msg.type === 'music') state = msg.state;
  else if (msg.type === 'musicProgress') { if (!withAudio && msg.id === state?.current?.id) { setBar(msg.t, msg.d); lyProgress = { t: msg.t, at: performance.now() }; } return; }
  else return;
  apply();
}, () => {}, withAudio ? '?role=music' : '');

if (withAudio) {
  setInterval(() => {
    if (!ready || !state?.current) return;
    const d = player.getDuration?.() || 0, t = player.getCurrentTime?.() || 0;
    setBar(t, d);
    ws.send({ type: 'musicProgress', id: state.current.id, t, d });
    if (d && reportedDuration !== state.current.id) { reportedDuration = state.current.id; post('duration', { id: state.current.id, seconds: d }); }
  }, 1000);

  window.onYouTubeIframeAPIReady = () => {
    player = new YT.Player('yt', {
      width: 320, height: 180,
      playerVars: { autoplay: 1, controls: 0, disablekb: 1, playsinline: 1, origin: location.origin },
      events: {
        onReady: () => { ready = true; apply(); },
        onStateChange: e => {
          if (e.data === YT.PlayerState.PLAYING) $('unlock').classList.remove('show');
          if (e.data === YT.PlayerState.ENDED && state?.current?.id === loadedId) post('ended', { id: loadedId });
        },
        onError: e => { if (loadedId) post('error', { id: loadedId, code: e.data }); }
      }
    });
  };
  const s = document.createElement('script');
  s.src = 'https://www.youtube.com/iframe_api';
  document.head.appendChild(s);
}
