// Panel · Raids de Twitch: buscar un canal, lanzar o cancelar la raid y la lista de canales guardados.
export function createRaidsUi({ api, toast, run, esc, debounce }) {
  const $ = s => document.querySelector(s);
  let cfg = null;      // config.raids
  let status = { pending: null, ready: false, loggedIn: false, live: {} };
  let results = [];
  let loadedOnce = false;

  const ago = t => {
    if (!t) return '';
    const d = Math.floor((Date.now() - t) / 86400000);
    return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : d < 30 ? `hace ${d} días` : d < 365 ? `hace ${Math.floor(d / 30)} meses` : `hace ${Math.floor(d / 365)} años`;
  };
  const av = (src, live, name = '') => `<div class="rd-av" data-ini="${esc((name[0] || '?').toUpperCase())}">${src ? `<img src="${esc(src)}" alt="" onerror="this.remove()">` : ''}${live ? '<span class="rd-dot">LIVE</span>' : ''}</div>`;
  const savedIds = () => new Set((cfg?.saved || []).map(s => s.id));

  function renderState() {
    $('#rd-state').textContent = !status.loggedIn ? 'Inicia sesión con Twitch (Conexiones → Twitch).'
      : !status.ready ? '⚠ Vuelve a iniciar sesión en Twitch para dar el permiso de raids.' : '';
    $('#rd-state').style.color = status.loggedIn && status.ready ? '' : 'var(--warn)';
  }

  // ---- raid en marcha (cuenta atrás de 90 s de Twitch) ----
  let tick = null;
  function renderPending() {
    const p = status.pending, box = $('#rd-pending');
    clearInterval(tick);
    box.hidden = !p;
    if (!p) return;
    const draw = () => {
      const left = Math.max(0, 90 - Math.floor((Date.now() - p.at) / 1000));
      box.innerHTML = `<img src="${esc(p.avatar)}" alt="">
        <div><div class="small muted">Raid en marcha a</div><b>${esc(p.name)}</b>
          <div class="small muted">${left ? `Sale sola en <span class="rd-count">${left}</span> s · o pulsa «Raid ahora» en Twitch` : 'Saliendo…'}</div></div>
        <div class="rd-acts"><a class="btn sm ghost" href="https://dashboard.twitch.tv/" target="_blank" rel="noopener">Abrir Twitch</a><button class="btn sm" id="rd-cancel">Cancelar raid</button></div>`;
      $('#rd-cancel').onclick = run(async () => { await api('POST', '/api/raids/cancel'); toast('Raid cancelada.'); });
    };
    draw();
    tick = setInterval(draw, 1000);
  }

  // ---- búsqueda ----
  function renderResults() {
    const have = savedIds();
    $('#rd-results').innerHTML = results.map((c, i) => `
      <div class="rd-row ${c.live ? 'live' : ''}">
        ${av(c.avatar, c.live, c.name)}
        <div class="rd-info"><b>${esc(c.name)}</b><span class="small muted">${c.live ? `🔴 ${esc(c.game || 'En directo')}${c.title ? ` · ${esc(c.title)}` : ''}` : 'Desconectado'}</span></div>
        <div class="rd-acts">
          ${have.has(c.id) ? '<span class="small muted">Guardado</span>' : `<button class="btn sm ghost" data-save="${i}" title="Guardar para la próxima">☆ Guardar</button>`}
          <button class="btn sm rd-go" data-raid="${i}" ${c.live ? '' : 'title="No está en directo: Twitch no dejará hacer la raid"'}>🚀 Raid</button>
        </div>
      </div>`).join('');
  }
  const search = run(async () => {
    const q = $('#rd-q').value.trim();
    if (!q) { results = []; renderResults(); return; }
    $('#rd-search').disabled = true;
    try { results = await api('GET', `/api/raids/search?q=${encodeURIComponent(q)}`); }
    finally { $('#rd-search').disabled = false; }
    if (!results.length) $('#rd-results').innerHTML = '<p class="small muted">No encontré ningún canal con ese nombre.</p>';
    else renderResults();
  });
  $('#rd-search').onclick = search;
  $('#rd-q').addEventListener('keydown', e => { if (e.key === 'Enter') search(); });
  $('#rd-results').addEventListener('click', run(async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const c = results[b.dataset.save ?? b.dataset.raid];
    if (!c) return;
    if (b.dataset.save != null) { await api('POST', '/api/raids/saved', c); toast(`${c.name} guardado.`); return; }
    await startRaid(c);
  }));

  async function startRaid(c) {
    if (status.pending) throw new Error('Ya hay una raid en marcha: cancélala primero.');
    if (!confirm(`¿Lanzar la raid a ${c.name}?`)) return;
    await api('POST', '/api/raids/start', c);
    toast(`🚀 Raid a ${c.name} en marcha.`);
  }

  // ---- guardados ----
  function renderSaved() {
    if (!cfg) return;
    const f = $('#rd-filter').value.trim().toLowerCase(), onlyLive = $('#rd-only-live').checked;
    const live = status.live || {};
    const list = cfg.saved
      .filter(s => (!f || s.name.toLowerCase().includes(f) || s.login.includes(f) || s.note.toLowerCase().includes(f)) && (!onlyLive || live[s.id]))
      .sort((a, b) => (!!live[b.id] - !!live[a.id]) || (b.lastRaid - a.lastRaid) || a.name.localeCompare(b.name));
    $('#rd-saved').innerHTML = list.length ? list.map(s => {
      const l = live[s.id];
      const meta = [l ? `🔴 ${esc(l.game || 'En directo')} · ${l.viewers} espectadores` : 'Desconectado',
        s.count ? `${s.count} raid${s.count === 1 ? '' : 's'}, la última ${ago(s.lastRaid)}` : 'Sin raids todavía'].join(' · ');
      return `<div class="rd-row ${l ? 'live' : ''}" data-id="${esc(s.id)}">
        ${av(s.avatar, !!l, s.name)}
        <div class="rd-info"><b>${esc(s.name)}</b><span class="small muted">${meta}</span>
          <input class="rd-note small" data-note="${esc(s.id)}" value="${esc(s.note)}" placeholder="Nota (p. ej. «nos devuelve raids», «juega terror»)" maxlength="80"></div>
        <div class="rd-acts">
          <a class="btn sm ghost" href="https://twitch.tv/${esc(s.login)}" target="_blank" rel="noopener" title="Abrir su canal">↗</a>
          <button class="btn sm ghost" data-del="${esc(s.id)}" title="Quitar de guardados">✕</button>
          <button class="btn sm rd-go" data-go="${esc(s.id)}" ${l ? '' : 'title="No está en directo: Twitch no dejará hacer la raid"'}>🚀 Raid</button>
        </div>
      </div>`;
    }).join('') : `<p class="small muted">${cfg.saved.length ? 'Ningún guardado coincide.' : 'Aún no hay canales guardados: se guardan solos al hacerles raid, o con ☆ Guardar en la búsqueda.'}</p>`;
  }
  $('#rd-filter').oninput = renderSaved;
  $('#rd-only-live').onchange = renderSaved;
  $('#rd-refresh').onclick = run(async () => { status = await api('GET', '/api/raids?force=1'); renderSaved(); toast('Estado actualizado.'); });
  $('#rd-saved').addEventListener('click', run(async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const s = cfg.saved.find(x => x.id === (b.dataset.del || b.dataset.go));
    if (!s) return;
    if (b.dataset.del) { if (confirm(`¿Quitar a ${s.name} de los guardados?`)) await api('DELETE', `/api/raids/saved/${s.id}`); return; }
    await startRaid(s);
  }));
  const saveNote = debounce((id, note) => api('PATCH', `/api/raids/saved/${id}`, { note }).catch(e => toast(e.message, true)), 500);
  $('#rd-saved').addEventListener('input', e => {
    const id = e.target.dataset?.note;
    if (!id) return;
    const s = cfg.saved.find(x => x.id === id);
    if (s) s.note = e.target.value;
    saveNote(id, e.target.value);
  });

  // ---- ajustes ----
  const saveCfg = debounce(() => api('PUT', '/api/raids', { message: cfg.message, shoutout: cfg.shoutout }).catch(e => toast(e.message, true)), 400);
  $('#rd-message').oninput = e => { cfg.message = e.target.value; saveCfg(); };
  $('#rd-so').onchange = e => { cfg.shoutout = e.target.checked; saveCfg(); };
  function fillCfg() {
    if (document.activeElement !== $('#rd-message')) $('#rd-message').value = cfg.message;
    $('#rd-so').checked = cfg.shoutout;
  }

  // Al abrir la página se mira quién está en directo.
  async function load() {
    loadedOnce = true;
    try { status = await api('GET', '/api/raids'); } catch (e) { toast(e.message, true); }
    renderState(); renderSaved();
  }
  new MutationObserver(() => { if ($('#page-raids').classList.contains('active')) { if (!loadedOnce) load(); } else loadedOnce = false; })
    .observe($('#page-raids'), { attributes: true, attributeFilter: ['class'] });

  function onConfig(c) {
    if (!c.raids) return;
    cfg = c.raids;
    fillCfg();
    // no repintar mientras se escribe una nota
    if (!document.activeElement?.dataset?.note) renderSaved();
    if (results.length) renderResults();
  }
  function onMessage(msg) {
    switch (msg.type) {
      case 'snapshot':
        if (msg.mode === 'cloud') return;
        if (msg.raids) status = msg.raids;
        onConfig(msg.config);
        renderState(); renderPending();
        break;
      case 'config': onConfig(msg.config); break;
      case 'raids':
        status = msg.raids;
        renderState(); renderPending();
        if (!document.activeElement?.dataset?.note) renderSaved();
        break;
    }
  }
  return { onMessage };
}
