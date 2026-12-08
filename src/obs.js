import { EventEmitter } from 'node:events';
import OBSWebSocket from 'obs-websocket-js';

// Conexión opcional con OBS (obs-websocket v5, incluido en OBS 28+).
export class ObsBridge extends EventEmitter {
  constructor() {
    super();
    this.obs = new OBSWebSocket();
    this.status = { state: 'disconnected', version: '', error: '' };
    this.obs.on('ConnectionClosed', () => {
      if (this.status.state !== 'error') this.setStatus({ state: 'disconnected' });
    });
  }

  setStatus(patch) {
    Object.assign(this.status, patch);
    this.emit('status', { ...this.status });
  }

  async connect({ host, port, password }) {
    await this.disconnect();
    this.setStatus({ state: 'connecting', error: '' });
    try {
      const info = await this.obs.connect(`ws://${host}:${port}`, password || undefined, { rpcVersion: 1 });
      this.setStatus({ state: 'connected', version: info.obsWebSocketVersion, error: '' });
    } catch (err) {
      const msg = err.code === 4009 ? 'Contraseña de OBS incorrecta.' : `No se pudo conectar con OBS (${err.message || err.code}). ¿Está activado el servidor WebSocket en OBS?`;
      this.setStatus({ state: 'error', error: msg });
      throw new Error(msg);
    }
  }

  async disconnect() {
    try { await this.obs.disconnect(); } catch { /* sin conexión */ }
    this.setStatus({ state: 'disconnected', error: '' });
  }

  ensure() {
    if (this.status.state !== 'connected') throw new Error('OBS no está conectado.');
  }

  // Crea (o actualiza) una fuente de navegador en la escena actual.
  async upsertBrowserSource({ name, url, width, height, audio = false }) {
    this.ensure();
    const { currentProgramSceneName: sceneName } = await this.obs.call('GetCurrentProgramScene');
    const { inputs } = await this.obs.call('GetInputList');
    const settings = { url, width, height, shutdown: false, restart_when_active: false, reroute_audio: audio };
    if (inputs.some(i => i.inputName === name)) {
      await this.obs.call('SetInputSettings', { inputName: name, inputSettings: settings });
      return { created: false, sceneName };
    }
    await this.obs.call('CreateInput', { sceneName, inputName: name, inputKind: 'browser_source', inputSettings: settings, sceneItemEnabled: true });
    return { created: true, sceneName };
  }

  // Recarga todas las fuentes de navegador que apunten a esta app.
  async refreshSources(baseUrl) {
    this.ensure();
    const { inputs } = await this.obs.call('GetInputList', { inputKind: 'browser_source' });
    let count = 0;
    for (const i of inputs) {
      const { inputSettings } = await this.obs.call('GetInputSettings', { inputName: i.inputName });
      if (String(inputSettings.url || '').startsWith(baseUrl)) {
        await this.obs.call('PressInputPropertiesButton', { inputName: i.inputName, propertyName: 'refreshnocache' });
        count++;
      }
    }
    return count;
  }
}
