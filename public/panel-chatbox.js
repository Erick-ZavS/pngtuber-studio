// Panel: chat en pantalla (/chat.html) con varios diseños.
export function createChatBoxUi({ api, toast, run, copy, debounce, obsConnected }) {
  const $ = s => document.querySelector(s);
  let box = null;
  const save = debounce(() => api('PUT', '/api/chat', { box }).catch(e => toast(e.message, true)), 400);
  const binds = [
    ['#cb-pos', 'position', 'text'], ['#cb-width', 'width', 'num'], ['#cb-font', 'fontSize', 'num'], ['#cb-max', 'maxMessages', 'num'],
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
  // La vista previa usa mensajes de ejemplo; se recarga solo al cambiar el diseño o la posición.
  let previewKey = '';
  function render() {
    document.querySelectorAll('#cb-styles [data-style]').forEach(b => b.classList.toggle('on', b.dataset.style === box.style));
    for (const [sel, key, kind] of binds) {
      const el = $(sel);
      if (document.activeElement === el) continue;
      if (kind === 'check') el.checked = !!box[key]; else el.value = box[key] ?? '';
    }
    const key = `${box.style}|${box.position}`;
    if (key !== previewKey && $('#page-chatbox').classList.contains('active')) {
      previewKey = key;
      $('#cb-preview').src = `/chat.html?demo=1&style=${box.style}&pos=${box.position}`;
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
