// Repeticiones con el búfer de repetición de OBS.
// Al pedir una repetición:
//   1. OBS guarda los últimos segundos (SaveReplayBuffer → ReplayBufferSaved con la ruta del vídeo).
//   2. Una fuente multimedia «Onda - Repetición» justo debajo del juego lo reproduce a pantalla completa.
//   3. El juego en directo se encoge a una esquina con una animación suave (se mueve su transformación
//      en OBS unas 60 veces por segundo) y deja ver la repetición detrás.
//   4. Al acabar, el juego vuelve a su sitio y la repetición se oculta.
// El overlay /replay.html dibuja encima el marco del directo, la etiqueta «REPETICIÓN» y la barra de
// progreso, con la misma curva y duración para que todo se mueva a la vez.
import { EventEmitter } from 'node:events';

export const REPLAY_INPUT = 'Onda - Repetición';
const FPS = 60;
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2); // easeInOutCubic (= CSS cubic-bezier(.65,0,.35,1))
const sleep = ms => new Promise(r => setTimeout(r, ms));
const BOUNDS_NONE = 'OBS_BOUNDS_NONE';

export class ReplayDirector extends EventEmitter {
  // deps: { obs: ObsBridge, cfg: () => config.replay, broadcast }
  constructor(deps) {
    super();
    this.deps = deps;
    this.busy = false;
    this.live = null;   // repetición en curso: { scene, gameId, mediaId, orig, endTimer, ... }
    this.waiters = [];  // promesas esperando ReplayBufferSaved
    this.status = { state: 'idle', reason: '', error: '' };
    this.lastEndAt = 0; // cuándo terminó la última repetición (lo anterior del búfer es esa repetición, no juego)
    const ws = deps.obs.obs;
    ws.on('ReplayBufferSaved', e => { for (const w of this.waiters.splice(0)) w(e.savedReplayPath); });
    ws.on('MediaInputPlaybackEnded', e => { if (this.live && e.inputName === REPLAY_INPUT) this.finish(); });
    ws.on('ReplayBufferStateChanged', e => this.deps.broadcast({ type: 'replayBuffer', active: !!e.outputActive }));
  }
  get obs() { return this.deps.obs.obs; }
  setStatus(patch) {
    this.status = { ...this.status, ...patch };
    this.deps.broadcast({ type: 'replayStatus', status: this.status });
  }

  // ---------------- información para el panel ----------------
  async info(sceneName = this.deps.cfg().sceneName) {
    this.deps.obs.ensure();
    const [{ outputActive }, { scenes, currentProgramSceneName }] = await Promise.all([
      this.obs.call('GetReplayBufferStatus').catch(() => ({ outputActive: null })),
      this.obs.call('GetSceneList')
    ]);
    const scene = sceneName || currentProgramSceneName;
    let items = [];
    try {
      const r = await this.obs.call('GetSceneItemList', { sceneName: scene });
      items = r.sceneItems.filter(i => i.sourceName !== REPLAY_INPUT && i.inputKind !== 'browser_source')
        .map(i => ({ name: i.sourceName, kind: i.inputKind || (i.isGroup ? 'group' : 'scene') })).reverse();
    } catch { /* escena borrada */ }
    return { buffer: outputActive, scenes: scenes.map(s => s.sceneName).reverse(), current: currentProgramSceneName, scene, items };
  }

  async startBuffer() {
    this.deps.obs.ensure();
    try { await this.obs.call('StartReplayBuffer'); } catch (e) {
      throw new Error(/not active|configured|disabled/i.test(e.message || '') || e.code === 501
        ? 'Activa el búfer de repetición en OBS: Ajustes → Salida → Búfer de repetición.'
        : `OBS no pudo iniciar el búfer de repetición (${e.message}).`);
    }
  }

