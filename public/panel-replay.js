// Panel: repeticiones (búfer de repetición de OBS + directo en pequeño).
export function createReplayUi({ api, toast, run, esc, copy, debounce, obsConnected }) {
  const $ = s => document.querySelector(s);
  let rp = null, info = null, status = { state: 'idle' }, buffer = null;
  const save = debounce(() => api('PUT', '/api/replay', rp).catch(e => toast(e.message, true)), 400);
  const page = () => $('#page-replay').classList.contains('active');

  const binds = [
    ['#rp-corner', 'corner', 'text'], ['#rp-size', 'size', 'num'], ['#rp-ms', 'transitionMs', 'num'], ['#rp-speed', 'speed', 'num'],
    ['#rp-max', 'maxSec', 'num'], ['#rp-margin', 'margin', 'num'], ['#rp-label', 'label', 'text'], ['#rp-mute', 'muteReplay', 'check'],
    ['#rp-delay', 'saveDelaySec', 'num'],
    ['#rp-d2-multi', 'dota.multikill', 'check'], ['#rp-d2-min', 'dota.minMulti', 'num'], ['#rp-d2-fb', 'dota.firstBlood', 'check'], ['#rp-d2-rosh', 'dota.roshan', 'check']
  ];
  const get = k => k.split('.').reduce((o, x) => o?.[x], rp);
  const set = (k, v) => { const ks = k.split('.'), last = ks.pop(); ks.reduce((o, x) => o[x], rp)[last] = v; };
  for (const [sel, key, kind] of binds) {
    const el = $(sel);
    el.addEventListener(kind === 'check' || el.tagName === 'SELECT' ? 'change' : 'input', () => {
      if (!rp) return;
      const v = kind === 'check' ? el.checked : kind === 'num' ? Number(el.value) : el.value;
      if (kind === 'num' && !Number.isFinite(v)) return;
      set(key, v); save();
    });
  }
  function fill() {
    if (!rp) return;
    for (const [sel, key, kind] of binds) {
      const el = $(sel);
      if (document.activeElement === el) continue;
      if (kind === 'check') el.checked = !!get(key); else el.value = get(key) ?? '';
    }
    fillLists();
  }

  // Escenas y fuentes de OBS
  function fillLists() {
    const sc = $('#rp-scene'), so = $('#rp-source');
    if (!info?.scenes) {
      sc.innerHTML = `<option value="">${rp?.sceneName ? esc(rp.sceneName) : 'La que está en directo'}</option>`;
      so.innerHTML = `<option value="">${rp?.gameSource ? esc(rp.gameSource) : '— Conecta OBS —'}</option>`;
      return;
    }
    sc.innerHTML = `<option value="">La que está en directo (${esc(info.current)})</option>` + info.scenes.map(n => `<option${n === rp.sceneName ? ' selected' : ''}>${esc(n)}</option>`).join('');
    const items = info.items || [];
    const known = items.some(i => i.name === rp.gameSource);
    so.innerHTML = `<option value="">— Elige la fuente del juego —</option>` +
      (rp.gameSource && !known ? `<option selected>${esc(rp.gameSource)} (no está en esta escena)</option>` : '') +
      items.map(i => `<option value="${esc(i.name)}"${i.name === rp.gameSource ? ' selected' : ''}>${esc(i.name)}${/game_capture/.test(i.kind) ? ' 🎮' : ''}</option>`).join('');
  }
  async function load() {
    try {
      const r = await api('GET', '/api/replay');
      info = r.obs && !r.error ? r : null;
      buffer = info ? info.buffer : null;
      if (r.status) status = r.status;
      fillLists(); fillState();
      if (r.error) $('#rp-note').textContent = r.error;
    } catch { /* sin servidor */ }
  }
  $('#rp-scene').addEventListener('change', async e => {
    rp.sceneName = e.target.value; save();
    try { info = { ...info, ...(await api('GET', `/api/replay?scene=${encodeURIComponent(rp.sceneName)}`)) }; } catch { /* */ }
    fillLists();
  });
  $('#rp-source').addEventListener('change', e => { rp.gameSource = e.target.value.replace(/ \(no está en esta escena\)$/, ''); save(); fillState(); });
  $('#rp-reload').onclick = run(load);

  function fillState() {
    const pill = $('#rp-state'), note = $('#rp-note');
    const obs = obsConnected();
    $('#rp-obs-state').textContent = obs ? '✅ Conectado.' : '⚠️ Sin conectar.';
    $('#rp-buf-state').textContent = buffer === true ? '✅ Encendido.' : buffer === false ? '⚠️ Apagado.' : '';
    $('#rp-buf').style.display = buffer === false ? '' : 'none';
    const ready = obs && buffer && rp?.gameSource;
    if (status.state === 'saving') { pill.textContent = 'Guardando…'; pill.className = 'pill warn'; }
    else if (status.state === 'playing') { pill.textContent = 'Repitiendo'; pill.className = 'pill live'; }
    else if (status.state === 'error') { pill.textContent = 'Error'; pill.className = 'pill bad'; }
    else { pill.textContent = ready ? 'Lista' : 'Falta preparar'; pill.className = ready ? 'pill ok' : 'pill'; }
    note.textContent = status.state === 'error' ? status.error
      : !obs ? 'Conecta OBS para poder repetir.'
      : buffer === false ? 'El búfer de repetición de OBS está apagado.'
      : !rp?.gameSource ? 'Elige la fuente del juego.' : '';
    $('#rp-play').disabled = !obs || status.state === 'saving' || status.state === 'playing';
    $('#rp-stop').disabled = status.state !== 'playing';
  }

  $('#rp-play').onclick = run(async () => { await save.flush?.(); await api('POST', '/api/replay/play', { reason: $('#rp-reason').value }); });
  $('#rp-stop').onclick = run(() => api('POST', '/api/replay/stop'));
  $('#rp-buf').onclick = run(async () => { await api('POST', '/api/replay/buffer'); buffer = true; fillState(); toast('Búfer de repetición encendido.'); });

  const url = () => `${location.origin}/replay.html`;
  $('#rp-url').value = url();
  $('#rp-trigger').textContent = `${location.origin}/api/trigger/replay`;
  $('#rp-copy').onclick = () => copy(url());
  $('#rp-open').onclick = () => window.open(url(), '_blank');
  $('#rp-obs').onclick = run(async () => {
    if (!obsConnected()) { toast('Primero conecta OBS en Conexiones → OBS (o copia la URL a mano).', true); return; }
    const r = await api('POST', '/api/obs/add-source', { kind: 'replay' });
    toast(`${r.created ? 'Añadida' : 'Actualizada'} “${r.name}” en “${r.sceneName}”`);
  });

  // vista previa: la fuente de OBS en modo demostración (simula juego y repetición)
  new MutationObserver(() => {
    if (page() && !$('#rp-preview').getAttribute('src')) { $('#rp-preview').src = '/replay.html?demo=1'; load(); }
    else if (!page()) $('#rp-preview').removeAttribute('src');
  }).observe($('#page-replay'), { attributes: true, attributeFilter: ['class'] });

  function onMessage(msg) {
    if ((msg.type === 'snapshot' || msg.type === 'config') && msg.config?.replay && !save.pending()) { rp = structuredClone(msg.config.replay); fill(); }
    if (msg.type === 'snapshot' && msg.replayStatus) { status = msg.replayStatus; fillState(); }
    if (msg.type === 'replayStatus') { status = msg.status; fillState(); }
    if (msg.type === 'replayBuffer') { buffer = msg.active; fillState(); }
    if (msg.type === 'obsStatus') { fillState(); if (page()) load(); }
  }
  return { onMessage };
}
