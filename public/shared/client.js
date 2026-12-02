// Conexión WebSocket con reconexión automática.
// onStatus(open, closeCode): los códigos 4000+ los envía el servidor (p. ej. 4001 = sin autorización).
export function connect(onMessage, onStatus = () => {}, query = '') {
  let ws, timer;
  const api = {
    send(msg) { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); },
    get open() { return ws?.readyState === 1; }
  };
  const open = () => {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws${query}`);
    ws.onopen = () => onStatus(true, 0);
    ws.onmessage = e => { try { onMessage(JSON.parse(e.data)); } catch (err) { console.error(err); } };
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