  // ---------------- repetición ----------------
  // Pide una repetición. delaySec: esperar antes de guardar (para que la jugada entre entera).
  async play({ reason = '', delaySec = 0 } = {}) {
    const c = this.deps.cfg();
    if (this.busy) throw new Error('Ya hay una repetición en marcha.');
    this.deps.obs.ensure();
    if (!c.gameSource) throw new Error('Elige primero la fuente del juego en Dota 2 → Repeticiones.');
    this.busy = true;
    this.setStatus({ state: 'saving', reason, error: '' });
    try {
      const { outputActive } = await this.obs.call('GetReplayBufferStatus');
      if (!outputActive) {
        await this.startBuffer();
        throw new Error('El búfer de repetición estaba apagado: ya lo encendí. La próxima jugada ya se podrá repetir.');
      }
      if (delaySec > 0) await sleep(delaySec * 1000);
      const file = await this.save();
      await this.show(file, reason, Date.now());
    } catch (e) {
      this.busy = false;
      await this.restore().catch(() => {});
      this.setStatus({ state: 'error', error: e.message });
      throw e;
    }
  }

  async save() {
    const got = new Promise(resolve => { this.waiters.push(resolve); setTimeout(() => resolve(null), 8000); });
    await this.obs.call('SaveReplayBuffer');
    let file = await got;
    if (!file) file = (await this.obs.call('GetLastReplayBufferReplay').catch(() => ({}))).savedReplayPath;
    if (!file) throw new Error('OBS no avisó de dónde guardó la repetición.');
    return file;
  }

