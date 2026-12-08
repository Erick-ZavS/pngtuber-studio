import { EventEmitter } from 'node:events';
import WebSocket from 'ws';

// Sala de moderadores en el receptor de Cloudflare (relay/): los moderadores abren su enlace
// privado (https://<receptor>/mod#r=<sala>&t=<clave>) desde cualquier lugar y sus acciones llegan
// aquí por WebSocket. El receptor solo reenvía mensajes; quién puede hacer qué lo decide esta app.
// Mensajes del receptor: { from: <conexión>, msg } · Mensajes hacia él: { to: <conexión>, msg }
export class ModRelay extends EventEmitter {
  constructor() {
    super();
    this.status = { state: 'off', error: '' };
    this.ws = null;
    this.stopped = true;
    this.retry = 0;
    this.timer = null;
  }

  setStatus(patch) {
    Object.assign(this.status, patch);
    this.emit('status', { ...this.status });
  }

  connect({ url, key, room }) {
    this.disconnect();
    if (!url || !key || !room) return;
    this.cfg = { url, key, room };
    this.stopped = false;
    this.retry = 0;
    this.open();
  }

  disconnect() {
    this.stopped = true;
    clearTimeout(this.timer);
    if (this.ws) { this.ws.removeAllListeners(); this.ws.on('error', () => {}); try { this.ws.close(); } catch { /* */ } this.ws = null; }
    this.setStatus({ state: 'off', error: '' });
  }

  send(to, msg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ to, msg }));
  }

  open() {
    if (this.stopped) return;
    const { url, key, room } = this.cfg;
    this.setStatus({ state: 'connecting' });
    const ws = new WebSocket(`${url.replace(/^http/, 'ws')}/room/${room}?role=app&key=${encodeURIComponent(key)}`);
    this.ws = ws;
    let alive = true;
    ws.on('open', () => {
      this.retry = 0;
      this.setStatus({ state: 'connected', error: '' });
      const beat = () => {
        if (this.ws !== ws) return;
        if (!alive) { ws.terminate(); return; }
        alive = false;
        ws.send('ping');
        ws.beat = setTimeout(beat, 30000);
      };
      beat();
    });
    ws.on('unexpected-response', (_req, res) => {
      let body = '';
      res.on('data', c => { body += c; });
      res.on('end', () => {
        let msg = `El receptor respondió ${res.statusCode}`;
        try { msg = JSON.parse(body).error || msg; } catch { /* */ }
        // 404: el receptor es de una versión anterior y no tiene salas de moderadores.
        if (res.statusCode === 404) msg = 'Tu receptor no tiene la pantalla de moderadores: vuelve a publicarlo (npx wrangler deploy en la carpeta relay/).';
        this.setStatus({ state: 'error', error: msg });
        if ([400, 401, 404, 503].includes(res.statusCode)) { this.stopped = true; this.ws = null; } else this.reconnect();
      });
    });
    ws.on('message', raw => {
      alive = true;
      const text = String(raw);
      if (text === 'pong') return;
      let m;
      try { m = JSON.parse(text); } catch { return; }
      if (m?.from && m.msg) this.emit('message', String(m.from), m.msg);
    });
    ws.on('close', () => {
      clearTimeout(ws.beat);
      if (this.ws !== ws || this.stopped) return;
      this.setStatus({ state: 'connecting', error: 'Reconectando con el receptor…' });
      this.reconnect();
    });
    ws.on('error', err => {
      if (this.ws === ws && ws.readyState !== WebSocket.OPEN && !this.stopped) this.setStatus({ error: `No se pudo conectar con el receptor (${err.code || err.message}).` });
    });
  }

  reconnect() {
    if (this.stopped) return;
    this.timer = setTimeout(() => this.open(), Math.min(60000, 2000 * 2 ** this.retry++));
  }
}
