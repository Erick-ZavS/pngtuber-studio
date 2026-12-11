// Left 4 Dead 2 para OBS (fuente de navegador, solo audio): suena el efecto o la música de cada evento.
// La música del Tank y del final suena en bucle hasta que el Tank muere, el final termina o empieza otra ronda.
// ?debug=1 muestra qué está sonando.
import { connect } from '/shared/client.js';
import { playSound, playMusic } from '/shared/alert-sfx.js';
import { L4D2_EVENTS } from '/shared/defaults.js';

const META = Object.fromEntries(L4D2_EVENTS.map(e => [e.key, e]));
const now = document.getElementById('now');
document.body.classList.toggle('debug', new URLSearchParams(location.search).get('debug') === '1');
let cfg = null, music = null; // music: { key, player }

// Sin clic previo, el navegador normal no deja sonar nada (OBS sí).
const ctx = new AudioContext();
if (ctx.state === 'suspended') {
  const u = document.getElementById('unlock');
  u.classList.add('show');
  u.onclick = () => { ctx.resume(); u.classList.remove('show'); };
}

function stopMusic() {
  if (!music) return;
  music.player.stop();
  music = null;
  now.textContent = '';
}
function onEvent(key) {
  if (key === 'stop') { stopMusic(); return; }
  if (!cfg?.enabled) return;
  // ¿Este evento termina la música que está sonando?
  if (music && (META[music.key]?.stop || []).includes(key)) stopMusic();
  const e = cfg.events?.[key];
  if (!e?.enabled) return;
  if (e.sound) playSound(e.sound, cfg.volume);
  if (e.music) {
    if (music?.key === key) return; // ya suena
    stopMusic();
    music = { key, player: playMusic(e.music, cfg.musicVolume) };
    now.textContent = `🎶 ${META[key]?.label || key}`;
  }
  if (!e.music) now.textContent = `${META[key]?.icon || ''} ${META[key]?.label || key}`;
}

connect(msg => {
  if ((msg.type === 'snapshot' || msg.type === 'config') && msg.config?.games?.l4d2) {
    cfg = msg.config.games.l4d2;
    if (!cfg.enabled) stopMusic();
  }
  if (msg.type === 'l4d2Event') onEvent(msg.key);
});