  async show(file, reason, savedAt) {
    const c = this.deps.cfg();
    const { currentProgramSceneName } = await this.obs.call('GetCurrentProgramScene');
    const scene = c.sceneName || currentProgramSceneName;
    let gameId;
    try { ({ sceneItemId: gameId } = await this.obs.call('GetSceneItemId', { sceneName: scene, sourceName: c.gameSource })); }
    catch { throw new Error(`No encuentro «${c.gameSource}» en la escena «${scene}».`); }
    const { baseWidth: W, baseHeight: H } = await this.obs.call('GetVideoSettings');

    // Fuente multimedia de la repetición, justo debajo del juego y a pantalla completa.
    const settings = { local_file: file, is_local_file: true, looping: false, restart_on_activate: true, close_when_inactive: true, hw_decode: true, speed_percent: c.speed, clear_on_media_end: false };
    const { inputs } = await this.obs.call('GetInputList');
    if (!inputs.some(i => i.inputName === REPLAY_INPUT)) {
      await this.obs.call('CreateInput', { sceneName: scene, inputName: REPLAY_INPUT, inputKind: 'ffmpeg_source', inputSettings: settings, sceneItemEnabled: false });
    } else await this.obs.call('SetInputSettings', { inputName: REPLAY_INPUT, inputSettings: settings });
    let mediaId;
    try { ({ sceneItemId: mediaId } = await this.obs.call('GetSceneItemId', { sceneName: scene, sourceName: REPLAY_INPUT })); }
    catch { ({ sceneItemId: mediaId } = await this.obs.call('CreateSceneItem', { sceneName: scene, sourceName: REPLAY_INPUT, sceneItemEnabled: false })); }
    await this.obs.call('SetInputMute', { inputName: REPLAY_INPUT, inputMuted: c.muteReplay });
    await this.obs.call('SetSceneItemTransform', { sceneName: scene, sceneItemId: mediaId, sceneItemTransform: {
      positionX: 0, positionY: 0, alignment: 5, rotation: 0, boundsType: 'OBS_BOUNDS_SCALE_INNER', boundsAlignment: 0, boundsWidth: W, boundsHeight: H,
      cropLeft: 0, cropRight: 0, cropTop: 0, cropBottom: 0 } });
    await this.placeBelow(scene, mediaId, gameId);

    const { sceneItemTransform: orig } = await this.obs.call('GetSceneItemTransform', { sceneName: scene, sceneItemId: gameId });
    this.live = { scene, gameId, mediaId, orig, W, H };
    await this.obs.call('SetSceneItemEnabled', { sceneName: scene, sceneItemId: mediaId, sceneItemEnabled: true });

    // Duración real del vídeo guardado (tarda un poco en abrirse).
    let mediaMs = 0;
    for (let i = 0; i < 10 && !mediaMs; i++) {
      const st = await this.obs.call('GetMediaInputStatus', { inputName: REPLAY_INPUT }).catch(() => ({}));
      mediaMs = Number(st.mediaDuration) > 0 ? Number(st.mediaDuration) : 0;
      if (!mediaMs) await sleep(120);
    }
    // Qué parte del vídeo se ve: el final (ahí está la jugada) y nunca lo grabado durante la repetición
    // anterior, porque el búfer graba el directo y repetiría la repetición (y esa, la anterior…).
    const speed = c.speed / 100;
    let startMs = 0;
    if (mediaMs) {
      if (c.maxSec) startMs = Math.max(startMs, mediaMs - c.maxSec * 1000 * speed);
      if (this.lastEndAt) startMs = Math.max(startMs, mediaMs - (savedAt - this.lastEndAt));
      if (mediaMs - startMs < 1500) {
        await this.obs.call('SetSceneItemEnabled', { sceneName: scene, sceneItemId: mediaId, sceneItemEnabled: false }).catch(() => {});
        this.live = null;
        throw new Error('No hay ninguna jugada nueva desde la última repetición. Juega unos segundos y vuelve a intentarlo.');
      }
      if (startMs > 0) await this.obs.call('SetMediaInputCursor', { inputName: REPLAY_INPUT, mediaCursor: Math.round(startMs) }).catch(() => {});
    }
    await sleep(300); // que el vídeo empiece antes de destapar (sin fotograma negro)

    // Duración en pantalla: lo que queda del vídeo a la velocidad elegida.
    let durMs = mediaMs ? (mediaMs - startMs) / speed : 15000;
    if (c.maxSec) durMs = Math.min(durMs, c.maxSec * 1000);
    durMs = Math.max(durMs, c.transitionMs * 2 + 1000);

    const rect = this.pipRect(orig, W, H, c);
    this.live.rect = rect;
    this.setStatus({ state: 'playing', reason });
    this.deps.broadcast({ type: 'replay', phase: 'in', reason, label: c.label, canvas: { w: W, h: H }, from: this.fullRect(orig), rect: rect.box, ms: c.transitionMs, durMs, corner: c.corner });
    await this.animate(orig, rect, c.transitionMs, false);
    this.live.endTimer = setTimeout(() => this.finish(), Math.max(0, durMs - c.transitionMs));
  }

  // Coloca la repetición justo debajo del juego.
  async placeBelow(scene, mediaId, gameId) {
    const list = async () => (await this.obs.call('GetSceneItemList', { sceneName: scene })).sceneItems;
    let items = await list();
    const idx = id => items.find(i => i.sceneItemId === id)?.sceneItemIndex ?? 0;
    if (idx(mediaId) > idx(gameId)) {
      await this.obs.call('SetSceneItemIndex', { sceneName: scene, sceneItemId: mediaId, sceneItemIndex: idx(gameId) });
      items = await list();
    }
    if (idx(mediaId) < idx(gameId) - 1) {
      await this.obs.call('SetSceneItemIndex', { sceneName: scene, sceneItemId: mediaId, sceneItemIndex: idx(gameId) - 1 });
    }
  }

