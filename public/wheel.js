// Ruleta para OBS (fuente de navegador de 1920x1080 con «Controlar audio mediante OBS»).
// También muestra el contador de tiempo de las ruletas de tiempo.
// Opciones: ?mute=1 sin sonidos · ?pos=tl|tc|tr|ml|cc|mr|bl|bc|br y ?scale=1.2 para ignorar lo elegido en el panel
//           ?timer=0 sin contador · ?wheel=0 solo el contador (para ponerlo en otra escena)
import { connect } from '/shared/client.js';
import { WheelView } from '/shared/wheel-view.js';
import { TimerView } from '/shared/timer-view.js';

const q = new URLSearchParams(location.search);
const sound = () => q.get('mute') !== '1';
const root = document.getElementById('root');
const view = q.get('wheel') !== '0' ? new WheelView(root, { sound }) : null;
const timer = q.get('timer') !== '0' ? new TimerView(root, { sound }) : null;
let first = true;

function place(cfg) {
  const pos = /^(t|m|b|c)(l|c|r)$/.test(q.get('pos') || '') ? q.get('pos') : cfg?.position;
  view?.setPlacement(pos, Number(q.get('scale')) || cfg?.scale);
  timer?.setConfig(cfg?.timer);
}

connect(msg => {
  if (msg.type === 'snapshot') {
    place(msg.config.wheels);
    view?.apply(msg.wheel, !first);
    timer?.apply(msg.timer, msg.now, !first);
    first = false;
  } else if (msg.type === 'config') place(msg.config.wheels);
  else if (msg.type === 'wheel') view?.apply(msg.live, true);
  else if (msg.type === 'timer') timer?.apply(msg.timer, msg.now, true);
});
