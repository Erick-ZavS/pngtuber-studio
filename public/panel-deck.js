// Panel · Botonera: botones grandes que cambian de escena, censuran, muestran fuentes o silencian audios en OBS.
import { BUTTON_TEMPLATES } from '/features/buttons/config.js';

const ACTIONS = {
  scene: 'Cambiar a una escena',
  source: 'Mostrar u ocultar una fuente',
  filter: 'Activar un filtro (censura, desenfoque…)',
  mute: 'Silenciar un audio'
};
const MODES = { toggle: 'Alternar (cada pulsación cambia)', on: 'Solo activar', off: 'Solo desactivar' };
const MODE_WORDS = { source: ['Mostrar', 'Ocultar'], filter: ['Activar', 'Desactivar'], mute: ['Silenciar', 'Quitar silencio'] };

export function createDeckUi({ api, toast, run, esc, debounce, obsConnected }) {
  const $ = s => document.querySelector(s);
  let deck = null, state = { connected: false, active: {}, returns: {} }, editing = false, sel = -1, layout = null;
  const save = debounce(() => api('PUT', '/api/buttons', deck).catch(e => toast(e.message, true)), 400);
  const newId = () => `b${Math.random().toString(36).slice(2, 9)}`;

  $('#dk-templates').innerHTML = BUTTON_TEMPLATES.map((t, i) => `<button class="btn sm" data-tpl="${i}">${t.emoji} ${esc(t.name)}</button>`).join('');
  $('#dk-templates').onclick = e => {
    const b = e.target.closest('[data-tpl]'); if (!b || !deck) return;
    deck.items.push({ ...structuredClone(BUTTON_TEMPLATES[+b.dataset.tpl]), id: newId(), scene: '', filter: BUTTON_TEMPLATES[+b.dataset.tpl].filter || '', mode: BUTTON_TEMPLATES[+b.dataset.tpl].mode || 'toggle' });
    sel = deck.items.length - 1; render(); save();
  };
  $('#dk-add').onclick = () => {
    if (!deck) return;
    deck.items.push({ id: newId(), name: 'Botón', emoji: '⭐', color: '#7c6cff', action: 'scene', scene: '', target: '', filter: '', mode: 'toggle', returnSec: 0 });
    sel = deck.items.length - 1; render(); save();
  };
  $('#dk-edit').onclick = () => {
    editing = !editing; if (!editing) sel = -1;
    if (editing && !layout) loadLayout();
    render();
  };
  $('#dk-size').onchange = e => { if (deck) { deck.size = e.target.value; render(); save(); } };
  $('#dk-confirm').onchange = e => { if (deck) { deck.confirmScenes = e.target.checked; save(); } };

  async function loadLayout() {
    if (!obsConnected()) { layout = null; renderEditor(); return; }
    try { layout = await api('GET', '/api/buttons/obs'); } catch (e) { layout = null; toast(e.message, true); }
    renderEditor();
  }

  // Lo que hace el botón, en palabras.
  function describe(b) {
    if (!b.target) return 'Sin configurar';
    if (b.action === 'scene') return `Escena «${b.target}»${b.returnSec ? ` · vuelve en ${b.returnSec} s` : ''}`;
    const verb = b.mode === 'toggle' ? 'Alterna' : MODE_WORDS[b.action][b.mode === 'on' ? 0 : 1];
    const what = b.action === 'filter' ? `«${b.filter}» de «${b.target}»` : `«${b.target}»`;
    return `${verb} ${what}${b.returnSec ? ` · ${b.returnSec} s` : ''}`;
  }

  function render() {
    if (!deck) return;
    $('#dk-size').value = deck.size; $('#dk-confirm').checked = deck.confirmScenes;
    $('#dk-edit').textContent = editing ? '✔ Listo' : '✏️ Editar';
    $('#dk-add-row').hidden = !editing;
    const pill = $('#dk-obs');
    pill.textContent = state.connected ? `OBS · ${state.scene || 'conectado'}` : 'OBS sin conectar';
    pill.className = `pill ${state.connected ? 'ok' : 'warn'}`;
    const g = $('#dk-grid');
    g.className = `deck size-${deck.size}${editing ? ' editing' : ''}`;
    g.innerHTML = !deck.items.length ? `<p class="small muted">Aún no hay botones. Pulsa <b>✏️ Editar</b> para crear el primero (hay plantillas: Ya vuelvo, Censura, Silenciar mic…).</p>`
      : deck.items.map((b, i) => {
        const on = state.active[b.id], missing = on === null, until = state.returns[b.id];
        return `<button class="dk-btn${on ? ' on' : ''}${missing ? ' missing' : ''}${i === sel && editing ? ' sel' : ''}" data-i="${i}" style="--c:${esc(b.color)}" title="${esc(describe(b))}">
          <span class="dk-emoji">${esc(b.emoji)}</span><span class="dk-name">${esc(b.name)}</span>
          <span class="dk-sub">${esc(missing ? 'No existe en OBS' : describe(b))}</span>
          ${until ? `<span class="dk-timer" data-until="${until}"></span>` : ''}
        </button>`;
      }).join('');
    tickTimers();
    // No rehacer el editor mientras escribes en él (llegan estados de OBS a menudo).
    if (!$('#dk-editor').contains(document.activeElement) || $('#dk-editor').hidden) renderEditor();
  }
  function tickTimers() {
    for (const t of document.querySelectorAll('.dk-timer')) {
      const left = Math.max(0, Math.ceil((Number(t.dataset.until) - Date.now()) / 1000));
      t.textContent = left ? `${left}s` : '';
    }
  }
  setInterval(tickTimers, 500);

  $('#dk-grid').onclick = run(async e => {
    const el = e.target.closest('[data-i]'); if (!el || !deck) return;
    const i = +el.dataset.i, b = deck.items[i];
    if (editing) { sel = i; if (!layout) loadLayout(); render(); renderEditor(); return; }
    if (deck.confirmScenes && b.action === 'scene' && !confirm(`¿Cambiar a la escena «${b.target}»?`)) return;
    if (!obsConnected()) { toast('Conecta OBS primero (Conexiones → OBS).', true); return; }
    el.classList.add('press');
    try { state = await api('POST', `/api/buttons/${b.id}/press`); } finally { setTimeout(() => el.classList.remove('press'), 200); }
    render();
  });

  function options(list, cur, empty = '— Elige —') {
    const has = list.includes(cur);
    return `<option value="">${empty}</option>${cur && !has ? `<option value="${esc(cur)}" selected>${esc(cur)} (no está en OBS)</option>` : ''}` + list.map(x => `<option value="${esc(x)}"${x === cur ? ' selected' : ''}>${esc(x)}</option>`).join('');
  }
  function renderEditor() {
    const box = $('#dk-editor');
    const b = editing && deck?.items[sel];
    box.hidden = !b;
    if (!b) return;
    const scenes = layout?.scenes.map(s => s.name) || [];
    const sceneItems = layout?.scenes.find(s => s.name === b.scene)?.items || [];
    const withFilters = Object.keys(layout?.filters || {});
    let target = '';
    if (b.action === 'scene') target = `<label>Escena<select data-f="target">${options(scenes, b.target)}</select></label>`;
    else if (b.action === 'source') target = `<label>Escena donde está<select data-f="scene">${options(scenes, b.scene)}</select></label><label>Fuente<select data-f="target">${options(sceneItems, b.target, b.scene ? '— Elige —' : '— Elige antes la escena —')}</select></label>`;
    else if (b.action === 'filter') target = `<label>Fuente o escena con el filtro<select data-f="target">${options(withFilters, b.target)}</select></label><label>Filtro<select data-f="filter">${options(layout?.filters?.[b.target] || [], b.filter)}</select></label>`;
    else target = `<label>Audio<select data-f="target">${options(layout?.inputs || [], b.target)}</select></label>`;
    const tips = {
      scene: 'Para «Ya vuelvo», «Empezando», «Final»… Con «Volver sola» regresa a la escena en la que estabas.',
      source: 'Por ejemplo, una imagen de «CENSURADO» encima de la cámara o un cartel. Créala antes en OBS (puede estar oculta).',
      filter: 'Para censurar: en OBS añade a tu cámara (o a la escena) un filtro de desenfoque o pixelado y desactívalo; el botón lo activa unos segundos.',
      mute: 'Silencia o devuelve el sonido de tu micrófono, el escritorio o cualquier fuente de audio.'
    };
    box.innerHTML = `
      <div class="row gap wrap"><h3 class="grow">Editar botón</h3>
        <button class="btn sm ghost" data-move="-1" title="Mover a la izquierda">←</button><button class="btn sm ghost" data-move="1" title="Mover a la derecha">→</button>
        <button class="btn sm ghost" data-copy title="Copiar el enlace para el Stream Deck">🔗 Stream Deck</button>
        <button class="btn sm ghost" data-del>Borrar</button></div>
      ${!obsConnected() ? '<p class="small warn-text">Conecta OBS (Conexiones → OBS) para elegir escenas, fuentes y filtros.</p>' : !layout ? '<p class="small muted">Leyendo OBS…</p>' : ''}
      <div class="row gap wrap">
        <label style="width:90px">Emoji<input type="text" data-f="emoji" value="${esc(b.emoji)}" maxlength="8"></label>
        <label class="grow">Nombre<input type="text" data-f="name" value="${esc(b.name)}" maxlength="30"></label>
        <label style="width:80px">Color<input type="color" data-f="color" value="${esc(b.color)}"></label>
      </div>
      <label class="mt">Qué hace<select data-f="action">${Object.entries(ACTIONS).map(([k, v]) => `<option value="${k}"${k === b.action ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <p class="small muted">${tips[b.action]}</p>
      <div class="row gap wrap">${target}</div>
      <div class="row gap wrap mt">
        ${b.action !== 'scene' ? `<label class="grow">Al pulsar<select data-f="mode">${Object.entries(MODES).map(([k, v]) => `<option value="${k}"${k === b.mode ? ' selected' : ''}>${v}</option>`).join('')}</select></label>` : ''}
        <label>${b.action === 'scene' ? 'Volver sola a la escena anterior tras' : 'Deshacer solo tras'} (s, 0 = no)<input type="number" data-f="returnSec" min="0" max="3600" value="${b.returnSec}" style="width:110px"></label>
      </div>
      <div class="row gap mt"><button class="btn sm ghost" data-reload>↻ Volver a leer OBS</button><span class="small muted">Si pulsas el botón mientras cuenta los segundos, se deshace en el acto.</span></div>`;
  }
  $('#dk-editor').addEventListener('input', e => edit(e, false));
  $('#dk-editor').addEventListener('change', e => edit(e, true));
  function edit(e, rerender) {
    const f = e.target.dataset.f, b = deck?.items[sel];
    if (!f || !b) return;
    if (e.type === 'input' && e.target.tagName === 'SELECT') return;
    b[f] = f === 'returnSec' ? Math.max(0, Math.min(3600, Number(e.target.value) || 0)) : e.target.value;
    if (f === 'action') { b.target = ''; b.filter = ''; b.scene = ''; }
    if (f === 'scene') b.target = '';
    if (f === 'target' && b.action === 'filter') b.filter = '';
    save();
    if (rerender || f === 'color') { render(); if (rerender) renderEditor(); } else {
      const el = document.querySelector(`.dk-btn[data-i="${sel}"]`);
      if (el) { el.querySelector('.dk-name').textContent = b.name; el.querySelector('.dk-emoji').textContent = b.emoji; }
    }
  }
  $('#dk-editor').addEventListener('click', run(async e => {
    const b = deck?.items[sel]; if (!b) return;
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.move) {
      const j = sel + Number(t.dataset.move);
      if (j < 0 || j >= deck.items.length) return;
      [deck.items[sel], deck.items[j]] = [deck.items[j], deck.items[sel]]; sel = j; render(); save();
    } else if (t.hasAttribute('data-del')) {
      if (!confirm(`¿Borrar el botón «${b.name}»?`)) return;
      deck.items.splice(sel, 1); sel = -1; render(); save();
    } else if (t.hasAttribute('data-copy')) {
      await navigator.clipboard.writeText(`${location.origin}/api/trigger/button/${b.id}`); toast('Enlace copiado.');
    } else if (t.hasAttribute('data-reload')) { layout = null; renderEditor(); await loadLayout(); }
  }));

  function onMessage(msg) {
    if ((msg.type === 'snapshot' || msg.type === 'config') && msg.config?.buttons && !save.pending()) { deck = structuredClone(msg.config.buttons); render(); }
    if (msg.type === 'snapshot' && msg.buttonsState) { state = msg.buttonsState; render(); }
    if (msg.type === 'buttonsState') { state = msg.state; render(); }
    if (msg.type === 'obsStatus' && msg.status?.state === 'connected' && editing) loadLayout();
  }
  return { onMessage };
}
