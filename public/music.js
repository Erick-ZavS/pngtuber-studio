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
  else if (msg.type === 'musicProgress') { if (!withAudio && msg.id === state?.current?.id) setBar(msg.t, msg.d); return; }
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