  // Tamaño en pantalla del juego tal como está (con bounds o con escala).
  size(t) {
    return t.boundsType && t.boundsType !== BOUNDS_NONE ? { w: t.boundsWidth, h: t.boundsHeight } : { w: t.width, h: t.height };
  }
  // Esquina superior izquierda real según la alineación de OBS (1 izq., 2 der., 4 arriba, 8 abajo).
  topLeft(t, w, h) {
    const a = t.alignment ?? 5;
    return { x: t.positionX - (a & 1 ? 0 : a & 2 ? w : w / 2), y: t.positionY - (a & 4 ? 0 : a & 8 ? h : h / 2) };
  }
  fullRect(t) {
    const { w, h } = this.size(t), tl = this.topLeft(t, w, h);
    return { x: tl.x, y: tl.y, w, h };
  }
  pipRect(t, W, H, c) {
    const { w, h } = this.size(t);
    const k = (W * c.size) / (w || W);
    const pw = w * k, ph = h * k, m = c.margin;
    const x = c.corner.endsWith('l') ? m : W - m - pw;
    const y = c.corner.startsWith('t') ? m : H - m - ph;
    return { k, box: { x, y, w: pw, h: ph } };
  }

  // Mueve el juego entre su sitio y la esquina. back = de la esquina a su sitio.
  async animate(orig, rect, ms, back) {
    const { scene, gameId } = this.live;
    const { w, h } = this.size(orig);
    const a = this.topLeft(orig, w, h), b = rect.box;
    const bounds = orig.boundsType && orig.boundsType !== BOUNDS_NONE;
    const frames = Math.max(2, Math.round((ms / 1000) * FPS));
    const t0 = Date.now();
    for (let f = 1; f <= frames; f++) {
      const p = ease(back ? 1 - f / frames : f / frames);
      const k = 1 + (rect.k - 1) * p;
      const cw = w * k, ch = h * k;
      const x = a.x + (b.x - a.x) * p, y = a.y + (b.y - a.y) * p;
      const al = orig.alignment ?? 5;
      const tr = {
        positionX: x + (al & 1 ? 0 : al & 2 ? cw : cw / 2),
        positionY: y + (al & 4 ? 0 : al & 8 ? ch : ch / 2),
        ...(bounds ? { boundsWidth: cw, boundsHeight: ch } : { scaleX: orig.scaleX * k, scaleY: orig.scaleY * k })
      };
      await this.obs.call('SetSceneItemTransform', { sceneName: scene, sceneItemId: gameId, sceneItemTransform: tr }).catch(() => {});
      const wait = t0 + (f * ms) / frames - Date.now();
      if (wait > 0) await sleep(wait);
    }
  }

  // Fin (por tiempo, porque acabó el vídeo o a mano).
  async finish() {
    const l = this.live;
    if (!l || l.ending) return;
    l.ending = true;
    clearTimeout(l.endTimer);
    const c = this.deps.cfg();
    this.deps.broadcast({ type: 'replay', phase: 'out', ms: c.transitionMs, from: this.fullRect(l.orig), rect: l.rect?.box, canvas: { w: l.W, h: l.H } });
    try {
      if (l.rect) await this.animate(l.orig, l.rect, c.transitionMs, true);
    } finally {
      await this.restore().catch(() => {});
      this.lastEndAt = Date.now();
      this.busy = false;
      this.setStatus({ state: 'idle', reason: '' });
      this.deps.broadcast({ type: 'replay', phase: 'done' });
    }
  }

  // Deja todo como estaba: el juego en su sitio exacto y la repetición oculta.
  async restore() {
    const l = this.live;
    if (!l) return;
    this.live = null;
    const { positionX, positionY, scaleX, scaleY, boundsWidth, boundsHeight } = l.orig;
    const bounds = l.orig.boundsType && l.orig.boundsType !== BOUNDS_NONE;
    await this.obs.call('SetSceneItemTransform', { sceneName: l.scene, sceneItemId: l.gameId, sceneItemTransform: { positionX, positionY, ...(bounds ? { boundsWidth, boundsHeight } : { scaleX, scaleY }) } }).catch(() => {});
    await this.obs.call('SetSceneItemEnabled', { sceneName: l.scene, sceneItemId: l.mediaId, sceneItemEnabled: false }).catch(() => {});
  }

  stop() {
    if (!this.live) throw new Error('No hay ninguna repetición en marcha.');
    return this.finish();
  }
}
