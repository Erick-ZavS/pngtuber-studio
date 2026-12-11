// Conexión WebSocket con reconexión automática.
// onStatus(open, closeCode): los códigos 4000+ los envía el servidor (p. ej. 4001 = sin autorización).
//
// En las fuentes de OBS también se encarga de «Ocultar overlays» (botón del panel o Stream Deck):
// la página entera se desvanece mientras esté activado. El panel (<html data-panel>) no se oculta.
const overlayPage = !document.documentElement.hasAttribute('data-panel');
function setHidden(hidden) {
  if (!overlayPage) return;
  if (!document.getElementById('onda-hide-style')) {
    const st = document.createElement('style');
    st.id = 'onda-hide-style';
    st.textContent = 'html.onda-hidden body{opacity:0!important;visibility:hidden;transition:opacity .35s,visibility 0s .35s}html body{transition:opacity .35s}';
    document.head.append(st);
  }
  document.documentElement.classList.toggle('onda-hidden', !!hidden);
}

export function connect(onMessage, onStatus = () => {}, query = '') {
  let ws, timer;
  const api = {
    send(msg) { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); },
    get open() { return ws?.readyState === 1; }
  };
  const open = () => {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws${query}`);
    ws.onopen = () => onStatus(true, 0);
    ws.onmessage = e => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === 'snapshot' && 'overlaysHidden' in msg) setHidden(msg.overlaysHidden);
        else if (msg.type === 'overlaysHidden') setHidden(msg.hidden);
        onMessage(msg);
      } catch (err) { console.error(err); }
    };
    ws.onclose = e => {
      onStatus(false, e.code);
      clearTimeout(timer);
      timer = setTimeout(open, e.code >= 4000 ? 10000 : 1000);
    };
    ws.onerror = () => ws.close();
  };
  open();
  return api;
}
