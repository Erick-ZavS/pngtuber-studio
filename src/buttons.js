// Botonera: botones que hacen algo en OBS (cambiar de escena, mostrar u ocultar una fuente,
// activar un filtro de censura, silenciar un audio). Con «returnSec» se deshace solo pasados X segundos;
// pulsarlo otra vez mientras tanto lo deshace en el acto.
export class ButtonDeck {
  // deps: { obs: ObsBridge, cfg: () => config.buttons, broadcast(msg) }
  constructor(deps) {
    this.deps = deps;
    this.returns = new Map(); // id -> { timer, undo(), until }
    this.active = {};         // id -> true/false (¿está «encendido» ahora?)
    this.scene = '';
    this.refreshTimer = null;
    const o = deps.obs.obs;
    for (const ev of ['SceneItemEnableStateChanged', 'SourceFilterEnableStateChanged', 'InputMuteStateChanged', 'SceneListChanged']) o.on(ev, () => this.refreshSoon());
    o.on('CurrentProgramSceneChanged', e => { this.scene = e.sceneName; this.refreshSoon(); });
    deps.obs.on('status', s => { if (s.state === 'connected') this.refreshSoon(); else this.publish(); });
  }
  get obs() { return this.deps.obs.obs; }
  connected() { return this.deps.obs.status.state === 'connected'; }

  // Lo que hay en OBS, para elegir en el panel: escenas con sus fuentes, audios y filtros.
  async layout() {
    this.deps.obs.ensure();
    const { scenes, currentProgramSceneName } = await this.obs.call('GetSceneList');
    this.scene = currentProgramSceneName;
    const out = { scenes: [], inputs: [], filters: {}, current: currentProgramSceneName };
    const sources = new Set();
    for (const s of [...scenes].reverse()) { // OBS las da al revés de como se ven
      const { sceneItems } = await this.obs.call('GetSceneItemList', { sceneName: s.sceneName });
      out.scenes.push({ name: s.sceneName, items: sceneItems.map(i => i.sourceName) });
      sources.add(s.sceneName);
      for (const i of sceneItems) sources.add(i.sourceName);
    }
    const { inputs } = await this.obs.call('GetInputList');
    for (const i of inputs) {
      sources.add(i.inputName);
      // Solo las que tienen audio (las demás fallan al preguntar si están silenciadas).
      try { await this.obs.call('GetInputMute', { inputName: i.inputName }); out.inputs.push(i.inputName); } catch { /* sin audio */ }
    }
    for (const name of sources) {
      try {
        const { filters } = await this.obs.call('GetSourceFilterList', { sourceName: name });
        if (filters.length) out.filters[name] = filters.map(f => f.filterName);
      } catch { /* no admite filtros */ }
    }
    return out;
  }

  async itemId(scene, source) {
    return (await this.obs.call('GetSceneItemId', { sceneName: scene, sourceName: source })).sceneItemId;
  }
  // ¿Está «encendido» el botón? (escena actual, fuente visible, filtro activo, audio silenciado)
  async isOn(b) {
    if (b.action === 'scene') return !!b.target && this.scene === b.target;
    if (b.action === 'source') {
      const id = await this.itemId(b.scene, b.target);
      return (await this.obs.call('GetSceneItemEnabled', { sceneName: b.scene, sceneItemId: id })).sceneItemEnabled;
    }
    if (b.action === 'filter') return (await this.obs.call('GetSourceFilter', { sourceName: b.target, filterName: b.filter })).filterEnabled;
    if (b.action === 'mute') return (await this.obs.call('GetInputMute', { inputName: b.target })).inputMuted;
    return false;
  }
  async set(b, on) {
    if (b.action === 'source') {
      const id = await this.itemId(b.scene, b.target);
      await this.obs.call('SetSceneItemEnabled', { sceneName: b.scene, sceneItemId: id, sceneItemEnabled: on });
    } else if (b.action === 'filter') await this.obs.call('SetSourceFilterEnabled', { sourceName: b.target, filterName: b.filter, filterEnabled: on });
    else if (b.action === 'mute') await this.obs.call('SetInputMute', { inputName: b.target, inputMuted: on });
  }

  find(id) {
    const b = this.deps.cfg().items.find(x => x.id === id);
    if (!b) throw new Error('Ese botón no existe.');
    return b;
  }

  async press(id) {
    const b = this.find(id);
    this.deps.obs.ensure();
    if (!b.target) throw new Error(`El botón «${b.name}» no tiene nada elegido en OBS: edítalo.`);
    if (b.action === 'filter' && !b.filter) throw new Error(`Elige el filtro del botón «${b.name}».`);
    if (b.action === 'source' && !b.scene) throw new Error(`Elige la escena de la fuente del botón «${b.name}».`);
    // Pulsado otra vez mientras espera para deshacerse: se deshace ya.
    const pending = this.returns.get(id);
    if (pending) { await this.undo(id); return this.state(); }

    let undo = null;
    if (b.action === 'scene') {
      const { currentProgramSceneName: before } = await this.obs.call('GetCurrentProgramScene');
      if (before === b.target) return this.state();
      await this.obs.call('SetCurrentProgramScene', { sceneName: b.target });
      this.scene = b.target;
      undo = async () => { if (this.scene === b.target) { await this.obs.call('SetCurrentProgramScene', { sceneName: before }); this.scene = before; } };
    } else {
      const was = await this.isOn(b);
      const next = b.mode === 'on' ? true : b.mode === 'off' ? false : !was;
      if (next !== was) await this.set(b, next);
      undo = () => this.set(b, was);
    }
    if (b.returnSec > 0 && undo) {
      const timer = setTimeout(() => this.undo(id).catch(e => console.warn('[botonera]', e.message)), b.returnSec * 1000);
      this.returns.set(id, { timer, undo, until: Date.now() + b.returnSec * 1000 });
    }
    this.refreshSoon();
    return this.state();
  }
  async undo(id) {
    const r = this.returns.get(id);
    if (!r) return;
    clearTimeout(r.timer);
    this.returns.delete(id);
    try { await r.undo(); } finally { this.refreshSoon(); }
  }

  refreshSoon() {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => this.refresh().catch(() => this.publish()), 150);
  }
  async refresh() {
    if (!this.connected()) return this.publish();
    if (!this.scene) this.scene = (await this.obs.call('GetCurrentProgramScene')).currentProgramSceneName;
    const active = {};
    for (const b of this.deps.cfg().items) {
      try { active[b.id] = b.target ? await this.isOn(b) : false; } catch { active[b.id] = null; } // null = no existe en OBS
    }
    this.active = active;
    this.publish();
  }
  state() {
    const returns = {};
    for (const [id, r] of this.returns) returns[id] = r.until;
    return { connected: this.connected(), scene: this.scene, active: this.active, returns };
  }
  publish() { this.deps.broadcast({ type: 'buttonsState', state: this.state() }); }
}
