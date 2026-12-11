// Panel: ruletas guardadas, mostrar / girar / ocultar y vista previa en vivo.
import { WheelView, humanTime } from '/shared/wheel-view.js';
import { TimerView } from '/shared/timer-view.js';
import { uid, WHEEL_COLORS, MAX_WHEELS, MAX_WHEEL_OPTIONS, normalizeWheel, parseDuration, formatHMS } from '/shared/defaults.js';

export function createWheelUi({ api, toast, run, esc, copy, debounce, obsConnected }) {
  const $ = s => document.querySelector(s);
  let wheels = null, live = null, sel = localStorage.getItem('wheelSel') || '', lastSave = Promise.resolve();

  const soundHere = () => localStorage.getItem('wheelPanelSound') === '1';
  $('#wh-panel-sound').checked = soundHere();
  $('#wh-panel-sound').onchange = e => localStorage.setItem('wheelPanelSound', e.target.checked ? '1' : '0');
  const view = new WheelView($('#wh-preview'), { sound: soundHere });
  const timerView = new TimerView($('#wh-preview'), { sound: soundHere });
  let firstLive = true, timer = null, timerOffset = 0;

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
        <div class="meta"><div><b>${w.kind === 'time' ? '⏱ ' : ''}${esc(w.name)}</b></div><div class="small muted">${w.kind === 'time' ? 'De tiempo (suma al contador) · ' : ''}${w.options.length} opciones · ${w.spinSec} s girando</div></div>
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
  const addWheel = kind => () => {
    if (wheels.items.length >= MAX_WHEELS) { toast(`Máximo ${MAX_WHEELS} ruletas.`, true); return; }
    const w = kind === 'time'
      ? normalizeWheel({ id: uid(), name: '¿Cuánto tiempo?', kind: 'time', options: ['1 min', '3 min', '5 min', '10 min', '15 min', '30 min'] })
      : normalizeWheel({ id: uid(), name: `Ruleta ${wheels.items.length + 1}`, options: ['Opción 1', 'Opción 2', 'Opción 3', 'Opción 4'] });
    wheels.items.push(w);
    sel = w.id;
    save();
    renderList();
    renderEditor();
    $('#wh-editor [data-f="name"]')?.select();
  };
  $('#wh-add').onclick = addWheel('normal');
  $('#wh-add-time').onclick = addWheel('time');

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
        <label>Tipo<select data-f="kind" data-rerender><option value="normal" ${w.kind !== 'time' ? 'selected' : ''}>Normal</option><option value="time" ${w.kind === 'time' ? 'selected' : ''}>De tiempo (contador)</option></select></label>
      </div>
      ${w.kind === 'time' ? '<p class="small muted">Escribe cada opción como un tiempo: <code>30s</code>, <code>5 min</code>, <code>1h 30m</code>, <code>1:30:00</code> o <code>5:00</code>. Un número solo son minutos. El resultado se <b>suma</b> al contador (con «-» delante, resta).</p>' : ''}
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
      <span class="wh-lbl"><input type="text" data-o="label" maxlength="40" value="${esc(o.label)}" placeholder="${w.kind === 'time' ? 'p. ej. 5 min' : 'Texto de la opción'}">${w.kind === 'time' ? `<small class="wh-time">${timeHint(o.label)}</small>` : ''}</span>
      <input type="number" data-o="weight" min="1" max="10" value="${o.weight}" title="Peso (1 a 10)">
      <span class="pct">${Math.round((o.weight / total) * 100)}%</span>
      <button class="btn sm ghost danger" data-del-opt="${i}" title="Quitar" ${w.options.length <= 2 ? 'disabled' : ''}>✕</button></div>`).join('');
  }
  function timeHint(label) {
    const s = parseDuration(label);
    return s == null ? '⚠ no se entiende ese tiempo' : `= ${humanTime(s)} (${s < 0 ? '−' : ''}${formatHMS(Math.abs(s))})`;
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
      } else {
        o[t.dataset.o] = t.value;
        const hint = t.closest('.wh-lbl')?.querySelector('.wh-time');
        if (hint && t.dataset.o === 'label') hint.textContent = timeHint(t.value);
      }
    } else return;
    save();
    renderList();
    if ('rerender' in t.dataset) renderEditor(); // al cambiar el tipo (las opciones que no son un tiempo se marcan)
  }
  $('#wh-editor').addEventListener('input', e => { if (e.target.tagName !== 'SELECT') onInput(e); });
  $('#wh-editor').addEventListener('change', e => { if (e.target.tagName === 'SELECT') onInput(e); });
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
      w.options.push({ label: w.kind === 'time' ? `${(w.options.length + 1) * 5} min` : `Opción ${w.options.length + 1}`, color: WHEEL_COLORS[w.options.length % WHEEL_COLORS.length], weight: 1 });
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

  // ---------------- contador de tiempo ----------------
  const timerLeft = () => (!timer ? 0 : timer.running ? Math.max(0, timer.endsAt - (Date.now() + timerOffset)) : timer.remainingMs);
  function renderTimerStatus() {
    const s = $('#tm-status');
    const on = timer?.visible;
    $('#tm-toggle').disabled = !on || timer.finished;
    $('#tm-toggle').textContent = on && !timer.running && !timer.finished ? (timer.started === false ? '▶ Empezar' : '▶ Seguir') : '⏸ Pausar';
    $('#tm-stop').disabled = !on;
    if (!on) { s.className = 'pill'; s.textContent = 'Sin contador'; return; }
    if (timer.finished) { s.className = 'pill warn'; s.textContent = '¡Tiempo!'; return; }
    s.className = `pill ${timer.running ? 'ok' : 'warn'}`;
    s.textContent = `${timer.running ? '' : timer.started === false ? 'Preparado · ' : 'En pausa · '}${formatHMS(Math.ceil(timerLeft() / 1000))}`;
  }
  setInterval(() => { if (timer?.visible && timer.running) renderTimerStatus(); }, 500);
  const timerAct = (action, t) => run(async () => api('POST', `/api/timer/${action}`, { seconds: t }));
  $('#tm-toggle').onclick = () => timerAct(timer?.running ? 'pause' : 'resume')();
  $('#tm-stop').onclick = timerAct('stop');
  document.querySelectorAll('[data-tm-add]').forEach(b => { b.onclick = timerAct('add', b.dataset.tmAdd); });
  const customSec = () => {
    const v = $('#tm-set-value').value.trim();
    const sec = Math.abs(parseDuration(v) ?? 0); // un número solo son minutos
    if (!sec) throw new Error('Escribe un tiempo, por ejemplo 00:05:00, 5:00 o 10 min.');
    return sec;
  };
  $('#tm-add-custom').onclick = run(() => api('POST', '/api/timer/add', { seconds: String(customSec()) }));
  $('#tm-sub-custom').onclick = run(() => api('POST', '/api/timer/add', { seconds: String(-customSec()) }));
  $('#tm-set').onclick = run(async () => {
    const sec = customSec();
    if (timer?.visible && !timer.finished && !confirm('¿Borrar el tiempo acumulado y empezar de cero con este tiempo?')) return;
    await api('POST', '/api/timer/set', { seconds: String(sec) });
  });
  $('#tm-set-value').addEventListener('keydown', e => { if (e.key === 'Enter') $('#tm-add-custom').click(); });
  $('#tm-autostart').onchange = e => { wheels.timer.autoStart = e.target.checked; save(); };
  document.querySelectorAll('#tm-pos [data-a]').forEach(b => b.addEventListener('click', () => { wheels.timer.position = b.dataset.a; renderTimerCfg(); save(); }));
  $('#tm-scale').oninput = e => { wheels.timer.scale = Number(e.target.value); renderTimerCfg(); save(); };
  $('#tm-end').oninput = e => { wheels.timer.endText = e.target.value; renderTimerCfg(); save(); };
  $('#tm-hide').oninput = e => { const v = Number(e.target.value); if (Number.isFinite(v)) { wheels.timer.hideAfterSec = Math.max(0, Math.min(300, v)); save(); } };
  $('#tm-sound').onchange = e => { wheels.timer.sound = e.target.checked; save(); };
  function renderTimerCfg() {
    const t = wheels.timer;
    document.querySelectorAll('#tm-pos [data-a]').forEach(b => b.classList.toggle('on', b.dataset.a === t.position));
    if (document.activeElement !== $('#tm-scale')) $('#tm-scale').value = t.scale;
    if (document.activeElement !== $('#tm-end')) $('#tm-end').value = t.endText;
    if (document.activeElement !== $('#tm-hide')) $('#tm-hide').value = t.hideAfterSec;
    $('#tm-sound').checked = t.sound;
    $('#tm-autostart').checked = t.autoStart;
    timerView.setConfig(t);
    const b = `${location.origin}/api/trigger/timer`;
    $('#tm-urls').innerHTML = [['set?t=5:00', 'Reiniciar con 5 min'], ['add?t=60', 'Sumar 1 min'], ['add?t=-60', 'Restar 1 min'], ['toggle', 'Pausar / seguir'], ['stop', 'Quitar']]
      .map(([p, l]) => `<div class="row gap mt"><span class="small" style="width:120px">${l}</span><input type="text" readonly class="mono grow" value="${esc(`${b}/${p}`)}"><button class="btn sm" data-copy="${esc(`${b}/${p}`)}">Copiar</button></div>`).join('');
  }
  $('#tm-urls').addEventListener('click', e => { const b = e.target.closest('[data-copy]'); if (b) copy(b.dataset.copy); });
  function onTimer(t, now, animate) {
    timer = t;
    if (now) timerOffset = now - Date.now();
    timerView.apply(t, now, animate);
    renderTimerStatus();
  }

  // ---------------- mensajes del servidor ----------------
  function onConfig(c) {
    const editing = save.pending() || $('#wh-editor').contains(document.activeElement);
    if (!wheels || !editing) wheels = structuredClone(c.wheels);
    if (!wheels.items.some(w => w.id === sel)) sel = wheels.items[0]?.id || '';
    $('#wh-url').value = url();
    renderPlacement();
    renderTimerCfg();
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
        if (msg.timer) onTimer(msg.timer, msg.now, false);
        break;
      case 'timer': onTimer(msg.timer, msg.now, true); break;
      case 'config': if (msg.config.wheels) onConfig(msg.config); break;
      case 'wheel': onLive(msg.live); break;
    }
  }
  return { onMessage };
}
