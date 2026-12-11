// Panel · Título y categoría del directo (Twitch) y perfiles guardados.
import { STREAM_LANGUAGES, cleanTags } from '/shared/defaults.js';

export function createStreamInfoUi({ api, toast, run, esc, debounce }) {
  const $ = s => document.querySelector(s);
  let stream = null;   // config.stream (perfiles y comandos)
  let draft = { title: '', categoryId: '', categoryName: '', categoryArt: '', tags: [], language: '', branded: false };
  let loadedOnce = false;
  const savePresets = debounce(() => api('PUT', '/api/stream/presets', {
    presets: stream.presets, chatCommands: stream.chatCommands, titleCommand: stream.titleCommand, gameCommand: stream.gameCommand
  }).catch(e => toast(e.message, true)), 400);
  const art = (url, w = 52, h = 72) => String(url || '').replace('{width}', w).replace('{height}', h);

  $('#si-lang').innerHTML = `<option value="">— Sin cambiar —</option>` + STREAM_LANGUAGES.map(([k, n]) => `<option value="${k}">${n}</option>`).join('');

  function renderDraft() {
    if (document.activeElement !== $('#si-title')) $('#si-title').value = draft.title;
    $('#si-count').textContent = `${$('#si-title').value.length}/140`;
    $('#si-cat-now').innerHTML = draft.categoryId
      ? `${draft.categoryArt ? `<img src="${esc(art(draft.categoryArt))}" alt="">` : ''}<b>${esc(draft.categoryName)}</b><button class="btn sm ghost" id="si-cat-clear" title="Sin categoría">✕</button>`
      : '<span class="muted small">Sin categoría</span>';
    const clr = $('#si-cat-clear');
    if (clr) clr.onclick = () => { Object.assign(draft, { categoryId: '', categoryName: '', categoryArt: '' }); renderDraft(); };
    for (const t of [...$('#si-tags').querySelectorAll('.tag')]) t.remove();
    $('#si-tag-in').insertAdjacentHTML('beforebegin', draft.tags.map((t, i) => `<span class="tag">${esc(t)}<button data-tag="${i}" title="Quitar">×</button></span>`).join(''));
    $('#si-lang').value = draft.language && STREAM_LANGUAGES.some(([k]) => k === draft.language) ? draft.language : '';
    $('#si-branded').checked = !!draft.branded;
  }
  async function load() {
    $('#si-msg').textContent = 'Leyendo de Twitch…';
    try {
      const r = await api('GET', '/api/stream/info');
      draft = { ...draft, ...r.info };
      $('#si-problem').textContent = r.problem ? `⚠️ ${r.problem}` : '';
      $('#si-msg').textContent = '';
      loadedOnce = true;
      renderDraft();
    } catch (e) {
      $('#si-problem').textContent = `⚠️ ${e.message}`;
      $('#si-msg').textContent = '';
    }
  }
  new MutationObserver(() => { if ($('#page-streaminfo').classList.contains('active') && !loadedOnce) load(); })
    .observe($('#page-streaminfo'), { attributes: true, attributeFilter: ['class'] });
  $('#si-reload').onclick = () => load();
  $('#si-title').oninput = e => { draft.title = e.target.value; $('#si-count').textContent = `${draft.title.length}/140`; };
  $('#si-lang').onchange = e => { draft.language = e.target.value; };
  $('#si-branded').onchange = e => { draft.branded = e.target.checked; };

  // Etiquetas: Enter o coma para añadir, × para quitar.
  $('#si-tag-in').onkeydown = e => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      const next = cleanTags([...draft.tags, e.target.value]);
      if (next.length === draft.tags.length && e.target.value.trim()) toast(draft.tags.length >= 10 ? 'Máximo 10 etiquetas.' : 'Esa etiqueta no vale (solo letras y números) o ya está.', true);
      draft.tags = next; e.target.value = ''; renderDraft(); $('#si-tag-in').focus();
    } else if (e.key === 'Backspace' && !e.target.value && draft.tags.length) { draft.tags.pop(); renderDraft(); $('#si-tag-in').focus(); }
  };
  $('#si-tags').onclick = e => {
    const b = e.target.closest('[data-tag]');
    if (b) { draft.tags.splice(Number(b.dataset.tag), 1); renderDraft(); } else $('#si-tag-in').focus();
  };

  // Búsqueda de categorías.
  let searchSeq = 0;
  const search = debounce(async q => {
    const seq = ++searchSeq;
    if (!q.trim()) { $('#si-cat-results').innerHTML = ''; return; }
    try {
      const list = await api('GET', `/api/stream/categories?q=${encodeURIComponent(q)}`);
      if (seq !== searchSeq) return;
      $('#si-cat-results').innerHTML = list.length ? list.map((g, i) => `<button data-cat="${i}"><img src="${esc(art(g.art))}" alt="" loading="lazy"><span>${esc(g.name)}</span></button>`).join('') : '<p class="small muted">Nada con ese nombre.</p>';
      $('#si-cat-results').onclick = e => {
        const b = e.target.closest('[data-cat]'); if (!b) return;
        const g = list[Number(b.dataset.cat)];
        Object.assign(draft, { categoryId: g.id, categoryName: g.name, categoryArt: g.art });
        $('#si-cat-q').value = ''; $('#si-cat-results').innerHTML = '';
        renderDraft();
      };
    } catch (e) { if (seq === searchSeq) $('#si-cat-results').innerHTML = `<p class="small muted">${esc(e.message)}</p>`; }
  }, 300);
  $('#si-cat-q').oninput = e => search(e.target.value);

  $('#si-apply').onclick = run(async () => {
    const now = await api('PUT', '/api/stream/info', { title: draft.title, categoryId: draft.categoryId, tags: draft.tags, language: draft.language, branded: draft.branded });
    if (now) { draft = { ...draft, ...now }; renderDraft(); }
    toast('Título y categoría cambiados en Twitch.');
  });
  $('#si-save-preset').onclick = () => {
    if (!stream) return;
    const name = prompt('Nombre del perfil (p. ej. «Dota 2 ranked», «Charlando»):', draft.categoryName || '');
    if (!name?.trim()) return;
    stream.presets.push({ id: `p${Math.random().toString(36).slice(2, 9)}`, name: name.trim().slice(0, 40), title: draft.title, categoryId: draft.categoryId,
      categoryName: draft.categoryName, categoryArt: draft.categoryArt, tags: [...draft.tags], language: draft.language });
    renderPresets(); savePresets();
    toast('Perfil guardado.');
  };

  function renderPresets() {
    const list = stream?.presets || [];
    $('#si-presets').innerHTML = !list.length ? '<p class="small muted">Aún no tienes perfiles. Prepara el título y la categoría a la izquierda y pulsa «Guardar como perfil».</p>'
      : list.map((p, i) => `<div class="si-preset">
          ${p.categoryArt ? `<img src="${esc(art(p.categoryArt))}" alt="">` : '<span class="si-noart">📺</span>'}
          <div class="grow"><b>${esc(p.name)}</b><div class="small muted">${esc(p.title || '(título sin cambiar)')}</div><div class="small muted">${esc(p.categoryName || '')}${p.tags.length ? ` · ${p.tags.map(esc).join(', ')}` : ''}</div></div>
          <div class="si-preset-btns">
            <button class="btn sm primary" data-apply="${i}">Aplicar</button>
            <button class="btn sm ghost" data-load="${i}" title="Cargar en el editor para cambiarlo">✏️</button>
            <button class="btn sm ghost" data-up="${i}" title="Actualizar con lo que hay en el editor">💾</button>
            <button class="btn sm ghost" data-copy="${esc(p.id)}" title="Copiar el enlace para el Stream Deck">🔗</button>
            <button class="btn sm ghost" data-del="${i}" title="Borrar">✕</button>
          </div></div>`).join('');
  }
  $('#si-presets').onclick = run(async e => {
    const b = e.target.closest('button'); if (!b || !stream) return;
    const d = b.dataset, list = stream.presets;
    if (d.apply != null) {
      await savePresets.flush?.();
      const now = await api('POST', `/api/stream/presets/${list[+d.apply].id}/apply`);
      if (now) { draft = { ...draft, ...now }; renderDraft(); }
      toast(`Perfil «${list[+d.apply].name}» aplicado en Twitch.`);
    } else if (d.load != null) {
      const p = list[+d.load];
      draft = { ...draft, title: p.title, categoryId: p.categoryId, categoryName: p.categoryName, categoryArt: p.categoryArt, tags: [...p.tags], language: p.language };
      renderDraft(); toast('Perfil cargado en el editor (aún no se ha aplicado).');
    } else if (d.up != null) {
      Object.assign(list[+d.up], { title: draft.title, categoryId: draft.categoryId, categoryName: draft.categoryName, categoryArt: draft.categoryArt, tags: [...draft.tags], language: draft.language });
      renderPresets(); savePresets(); toast('Perfil actualizado.');
    } else if (d.copy) {
      await navigator.clipboard.writeText(`${location.origin}/api/trigger/stream-preset/${d.copy}`);
      toast('Enlace copiado.');
    } else if (d.del != null) {
      if (!confirm(`¿Borrar el perfil «${list[+d.del].name}»?`)) return;
      list.splice(+d.del, 1); renderPresets(); savePresets();
    }
  });

  $('#si-chat').onchange = e => { if (stream) { stream.chatCommands = e.target.checked; savePresets(); } };
  $('#si-cmd-title').oninput = e => { if (stream) { stream.titleCommand = e.target.value; savePresets(); } };
  $('#si-cmd-game').oninput = e => { if (stream) { stream.gameCommand = e.target.value; savePresets(); } };

  function onMessage(msg) {
    if ((msg.type === 'snapshot' || msg.type === 'config') && msg.config?.stream && !savePresets.pending()) {
      stream = structuredClone(msg.config.stream);
      renderPresets();
      for (const [sel, v, p] of [['#si-chat', stream.chatCommands, 'checked'], ['#si-cmd-title', stream.titleCommand, 'value'], ['#si-cmd-game', stream.gameCommand, 'value']]) {
        if (document.activeElement !== $(sel)) $(sel)[p] = v;
      }
    }
    if (msg.type === 'streamInfo' && msg.info && document.activeElement !== $('#si-title')) { draft = { ...draft, ...msg.info }; renderDraft(); }
    if (msg.type === 'twitchStatus') loadedOnce = false; // tras iniciar sesión, volver a leer
  }
  return { onMessage };
}
