// Overlay de alertas para OBS (fuente de navegador de 1920x1080).
// Parámetros opcionales: ?types=follow,sub (solo esos tipos)  ?mute=1 (sin sonido)
import { connect } from '/shared/client.js';
import { AlertPlayer, ALERT_CANVAS } from '/shared/alert-view.js';

const q = new URLSearchParams(location.search);
const only = q.get('types') ? new Set(q.get('types').split(',')) : null;
const stage = document.getElementById('stage');
let config = null;

const player = new AlertPlayer(stage, { getConfig: () => config?.alerts, sound: () => q.get('mute') !== '1' });

// Escalar el lienzo de 1920x1080 al tamaño de la ventana (en OBS normalmente es 1:1).
function fit() {
  const s = Math.min(innerWidth / ALERT_CANVAS.width, innerHeight / ALERT_CANVAS.height) || 1;
  stage.style.transform = `scale(${s})`;
}
addEventListener('resize', fit);
fit();

connect(msg => {
  switch (msg.type) {
    case 'snapshot':
      config = msg.config;
      player.setPaused(msg.alertsPaused);
      break;
    case 'config': config = msg.config; break;
    case 'alert':
      if (!only || only.has(msg.alert.type)) player.enqueue(msg.alert);
      break;
    case 'alertControl':
      if (msg.action === 'skip') player.skip();
      else if (msg.action === 'clear') player.clear();
      else player.setPaused(msg.paused);
      break;
  }
});
