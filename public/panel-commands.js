// Panel: comandos propios del chat («!redes», «!dado»…) con su respuesta.
import { COMMAND_EXAMPLES, fillCommandText } from '/shared/defaults.js';

const VARS = [
  ['{user}', 'Quien escribe el comando'], ['{target}', 'La persona que menciona («!abrazo @ana» → ana)'], ['{args}', 'Todo lo que escribe después del comando'],
  ['{random}', 'Número al azar del 1 al 100'], ['{random:1-6}', 'Número al azar entre dos números'], ['{pick:sí|no|quizá}', 'Una de las opciones al azar'],
  ['{count}', 'Contador que sube con cada uso']
];
const WHO = { all: 'Todos', subs: 'Subs, VIP y mods', mods: 'Solo mods' };

const WHO_SHORT = { all: 'Todos', subs: 'Subs, VIP y mods', mods: 'Solo mods', broadcaster: 'Solo tú' };

export function createCommandsUi({ api, toast, run, esc, debounce }) {
  const $ = s => document.querySelector(s);
  // ---------- todos los comandos (de cada función) y «!comandos» ----------
  let catalog = [], help = { enabled: true, command: '!comandos', cooldownSec: 30, extra: '' };
  const saveHelp = debounce(() => api('PUT', '/api/chat', { help }).catch(e => toast(e.message, true)), 500);
  const loadCatalog = () => api('GET', '/api/commands/catalog').then(c => { catalog = c; renderCatalog(); }).catch(() => {});
  function renderCatalog() {
    const groups = new Map();
    for (const c of catalog) { if (!groups.has(c.group)) groups.set(c.group, []); groups.get(c.group).push(c); }
    $('#cat-list').innerHTML = [...groups].map(([g, list]) => `<div class="cat-group"><h4>${esc(g)}</h4>${list.map(c => `<div class="cat-row${c.on ? '' : ' off'}">
        <code>${esc(c.cmd)}</code><span class="d" title="${esc(c.desc)}">${esc(c.desc)}</span><span class="pill">${esc(WHO_SHORT[c.who] || '')}</span>
        <a data-page="${esc(c.page)}">Configurar</a></div>`).join('')}</div>`).join('') || '<p class="small muted">Cargando…</p>';
    helpPreview();
  }
  $('#cat-list').addEventListener('click', e => {
    const a = e.target.closest('[data-page]');
    if (!a) return;
    if (a.dataset.page === 'commands') { localStorage.setItem('sub:page-commands', 'own'); document.querySelector('#page-commands .subtabs [data-sub="own"]')?.click(); return; }
    document.querySelector(`.tab[data-tab="${CSS.escape(a.dataset.page)}"]`)?.click();
  });
  $('#cat-refresh').onclick = loadCatalog;
  function helpPreview() {
    const names = [...new Set(catalog.filter(c => c.on && c.who === 'all' && c.cmd !== help.command).map(c => c.cmd.split(' ')[0]))];
    $('#hp-preview').innerHTML = `<b>Espectador:</b> ${esc(help.command)}<br><b>Bot:</b> ${names.length ? esc(`📜 Comandos: ${names.join(' · ')}${help.extra ? ` — ${help.extra}` : ''}`) : '<i class="muted">(no hay comandos para todo el chat)</i>'}`;
  }
  const hBinds = [['#hp-enabled', 'enabled', 'check'], ['#hp-command', 'command', 'text'], ['#hp-cooldown', 'cooldownSec', 'num'], ['#hp-extra', 'extra', 'text']];
  for (const [s, key, kind] of hBinds) {
    const el = $(s);
    el.addEventListener(kind === 'check' ? 'change' : 'input', () => {
      let val = kind === 'check' ? el.checked : kind === 'num' ? Number(el.value) : el.value;
      if (kind === 'num' && (!Number.isFinite(val) || el.value === '')) return;
      if (key === 'command') { if (!/^!?[\wáéíóúñ]{1,20}$/i.test(val.trim())) return; val = `!${val.trim().replace(/^!/, '').toLowerCase()}`; }
      help[key] = val;
      helpPreview();
      saveHelp();
    });
  }
  function fillHelp() {
    for (const [s, key, kind] of hBinds) {
      const el = $(s);
      if (document.activeElement === el) continue;
      if (kind === 'check') el.checked = !!help[key]; else el.value = help[key];
    }
    helpPreview();
  }
  new MutationObserver(() => { if ($('#page-commands').classList.contains('active')) loadCatalog(); })
    .observe($('#page-commands'), { attributes: true, attributeFilter: ['class'] });

  let list = [], selId = localStorage.getItem('cmdSel') || '', editing = false;
  const save = debounce(() => api('PUT', '/api/commands', { commands: list }).catch(e => toast(e.message, true)), 500);
  const newId = () => `c${Math.random().toString(36).slice(2, 9)}`;
  const sel = () => list.find(c => c.id === selId);
  const clean = v => { const t = String(v || '').trim().toLowerCase().split(/\s+/)[0].replace(/^!*/, '!'); return t.length > 1 ? t.slice(0, 30) : ''; };

  function renderList() {
    $('#cm-list').innerHTML = list.length ? list.map(c => `<div class="cmd-row${c.id === selId ? ' sel' : ''}" data-id="${esc(c.id)}">
        <input type="checkbox" data-on title="Activado"${c.enabled ? ' checked' : ''}>
        <span class="nm">${esc(c.command || '(sin nombre)')}</span><span class="rs">${esc(c.response || '—')}</span>
        <span class="pill">${esc(WHO[c.who] || '')}</span>${/\{count\}/.test(c.response) ? `<span class="pill">#${c.count}</span>` : '<span></span>'}
      </div>`).join('') : '<p class="small muted">Todavía no hay comandos. Crea uno o añade una idea de abajo.</p>';
  }
  function renderExamples() {
    $('#cm-examples').innerHTML = COMMAND_EXAMPLES.map((x, i) => `<button class="btn sm" data-ex="${i}" title="${esc(x.response)}">${esc(x.command)}</button>`).join('');
  }
  function preview() {
    const c = sel();
    if (!c || !$('#cm-prev')) return;
    const text = fillCommandText(c.response, { user: 'Espectador', args: ['@amiga'], count: c.count + 1 });
    $('#cm-prev').innerHTML = `<b>Espectador:</b> ${esc(c.command)} @amiga<br><b>Bot:</b> ${esc(text) || '<i class="muted">(sin respuesta)</i>'}`;
  }
  function renderEditor() {
    const c = sel(), box = $('#cm-editor');
    if (!c) { box.innerHTML = '<p class="small muted">Elige un comando de la lista o crea uno nuevo.</p>'; return; }
    box.innerHTML = `
      <div class="row gap wrap"><h3 class="grow">Editar ${esc(c.command)}</h3><label class="check"><input type="checkbox" id="cm-enabled"${c.enabled ? ' checked' : ''}> Activado</label><button class="btn sm ghost danger" id="cm-del">Borrar</button></div>
      <div class="form-grid">
        <label>Comando<input type="text" id="cm-cmd" class="mono" maxlength="30" value="${esc(c.command)}" spellcheck="false"></label>
        <label title="Otros nombres que hacen lo mismo, separados por espacios">Alias (opcional)<input type="text" id="cm-alias" class="mono" maxlength="120" value="${esc(c.aliases)}" placeholder="!ig !tiktok" spellcheck="false"></label>
      </div>
      <label class="mt">Respuesta<textarea id="cm-resp" rows="3" maxlength="450">${esc(c.response)}</textarea></label>
      <div class="cmd-vars">${VARS.map(([v, t]) => `<button type="button" data-var="${esc(v)}" title="${esc(t)}">${esc(v)}</button>`).join('')}</div>
      <div class="cmd-preview" id="cm-prev"></div>
      <h4 class="mt">Quién puede usarlo</h4>
      <div class="seg" id="cm-who">${Object.entries(WHO).map(([k, t]) => `<button type="button" data-who="${k}"${c.who === k ? ' class="on"' : ''}>${t}</button>`).join('')}</div>
      <div class="form-grid mt">
        <label title="Tiempo entre usos para todo el chat (tú y los mods no esperáis)">Espera general (s)<input type="number" id="cm-cd" min="0" max="3600" value="${c.cooldownSec}"></label>
        <label title="Tiempo entre usos de la misma persona">Espera por persona (s)<input type="number" id="cm-ucd" min="0" max="3600" value="${c.userCooldownSec}"></label>
      </div>
      <div id="cm-count-box" class="mt"${/\{count\}/.test(c.response) ? '' : ' hidden'}>
        <h4>Contador</h4>
        <div class="row gap wrap"><span>Va por <b id="cm-count">${c.count}</b></span><button class="btn sm" id="cm-minus">−1</button><button class="btn sm" id="cm-plus">+1</button><button class="btn sm ghost" id="cm-reset">Poner a 0</button></div>
        <p class="small muted">Sube con cada uso. Tú y los mods también podéis escribir <code>${esc(c.command)} +</code>, <code>${esc(c.command)} -</code>, <code>${esc(c.command)} = 10</code> o <code>${esc(c.command)} reset</code>.</p>
      </div>`;
    const changed = (full = false) => { renderList(); preview(); if (full) renderEditor(); save(); };
    $('#cm-enabled').onchange = e => { c.enabled = e.target.checked; changed(); };
    $('#cm-cmd').oninput = e => { c.command = e.target.value; changed(); };
    $('#cm-cmd').onchange = e => {
      const v = clean(e.target.value);
      if (!v) { toast('El comando necesita un nombre, por ejemplo «!redes».', true); return; }
      if (list.some(x => x !== c && x.command === v)) { toast(`Ya existe ${v}.`, true); return; }
      c.command = v; e.target.value = v; changed();
    };
    $('#cm-alias').oninput = e => { c.aliases = e.target.value; changed(); };
    $('#cm-resp').oninput = e => { c.response = e.target.value; $('#cm-count-box').hidden = !/\{count\}/.test(c.response); changed(); };
    $('#cm-cd').oninput = e => { c.cooldownSec = Number(e.target.value) || 0; changed(); };
    $('#cm-ucd').oninput = e => { c.userCooldownSec = Number(e.target.value) || 0; changed(); };
    $('#cm-who').onclick = e => { const b = e.target.closest('[data-who]'); if (!b) return; c.who = b.dataset.who; changed(true); };
    box.querySelector('.cmd-vars').onclick = e => {
      const b = e.target.closest('[data-var]'); if (!b) return;
      const ta = $('#cm-resp'), at = ta.selectionStart ?? ta.value.length;
      ta.value = ta.value.slice(0, at) + b.dataset.var + ta.value.slice(ta.selectionEnd ?? at);
      ta.focus(); ta.selectionStart = ta.selectionEnd = at + b.dataset.var.length;
      ta.dispatchEvent(new Event('input'));
    };
    const setCount = n => { c.count = Math.max(0, n); c.setCount = c.count; $('#cm-count').textContent = c.count; changed(); setTimeout(() => { delete c.setCount; }, 800); };
    $('#cm-minus').onclick = () => setCount(c.count - 1);
    $('#cm-plus').onclick = () => setCount(c.count + 1);
    $('#cm-reset').onclick = () => setCount(0);
    $('#cm-del').onclick = () => {
      if (!confirm(`¿Borrar ${c.command}?`)) return;
      list = list.filter(x => x !== c); selId = list[0]?.id || ''; renderAll(); save();
    };
    preview();
  }
  function renderAll() { localStorage.setItem('cmdSel', selId); renderList(); renderEditor(); }

  function add(base = {}) {
    let name = clean(base.command) || '!nuevo';
    for (let i = 2; list.some(x => x.command === name); i++) name = `${clean(base.command) || '!nuevo'}${i}`;
    const c = { id: newId(), enabled: true, command: name, aliases: '', response: base.response || 'Escribe aquí la respuesta, {user}', who: 'all', cooldownSec: base.cooldownSec ?? 10, userCooldownSec: 0, count: 0 };
    list.push(c); selId = c.id; renderAll(); save();
    setTimeout(() => $('#cm-resp')?.focus(), 0);
  }
  $('#cm-add').onclick = () => add();
  $('#cm-examples').onclick = e => { const b = e.target.closest('[data-ex]'); if (b) add(COMMAND_EXAMPLES[Number(b.dataset.ex)]); };
  $('#cm-list').addEventListener('click', e => {
    const row = e.target.closest('.cmd-row'); if (!row) return;
    const c = list.find(x => x.id === row.dataset.id);
    if (e.target.matches('[data-on]')) { c.enabled = e.target.checked; save(); if (c.id === selId) renderEditor(); return; }
    selId = row.dataset.id; renderAll();
  });
  $('#cm-editor').addEventListener('focusin', () => { editing = true; });
  $('#cm-editor').addEventListener('focusout', () => { editing = false; });
  renderExamples();

  function onMessage(msg) {
    if ((msg.type === 'snapshot' || msg.type === 'config') && msg.config?.chat?.help && !saveHelp.pending()) {
      help = { ...msg.config.chat.help };
      fillHelp();
      if ($('#page-commands').classList.contains('active')) loadCatalog();
    }
    if ((msg.type === 'snapshot' || msg.type === 'config') && msg.config?.chat && !save.pending()) {
      list = structuredClone(msg.config.chat.commands || []);
      if (!sel()) selId = list[0]?.id || '';
      renderList();
      if (!editing) renderEditor();
    }
    if (msg.type === 'commandCount') {
      const c = list.find(x => x.id === msg.id);
      if (c) { c.count = msg.count; renderList(); if (c.id === selId && $('#cm-count')) { $('#cm-count').textContent = c.count; preview(); } }
    }
  }
  return { onMessage };
}
