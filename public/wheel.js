// Ruleta para OBS (fuente de navegador de 1920x1080 con «Controlar audio mediante OBS»).
// Opciones: ?mute=1 sin sonidos · ?pos=tl|tc|tr|ml|cc|mr|bl|bc|br y ?scale=1.2 para ignorar lo elegido en el panel.
import { connect } from '/shared/client.js';
import { WheelView } from '/shared/wheel-view.js';

const q = new URLSearchParams(location.search);
const view = new WheelView(document.getElementById('root'), { sound: () => q.get('mute') !== '1' });
let first = true;

function place(cfg) {
  const pos = /^(t|m|b|c)(l|c|r)$/.test(q.get('pos') || '') ? q.get('pos') : cfg?.position;
  view.setPlacement(pos, Number(q.get('scale')) || cfg?.scale);
}

connect(msg => {
  if (msg.type === 'snapshot') {
    place(msg.config.wheels);
    view.apply(msg.wheel, !first);
    first = false;
  } else if (msg.type === 'config') place(msg.config.wheels);
  else if (msg.type === 'wheel') view.apply(msg.live, true);
});
