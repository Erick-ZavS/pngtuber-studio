// Panel · Decoración por festividades (/decor.html).
import { DECOR_THEMES, decorForDate, normalizeDecor } from '/shared/defaults.js';

export function createDecorUi({ api, toast, run, esc, copy, debounce, obsConnected }) {
  const $ = s => document.querySelector(s);
  let d = null;
  const save = debounce(() => api('PUT', '/api/decor', d).catch(e => toast(e.message, true)), 300);
  const shown = () => (d.theme === 'auto' ? decorForDate() : d.theme);

  function renderThemes() {
    const auto = decorForDate();
    const list = [['auto', { name: 'Automático', icon: '📅' }], ...Object.entries(DECOR_THEMES), ['none', { name: 'Nada', icon: '🚫' }]];
    $('#dc-themes').innerHTML = list.map(([k, t]) => `<button class="dc-theme ${d.theme === k ? 'on' : ''}" data-theme="${k}">
      <span class="ic">${t.icon}</span><b>${esc(t.name)}</b>${k === 'auto' ? `<small>ahora: ${esc(DECOR_THEMES[auto]?.name || '')}</small>` : ''}</button>`).join('');
    const s = shown();
    $('#dc-now').textContent = s === 'none' ? 'Sin decoración' : `Se ve: ${DECOR_THEMES[s]?.icon || ''} ${DECOR_THEMES[s]?.name || ''}`;
  }
  $('#dc-themes').addEventListener('click', e => {
    const b = e.target.closest('[data-theme]');
    if (!b) return;
    d.theme = b.dataset.theme; renderThemes(); save();
  });
  for (const p of ['top', 'corners', 'particles']) $(`#dc-${p}`).onchange = e => { d.parts[p] = e.target.checked; save(); };
  for (const k of ['density', 'scale', 'opacity']) $(`#dc-${k}`).oninput = e => { d[k] = Number(e.target.value); save(); };
  function fill() {
    renderThemes();
    for (const p of ['top', 'corners', 'particles']) $(`#dc-${p}`).checked = d.parts[p];
    for (const k of ['density', 'scale', 'opacity']) if (document.activeElement !== $(`#dc-${k}`)) $(`#dc-${k}`).value = d[k];
  }

  // La vista previa sigue lo guardado (la página escucha los cambios), con un fondo para que se vea.
  const preview = () => {
    if ($('#page-decor').classList.contains('active')) { if (!$('#dc-preview').getAttribute('src')) $('#dc-preview').src = '/decor.html?bg=1'; }
    else $('#dc-preview').removeAttribute('src');
  };
  new MutationObserver(preview).observe($('#page-decor'), { attributes: true, attributeFilter: ['class'] });

  const url = () => `${location.origin}/decor.html`;
  $('#dc-obs-url').value = url();
  $('#dc-copy').onclick = () => copy(url());
  $('#dc-open').onclick = () => window.open(url(), '_blank');
  $('#dc-obs').onclick = run(async () => {
    if (!obsConnected()) { toast('Primero conecta OBS en Conexiones → OBS (o copia la URL a mano).', true); return; }
    const r = await api('POST', '/api/obs/add-source', { kind: 'decor' });
    toast(`${r.created ? 'Añadida' : 'Actualizada'} “${r.name}” en “${r.sceneName}”`);
  });

  function onMessage(msg) {
    if ((msg.type === 'snapshot' || msg.type === 'config') && msg.config?.decor && !save.pending?.()) {
      d = normalizeDecor(msg.config.decor);
      fill();
    }
  }
  return { onMessage };
}
