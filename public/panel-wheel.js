// Panel: ruletas guardadas, mostrar / girar / ocultar y vista previa en vivo.
import { WheelView } from '/shared/wheel-view.js';
import { uid, WHEEL_COLORS, MAX_WHEELS, MAX_WHEEL_OPTIONS, normalizeWheel } from '/shared/defaults.js';

export function createWheelUi({ api, toast, run, esc, copy, debounce, obsConnected }) {
  const $ = s => document.querySelector(s);
  let wheels = null, live = null, sel = localStorage.getItem('wheelSel') || '', lastSave = Promise.resolve();

  const soundHere = () => localStorage.getItem('wheelPanelSound') === '1';
  $('#wh-panel-sound').checked = soundHere();
  $('#wh-panel-sound').onchange = e => localStorage.setItem('wheelPanelSound', e.target.checked ? '1' : '0');
  const view = new WheelView($('#wh-preview'), { sound: soundHere });
  let firstLive = true;

  // ---------------- guardar ----------------
  // La respuesta no se aplica aquí: llega como «config» y se usa cuando no se está editando.
  const save = debounce(() => { lastSave = api('PUT', '/api/wheels', wheels).catch(e => toast(e.message, true)); }, 400);
  const flush = async () => { save.flush(); await lastSave; };
  const cur = () => wheels?.items.find(w => w.id === sel) || null;

  // ---------------- mostrar / girar / ocultar ----------------
  const act = action => run(async () => {
    if (action !== 'hide' && !cur()) throw new Error('Crea una ruleta primero.');
    await flush();
    await api('POST', `/api/wheels/${action}`, { id: sel });
  });
  $('#wh-show').onclick = act('show');
  $('#wh-spin').onclick = act('spin');
  $('#wh-hide').onclick = act('hide');

  function renderStatus() {
    const s = $('#wh-status');
    const name = live?.wheel?.name || '';
    if (!live?.visible) { s.className = 'pill'; s.textContent = 'Oculta'; }
    else if (live.result) { s.className = 'pill ok'; s.textContent = `Resultado: ${live.result.label}`; }
    else if (live.spin) { s.className = 'pill warn'; s.textContent = `Girando «${name}»…`; }
    else { s.className = 'pill ok'; s.textContent = `En pantalla: ${name}`; }
  }

  // ---------------- OBS y posición ----------------
  const url = () => `${location.origin}/wheel.html`;
  $('#wh-copy').onclick = () => copy(url());
  $('#wh-open').onclick = () => window.open(url(), '_blank');
  $('#wh-obs').onclick = run(async () => {
    if (!obsConnected()) { toast('Primero conecta OBS en Conexiones → OBS (o copia la URL a mano).', true); return; }
    const r = await api('POST', '/api/obs/add-source', { kind: 'wheel' });
    toast(`${r.created ? 'Añadida' : 'Actualizada'} “${r.name}” en “${r.sceneName}”`);
  });
  document.querySelectorAll('#wh-pos [data-a]').forEach(b => b.addEventListener('click', () => {
    wheels.position = b.dataset.a;
    renderPlacement();
    save();
  }));
  $('#wh-scale').oninput = e => { wheels.scale = Number(e.target.value); renderPlacement(); save(); };
  function renderPlacement() {
    document.querySelectorAll('#wh-pos [data-a]').forEach(b => b.classList.toggle('on', b.dataset.a === wheels.position));
    if (document.activeElement !== $('#wh-scale')) $('#wh-scale').value = wheels.scale;
    view.setPlacement(wheels.position, wheels.scale);
  }

  // ---------------- lista ----------------
  const mini = w => {
    const total = w.options.reduce((s, o) => s + o.weight, 0);
    let a = 0;
    return `conic-gradient(${w.options.map(o => { const b = a + (o.weight / total) * 360; const s = `${o.color} ${a}deg ${b}deg`; a = b; return s; }).join(',')})`;
  };
  function renderList() {
    $('#wh-list').innerHTML = wheels.items.length ? wheels.items.map(w => `
      <div class="th ${w.id === sel ? 'sel' : ''}" data-id="${esc(w.id)}">
        <span class="sw" style="background:${mini(w)}"></span>
        <div class="meta"><div><b>${esc(w.name)}</b></div><div class="small muted">${w.options.length} opciones · ${w.spinSec} s girando</div></div>
        ${live?.visible && live.wheel?.id === w.id ? '<span class="badge">En pantalla</span>' : ''}
      </div>`).join('') : '<p class="small muted">No hay ruletas. Crea una con «+ Nueva».</p>';
  }
  $('#wh-list').addEventListener('click', e => {
    const row = e.target.closest('.th');
    if (!row) return;
    sel = row.dataset.id;
    localStorage.setItem('wheelSel', sel);
    renderList();
    renderEditor();
  });
  $('#wh-add').onclick = () => {
    if (wheels.items.length >= MAX_WHEELS) { toast(`Máximo ${MAX_WHEELS} ruletas.`, true); return; }
    const w = normalizeWheel({ id: uid(), name: `Ruleta ${wheels.items.length + 1}`, options: ['Opción 1', 'Opción 2', 'Opción 3', 'Opción 4'] });
    wheels.items.push(w);
    sel = w.id;
    save();
    renderList();
    renderEditor();
    $('#wh-editor [data-f="name"]')?.select();
  };

  // ---------------- editor ----------------
  function renderEditor() {
    const box = $('#wh-editor');
    const w = cur();
    box.hidden = !w;
    if (!w) return;
    const b = `${location.origin}/api/trigger/wheel`;
    box.innerHTML = `
      <div class="form-grid">
        <label>Nombre (se ve encima de la ruleta)<input type="text" data-f="name" maxlength="40" value="${esc(w.name)}"></label>
        <label>Tiempo girando (s)<input type="number" data-f="spinSec" min="2" max="20" step="0.5" value="${w.spinSec}"></label>
        <label>Ocultar sola tras el resultado (s)<input type="number" data-f="autoHideSec" min="0" max="300" value="${w.autoHideSec}" title="0 = se queda hasta que pulses Ocultar"></label>
      </div>
      <h4>Opciones <span class="muted small">(el peso hace que una opción salga más: su trozo es más grande)</span></h4>
      <div class="wh-opt wh-opt-head"><span></span><span>Texto</span><span>Peso</span><span style="text-align:right">Prob.</span><span></span></div>
      <div class="wh-opts" id="wh-opts">${optsHtml(w)}</div>
      <div class="row gap mt">
        <button class="btn sm" data-act="add-opt">+ Añadir opción</button>
        <button class="btn sm ghost" data-act="colors" title="Vuelve a poner la paleta de colores por orden">🎨 Colores automáticos</button>
      </div>
      <h4>Stream Deck / atajos</h4>
      <div class="small muted">Mostrar, girar, ocultar o alternar esta ruleta con una URL:</div>
      ${['show', 'spin', 'hide', 'toggle'].map(a => `<div class="row gap mt"><input type="text" readonly class="mono grow" value="${esc(`${b}/${a}?id=${w.id}`)}"><button class="btn sm" data-copy="${esc(`${b}/${a}?id=${w.id}`)}">Copiar</button></div>`).join('')}
      <div class="row gap mt">
        <span class="grow"></span>
        <button class="btn ghost" data-act="dup">Duplicar</button>
        <button class="btn ghost danger" data-act="del">Eliminar</button>
      </div>`;
  }
  function optsHtml(w) {
    const total = w.options.reduce((s, o) => s + o.weight, 0);
    return w.options.map((o, i) => `<div class="wh-opt" data-i="${i}">
      <input type="color" data-o="color" value="${o.color}" title="Color">
      <input type="text" data-o="label" maxlength="40" value="${esc(o.label)}" placeholder="Texto de la opción">
      <input type="number" data-o="weight" min="1" max="10" value="${o.weight}" title="Peso (1 a 10)">
      <span class="pct">${Math.round((o.weight / total) * 100)}%</span>
      <button class="btn sm ghost danger" data-del-opt="${i}" title="Quitar" ${w.options.length <= 2 ? 'disabled' : ''}>✕</button></div>`).join('');
  }
  function renderPercents(w) {
    const total = w.options.reduce((s, o) => s + o.weight, 0);
    document.querySelectorAll('#wh-opts .wh-opt').forEach((row, i) => { row.querySelector('.pct').textContent = `${Math.round((w.options[i].weight / total) * 100)}%`; });
  }

  function onInput(e) {
    const w = cur();
    if (!w) return;
    const t = e.target;
    if (t.dataset.f) {
      const v = t.type === 'number' ? Number(t.value) : t.value;
      if (t.type === 'number' && !Number.isFinite(v)) return;
      w[t.dataset.f] = v;
    } else if (t.dataset.o) {
      const o = w.options[Number(t.closest('.wh-opt').dataset.i)];
      if (!o) return;
      if (t.dataset.o === 'weight') {
        const v = Number(t.value);
        if (!Number.isFinite(v)) return;
        o.weight = Math.min(10, Math.max(1, Math.round(v)));
        renderPercents(w);
      } else o[t.dataset.o] = t.value;
    } else return;
    save();
    renderList();
  }
  $('#wh-editor').addEventListener('input', onInput);
  $('#wh-editor').addEventListener('change', e => {
    // Al salir de un número se ajusta al rango permitido.
    const t = e.target;
    if (t.type !== 'number') return;
    const v = Number(t.value);
    t.value = String(Math.min(Number(t.max), Math.max(Number(t.min), Number.isFinite(v) ? v : Number(t.min))));
    onInput(e);
  });
  $('#wh-editor').addEventListener('click', run(async e => {
    const w = cur();
    const b = e.target.closest('button');
    if (!w || !b) return;
    if (b.dataset.copy) copy(b.dataset.copy);
    else if (b.dataset.delOpt != null) {
      if (w.options.length <= 2) return;
      w.options.splice(Number(b.dataset.delOpt), 1);
      $('#wh-opts').innerHTML = optsHtml(w);
      save(); renderList();
    } else if (b.dataset.act === 'add-opt') {
      if (w.options.length >= MAX_WHEEL_OPTIONS) throw new Error(`Máximo ${MAX_WHEEL_OPTIONS} opciones.`);
      w.options.push({ label: `Opción ${w.options.length + 1}`, color: WHEEL_COLORS[w.options.length % WHEEL_COLORS.length], weight: 1 });
      $('#wh-opts').innerHTML = optsHtml(w);
      const inputs = document.querySelectorAll('#wh-opts [data-o="label"]');
      inputs[inputs.length - 1]?.select();
      save(); renderList();
    } else if (b.dataset.act === 'colors') {
      w.options.forEach((o, i) => { o.color = WHEEL_COLORS[i % WHEEL_COLORS.length]; });
      $('#wh-opts').innerHTML = optsHtml(w);
      save(); renderList();
    } else if (b.dataset.act === 'dup') {
      if (wheels.items.length >= MAX_WHEELS) throw new Error(`Máximo ${MAX_WHEELS} ruletas.`);
      const c = { ...structuredClone(w), id: uid(), name: `${w.name} (copia)`.slice(0, 40) };
      wheels.items.splice(wheels.items.indexOf(w) + 1, 0, c);
      sel = c.id;
      save(); renderList(); renderEditor();
    } else if (b.dataset.act === 'del') {
      if (!confirm(`¿Eliminar la ruleta «${w.name}»?`)) return;
      wheels.items = wheels.items.filter(x => x !== w);
      sel = wheels.items[0]?.id || '';
      save(); renderList(); renderEditor();
    }
  }));

  // ---------------- mensajes del servidor ----------------
  function onConfig(c) {
    const editing = save.pending() || $('#wh-editor').contains(document.activeElement);
    if (!wheels || !editing) wheels = structuredClone(c.wheels);
    if (!wheels.items.some(w => w.id === sel)) sel = wheels.items[0]?.id || '';
    $('#wh-url').value = url();
    renderPlacement();
    renderList();
    if (!editing) renderEditor();
  }
  function onLive(l) {
    live = l;
    view.apply(l, !firstLive);
    firstLive = false;
    renderStatus();
    renderList();
  }

  function onMessage(msg) {
    switch (msg.type) {
      case 'snapshot':
        if (msg.mode === 'cloud' || !msg.config.wheels) return;
        onConfig(msg.config);
        onLive(msg.wheel);
        break;
      case 'config': if (msg.config.wheels) onConfig(msg.config); break;
      case 'wheel': onLive(msg.live); break;
    }
  }
  return { onMessage };
}
