// Panel: chat en pantalla (/chat.html) con varios diseños.
export function createChatBoxUi({ api, toast, run, copy, debounce, obsConnected }) {
  const $ = s => document.querySelector(s);
  let box = null;
  const save = debounce(() => api('PUT', '/api/chat', { box }).catch(e => toast(e.message, true)), 400);
  const binds = [
    ['#cb-width', 'width', 'num'], ['#cb-margin', 'margin', 'num'], ['#cb-offx', 'offsetX', 'num'], ['#cb-offy', 'offsetY', 'num'],
    ['#cb-height', 'height', 'num'], ['#cb-newest-top', 'newestTop', 'check'], ['#cb-font', 'fontSize', 'num'], ['#cb-max', 'maxMessages', 'num'],
    ['#cb-hide', 'hideAfterSec', 'num'], ['#cb-platform', 'showPlatform', 'check'], ['#cb-badges', 'showBadges', 'check'],
    ['#cb-commands', 'hideCommands', 'check'], ['#cb-ignore', 'ignore', 'text']
  ];
  for (const [sel, key, kind] of binds) {
    const el = $(sel);
    el.addEventListener(kind === 'check' || el.tagName === 'SELECT' ? 'change' : 'input', () => {
      if (!box) return;
      const v = kind === 'check' ? el.checked : kind === 'num' ? Number(el.value) : el.value;
      if (kind === 'num' && !Number.isFinite(v)) return;
      box[key] = v;
      save();
    });
  }
  $('#cb-styles').addEventListener('click', e => {
    const b = e.target.closest('[data-style]');
    if (!b || !box) return;
    box.style = b.dataset.style;
    render();
    save();
  });
  // Posición: al elegir una esquina, el texto se alinea con ella (luego se puede cambiar).
  $('#cb-posgrid').addEventListener('click', e => {
    const b = e.target.closest('[data-pos]');
    if (!b || !box) return;
    box.position = b.dataset.pos;
    box.align = { l: 'left', c: 'center', r: 'right' }[box.position[1]];
    render(); save();
  });
  $('#cb-align').addEventListener('click', e => {
    const b = e.target.closest('[data-align]');
    if (!b || !box) return;
    box.align = b.dataset.align;
    render(); save();
  });
  $('#cb-pos-reset').onclick = () => { if (!box) return; Object.assign(box, { offsetX: 0, offsetY: 0, margin: 40, height: 0 }); render(); save(); };
  // La vista previa usa mensajes de ejemplo y se actualiza sola con cada cambio (no se recarga).
  let previewKey = '';
  function render() {
    document.querySelectorAll('#cb-styles [data-style]').forEach(b => b.classList.toggle('on', b.dataset.style === box.style));
    for (const [sel, key, kind] of binds) {
      const el = $(sel);
      if (document.activeElement === el) continue;
      if (kind === 'check') el.checked = !!box[key]; else el.value = box[key] ?? '';
    }
    document.querySelectorAll('#cb-posgrid [data-pos]').forEach(b => b.classList.toggle('on', b.dataset.pos === box.position));
    document.querySelectorAll('#cb-align [data-align]').forEach(b => b.classList.toggle('on', b.dataset.align === box.align));
    if (!previewKey && $('#page-chatbox').classList.contains('active')) {
      previewKey = 'on';
      $('#cb-preview').src = '/chat.html?demo=1';
    }
  }
  // Al abrir la página (no antes, para no tener la animación corriendo de fondo).
  new MutationObserver(() => { if (box && $('#page-chatbox').classList.contains('active')) render(); else if (!$('#page-chatbox').classList.contains('active')) { previewKey = ''; $('#cb-preview').removeAttribute('src'); } })
    .observe($('#page-chatbox'), { attributes: true, attributeFilter: ['class'] });

  const url = () => `${location.origin}/chat.html`;
  $('#cb-url').value = url();
  $('#cb-copy').onclick = () => copy(url());
  $('#cb-open').onclick = () => window.open(url(), '_blank');
  $('#cb-obs').onclick = run(async () => {
    if (!obsConnected()) { toast('Primero conecta OBS en Conexiones → OBS (o copia la URL a mano).', true); return; }
    const r = await api('POST', '/api/obs/add-source', { kind: 'chatbox' });
    toast(`${r.created ? 'Añadida' : 'Actualizada'} “${r.name}” en “${r.sceneName}”`);
  });
  $('#cb-test').onclick = run(() => api('POST', '/api/chat/test', { text: '¡Hola! Así se ve el chat en pantalla Kappa' }));

  function onMessage(msg) {
    if ((msg.type === 'snapshot' || msg.type === 'config') && msg.config?.chat?.box) {
      // No pisar lo que se está escribiendo.
      if (!box || JSON.stringify(box) !== JSON.stringify(msg.config.chat.box)) { box = structuredClone(msg.config.chat.box); render(); }
    }
  }
  return { onMessage };
}
