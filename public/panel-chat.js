// Panel: pantalla de moderadores (enlaces, stickers propios, rachas), chat en vivo y bot de música.
export function createChatUi({ api, toast, run, esc, copy, uploadFile, debounce, obsConnected }) {
  const $ = s => document.querySelector(s);
  let chat = null, music = null, twitch = {}, kick = {}, status = {}, mstate = null, relayStatus = {}, online = [];
  const fmt = s => (s ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '');

  // ---------------- ajustes del chat ----------------
  const saveChat = debounce(() => api('PUT', '/api/chat', chat).then(c => { chat = c; fillChatHelp(); }).catch(e => toast(e.message, true)), 400);
  const bindings = [
    ['#ch-enabled', 'enabled', 'check'], ['#ch-channel', 'twitchChannel', 'text'],
    ['#bd-duration', 'board.duration', 'num'], ['#bd-max', 'board.maxItems', 'num'],
    ['#sk-enabled', 'streak.enabled', 'check'], ['#sk-min', 'streak.min', 'num'], ['#sk-gap', 'streak.gapSec', 'num'], ['#sk-strict', 'streak.strict', 'check'],
    ['#sk-per', 'streak.perMessage', 'num'], ['#sk-emojis', 'streak.emojis', 'check'],
    ['#sk-pos', 'streak.position', 'text'], ['#sk-scale', 'streak.scale', 'num']
  ];
  const get = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
  const set = (o, p, v) => { const ks = p.split('.'), last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };
  function bind(list, target, save) {
    for (const [sel, path, kind] of list) {
      const el = $(sel);
      el.addEventListener(kind === 'check' || el.tagName === 'SELECT' ? 'change' : 'input', () => {
        const obj = target();
        if (!obj) return;
        const v = kind === 'check' ? el.checked : kind === 'num' ? Number(el.value) : el.value;
        if (kind === 'num' && !Number.isFinite(v)) return;
        set(obj, path, v);
        save();
      });
      // Al salir del campo se muestra el valor ya corregido por el servidor.
      el.addEventListener('blur', () => setTimeout(() => fillFields(list, target()), 600));
    }
  }
  function fillFields(list, obj) {
    if (!obj) return;
    for (const [sel, path, kind] of list) {
      const el = $(sel);
      if (document.activeElement === el) continue;
      if (kind === 'check') el.checked = !!get(obj, path); else el.value = get(obj, path) ?? '';
    }
  }
  bind(bindings, () => chat, saveChat);

  function fillChatHelp() {
    $('#ch-channel').placeholder = twitch.login ? `${twitch.login} (tu sesión de Twitch)` : 'nombre del canal';
    $('#ch-reply-note').innerHTML = !twitch.login
      ? 'Sin sesión de Twitch el chat se lee en modo invitado y el bot no puede responder.'
      : twitch.canChat
        ? 'El bot responde en el chat con tu cuenta de Twitch.'
        : '⚠ Para que el bot responda en el chat, vuelve a iniciar sesión en <b>Conexiones → Twitch</b> (hace falta un permiso nuevo).';
    renderStickers();
  }

  function renderStickers() {
    $('#st-custom').innerHTML = chat.board.stickers.length
      ? chat.board.stickers.map((s, i) => `<div class="st"><img src="${esc(s.url)}" alt=""><code>${esc(s.name)}</code><button class="btn sm ghost danger" data-del="${i}">Quitar</button></div>`).join('')
      : '<p class="small muted">Aún no tienes stickers propios.</p>';
  }
  $('#st-custom').addEventListener('click', e => {
    const i = e.target.dataset?.del;
    if (i == null) return;
    chat.board.stickers.splice(Number(i), 1);
    renderStickers();
    saveChat();
  });
  $('#st-new').onclick = () => {
    const name = $('#st-new-name').value.trim().toLowerCase().replace(/\s+/g, '');
    if (!/^[a-z0-9_áéíóúñ]{2,24}$/i.test(name)) { toast('Ponle un nombre de 2 a 24 letras o números, sin espacios.', true); return; }
    if (chat.board.stickers.some(s => s.name === name)) { toast('Ya hay un sticker con ese nombre.', true); return; }
    $('#st-file').click();
  };
  $('#st-file').addEventListener('change', run(async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const url = await uploadFile(f);
    chat.board.stickers.push({ name: $('#st-new-name').value.trim().toLowerCase().replace(/\s+/g, ''), url });
    $('#st-new-name').value = '';
    renderStickers();
    saveChat();
    toast('Sticker añadido');
  }));

  // ---------------- estado y registro del chat ----------------
  function renderStatus() {
    const el = $('#ch-status');
    const s = status || {};
    const txt = { connected: `Leyendo el chat de Twitch #${s.channel}${s.canReply ? ' · el bot puede responder' : ''}`, connecting: `Conectando con #${s.channel || '…'}…`, disconnected: 'Twitch: sin conectar (escribe un canal o inicia sesión en Conexiones → Twitch).' }[s.state] || '';
    el.textContent = s.error ? `${txt} ${s.error}` : txt;
    el.className = `status-line ${s.state === 'connected' ? 'ok' : s.error ? 'bad' : ''}`;
  }

  function addLog(m) {
    const box = $('#ch-log');
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 30;
    const div = document.createElement('div');
    div.className = 'm';
    div.innerHTML = `<span class="pl ${m.platform}">${m.platform === 'kick' ? 'Kick' : 'Twitch'}</span><b style="color:${/^#[0-9a-f]{3,8}$/i.test(m.color || '') ? m.color : '#9b8cff'}">${esc(m.user)}</b>`
      + m.parts.map(p => (p.t === 'emote' ? `<img src="${esc(p.url)}" alt="${esc(p.name)}" title="${esc(p.name)}">` : esc(p.v))).join('');
    box.appendChild(div);
    while (box.children.length > 120) box.firstChild.remove();
    if (atBottom) box.scrollTop = box.scrollHeight;
  }

  $('#ch-reconnect').onclick = run(() => api('POST', '/api/chat/reconnect'));
  const test = text => api('POST', '/api/chat/test', { text });

  // ---------------- moderadores ----------------
  const modLink = u => `${kick.relayUrl}/mod#r=${chat.mods.room}&t=${u.token}`;
  function renderMods() {
    if (!chat) return;
    const users = chat.mods.users;
    const hasRelay = !!(kick.relayUrl && kick.hasRelayKey);
    const r = relayStatus || {};
    const el = $('#md-relay');
    if (!hasRelay) {
      el.innerHTML = '⚠ Para que entren desde fuera de tu PC hace falta el <b>receptor en internet</b> (el mismo de Kick: Conexiones → Kick → «Receptor en internet»). Sin él solo puedes usar la pantalla tú, desde aquí.';
      el.className = 'status-line bad';
    } else {
      el.textContent = r.state === 'connected' ? `Receptor conectado: tus moderadores pueden entrar.` : r.error || (r.state === 'connecting' ? 'Conectando con el receptor…' : 'Receptor sin conectar.');
      el.className = `status-line ${r.state === 'connected' ? 'ok' : r.error ? 'bad' : ''}`;
    }
    $('#md-list').innerHTML = users.length
      ? users.map(u => `<div class="md"><span class="on${online.includes(u.name) ? ' live' : ''}" title="${online.includes(u.name) ? 'Conectado ahora' : 'Sin conectar'}"></span><span class="nm">${esc(u.name)}</span>
          <button class="btn sm" data-copy="${esc(u.id)}" ${hasRelay ? '' : 'disabled'}>Copiar enlace</button>
          <button class="btn sm ghost" data-reset="${esc(u.id)}" title="El enlace anterior deja de funcionar">Nuevo enlace</button>
          <button class="btn sm ghost danger" data-del="${esc(u.id)}">Quitar</button></div>`).join('')
      : '<p class="small muted">Aún no has añadido a nadie.</p>';
    const p = $('#md-online');
    p.textContent = online.length ? `En línea: ${online.join(', ')}` : 'Ningún moderador conectado';
    p.className = `pill ${online.length ? 'ok' : ''}`;
  }
  $('#md-list').addEventListener('click', run(async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const u = chat.mods.users.find(x => x.id === (b.dataset.copy || b.dataset.reset || b.dataset.del));
    if (!u) return;
    if (b.dataset.copy) await copy(modLink(u));
    else if (b.dataset.reset) {
      if (!confirm(`¿Crear un enlace nuevo para ${u.name}? El anterior dejará de funcionar.`)) return;
      const nu = await api('POST', `/api/mods/${u.id}/reset`);
      await copy(modLink(nu));
      toast(`Enlace nuevo de ${u.name} copiado`);
    } else if (confirm(`¿Quitar a ${u.name}? Perderá el acceso al momento.`)) await api('DELETE', `/api/mods/${u.id}`);
  }));
  let addingMod = false;
  $('#md-add').onclick = run(async () => {
    const name = $('#md-name').value.trim();
    if (!name) { toast('Escribe un nombre.', true); return; }
    if (addingMod) return; // evita crear dos si se pulsa dos veces (o Enter + clic)
    addingMod = true;
    $('#md-add').disabled = true;
    let u;
    try { u = await api('POST', '/api/mods', { name }); } finally { addingMod = false; $('#md-add').disabled = false; }
    $('#md-name').value = '';
    // El servidor ya avisó del cambio de configuración (que trae al moderador nuevo) antes de responder:
    // solo se añade si aún no está, para no verlo repetido.
    if (!chat.mods.users.some(x => x.id === u.id)) chat.mods.users.push(u);
    renderMods();
    if (kick.relayUrl && kick.hasRelayKey) { await copy(modLink(u)); toast(`Enlace de ${u.name} copiado: envíaselo por privado`); }
  });
  addEventListener('message', e => {
    if (e.origin === location.origin && e.source === $('#md-frame').contentWindow && e.data?.ondaModHeight) $('#md-frame').style.height = `${Math.min(1400, e.data.ondaModHeight + 4)}px`;
  });
  $('#md-name').addEventListener('keydown', e => { if (e.key === 'Enter') $('#md-add').click(); });
  $('#md-wheels').onchange = run(async e => { await api('PUT', '/api/mods/settings', { wheels: e.target.checked }); });
  $('#md-music').onchange = run(async e => { await api('PUT', '/api/mods/settings', { music: e.target.checked }); });
  $('#ch-test-streak').onclick = run(async () => {
    const n = Math.max(chat.streak.min, 5);
    for (let i = 0; i < n; i++) { await test('Kappa'); await new Promise(r => setTimeout(r, 350)); }
  });

  // ---------------- URLs y OBS ----------------
  const chatUrl = () => `${location.origin}/chat-overlay.html`;
  const musicUrl = () => `${location.origin}/music.html`;
  const addToObs = kind => run(async () => {
    if (!obsConnected()) { toast('Primero conecta OBS en Conexiones → OBS (o copia la URL a mano).', true); return; }
    const r = await api('POST', '/api/obs/add-source', { kind });
    toast(`${r.created ? 'Añadida' : 'Actualizada'} “${r.name}” en “${r.sceneName}”`);
  });
  $('#ch-copy').onclick = () => copy(chatUrl());
  const streakUrl = () => `${chatUrl()}?show=streak`;
  $('#sk-copy').onclick = () => copy(streakUrl());
  $('#ch-open').onclick = () => window.open(chatUrl(), '_blank');
  $('#ch-obs').onclick = addToObs('chat');
  $('#mu-copy').onclick = () => copy(musicUrl());
  $('#mu-open').onclick = () => window.open(musicUrl(), '_blank');
  $('#mu-obs').onclick = addToObs('music');
  const cardUrl = () => `${location.origin}/music.html?audio=0`;
  $('#mu-card-copy').onclick = () => copy(cardUrl());
  $('#mu-card-open').onclick = () => window.open(cardUrl(), '_blank');
  $('#mu-card-obs').onclick = addToObs('music-card');

  // Tarjeta «sonando ahora»: posición, tamaño y si se muestra.
  function fillWidget() {
    const w = music?.widget;
    if (!w) return;
    $('#mu-w-show').checked = w.show;
    if (document.activeElement !== $('#mu-w-scale')) $('#mu-w-scale').value = w.scale;
    document.querySelectorAll('#mu-w-pos [data-a]').forEach(b => b.classList.toggle('on', b.dataset.a === w.position));
  }
  // ---- letra ----
  function fillLyrics() {
    const l = music?.lyrics;
    if (!l) return;
    $('#ly-show').checked = l.show;
    $('#ly-plain').checked = l.plain;
    for (const [s, v] of [['#ly-scale', l.scale], ['#ly-offset', l.offsetMs / 1000], ['#ly-color', l.color], ['#ly-hl', l.highlight]]) if (document.activeElement !== $(s)) $(s).value = v;
    document.querySelectorAll('#ly-pos [data-a]').forEach(b => b.classList.toggle('on', b.dataset.a === l.position));
    document.querySelectorAll('#ly-styles [data-style]').forEach(b => b.classList.toggle('on', b.dataset.style === l.style));
    $('#ly-url').textContent = `${location.origin}/music.html?audio=0&widget=0&lyrics=1`;
  }
  const lySet = (k, v) => { if (!music) return; music.lyrics[k] = v; fillLyrics(); saveMusic(); };
  $('#ly-show').onchange = e => { lySet('show', e.target.checked); lyricsStatus(); };
  $('#ly-plain').onchange = e => lySet('plain', e.target.checked);
  $('#ly-scale').oninput = e => lySet('scale', Number(e.target.value));
  $('#ly-offset').oninput = e => { const v = Number(e.target.value); if (Number.isFinite(v)) lySet('offsetMs', Math.round(v * 1000)); };
  $('#ly-color').oninput = e => lySet('color', e.target.value);
  $('#ly-hl').oninput = e => lySet('highlight', e.target.value);
  document.querySelectorAll('#ly-pos [data-a]').forEach(b => b.addEventListener('click', () => lySet('position', b.dataset.a)));
  document.querySelectorAll('#ly-styles [data-style]').forEach(b => b.addEventListener('click', () => lySet('style', b.dataset.style)));
  // Qué letra encontró para la canción actual.
  let lyFor = '';
  async function lyricsStatus(cur) {
    const el = $('#ly-status');
    if (cur !== undefined) lyFor = cur?.id || '';
    if (!music?.lyrics?.show) { el.textContent = ''; return; }
    if (!lyFor) { el.textContent = 'Cuando suene una canción, aquí verás si tiene letra.'; return; }
    const id = lyFor;
    try {
      const r = await api('GET', `/api/music/lyrics?id=${encodeURIComponent(id)}`);
      if (id !== lyFor) return;
      el.textContent = r.found ? (r.synced ? `✅ Letra con tiempos: «${r.track}» de ${r.artist}` : `📝 Solo letra sin tiempos: «${r.track}» de ${r.artist}${music.lyrics.plain ? '' : ' (activa la opción de abajo para verla)'}`) : '❌ No se encontró la letra de esta canción.';
    } catch { el.textContent = ''; }
  }
  $('#mu-w-show').onchange = e => { music.widget.show = e.target.checked; saveMusic(); };
  $('#mu-w-scale').oninput = e => { music.widget.scale = Number(e.target.value); saveMusic(); };
  document.querySelectorAll('#mu-w-pos [data-a]').forEach(b => b.addEventListener('click', () => {
    music.widget.position = b.dataset.a;
    fillWidget();
    saveMusic();
  }));

  // ---------------- música ----------------
  const saveMusic = debounce(() => api('PUT', '/api/music', music).then(m => { music = m; }).catch(e => toast(e.message, true)), 400);
  const musicBindings = [
    ['#mu-enabled', 'enabled', 'check'], ['#mu-c-request', 'request', 'text'], ['#mu-c-skip', 'skip', 'text'], ['#mu-c-queue', 'queue', 'text'],
    ['#mu-c-song', 'song', 'text'], ['#mu-c-remove', 'remove', 'text'], ['#mu-c-pause', 'pause', 'text'], ['#mu-c-resume', 'resume', 'text'], ['#mu-pause-who', 'pauseWho', 'text'], ['#mu-who', 'who', 'text'], ['#mu-max-user', 'maxPerUser', 'num'],
    ['#mu-max-min', 'maxMinutes', 'num'], ['#mu-votes', 'voteSkip', 'num'], ['#mu-replies', 'replies', 'check'], ['#mu-volume', 'volume', 'num']
  ];
  bind(musicBindings, () => music, saveMusic);

  const thumb = id => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/mqdefault.jpg`;
  function renderMusic() {
    const s = mstate;
    if (!s) return;
    const cur = s.current;
    if ((cur?.id || "") !== lyFor) lyricsStatus(cur || null);
    $('#mu-now').innerHTML = cur
      ? `<img src="${thumb(cur.videoId)}" alt=""><div><div class="t">${esc(cur.title)}</div><div class="small muted">${esc(cur.author)}${cur.duration ? ` · ${fmt(cur.duration)}` : ''} · pedida por ${esc(cur.user)}${s.votes ? ` · ${s.votes} voto(s) para saltar` : ''}</div></div>`
      : '<p class="muted">No suena nada. Añade una canción o pídela desde el chat.</p>';
    $('#mu-pause').textContent = s.paused ? '▶ Seguir' : '⏸ Pausar';
    $('#mu-pause').disabled = $('#mu-skip').disabled = !cur;
    const p = $('#mu-players');
    p.textContent = s.players === 1 ? 'Reproductor abierto' : s.players ? `${s.players} reproductores (sonará repetido)` : 'Sin reproductor';
    p.className = `pill ${s.players === 1 ? 'ok' : s.players ? 'warn' : 'bad'}`;
    p.title = s.players ? '' : 'Añade la fuente “Onda - Música” a OBS o abre el reproductor para que suene la música.';
    $('#mu-queue').innerHTML = s.queue.length
      ? s.queue.map((q, i) => `<div class="q"><span class="muted">${i + 1}</span><img src="${thumb(q.videoId)}" alt=""><div class="meta"><div>${esc(q.title)}</div><div class="small muted">${esc(q.user)}${q.duration ? ` · ${fmt(q.duration)}` : ''}</div></div>
          <button class="btn sm ghost" data-act="up" data-id="${esc(q.id)}" title="Subir">↑</button><button class="btn sm ghost" data-act="down" data-id="${esc(q.id)}" title="Bajar">↓</button><button class="btn sm ghost danger" data-act="remove" data-id="${esc(q.id)}" title="Quitar">✕</button></div>`).join('')
      : '<p class="small muted">La cola está vacía.</p>';
    if (document.activeElement !== $('#mu-volume')) $('#mu-volume').value = s.volume;
  }
  const act = (a, body) => api('POST', `/api/music/${a}`, body);
  $('#mu-queue').addEventListener('click', run(async e => {
    const b = e.target.closest('[data-act]');
    if (b) await act(b.dataset.act, { id: b.dataset.id });
  }));
  $('#mu-pause').onclick = run(() => act(mstate?.paused ? 'resume' : 'pause'));
  $('#mu-skip').onclick = run(() => act('skip'));
  $('#mu-clear').onclick = run(async () => { if (mstate?.queue.length && confirm('¿Vaciar la cola?')) await act('clear'); });
  $('#mu-add').onclick = run(async () => {
    const q = $('#mu-add-text').value.trim();
    if (!q) return;
    $('#mu-add').disabled = true;
    try {
      const s = await act('add', { query: q });
      $('#mu-add-text').value = '';
      toast(`Añadida: ${s.title}`);
    } finally { $('#mu-add').disabled = false; }
  });
  $('#mu-add-text').addEventListener('keydown', e => { if (e.key === 'Enter') $('#mu-add').click(); });

  // ---------------- mensajes del servidor ----------------
  function onConfig(c) {
    twitch = c.twitch || {};
    kick = c.kick || {};
    if (c.chat && !saveChat.pending()) { chat = c.chat; fillFields(bindings, chat); fillChatHelp(); }
    if (c.chat) { $('#md-wheels').checked = c.chat.mods.wheels !== false; $('#md-music').checked = c.chat.mods.music !== false; }
    renderMods();
    if (c.music && !saveMusic.pending()) { music = c.music; fillFields(musicBindings, music); fillWidget(); fillLyrics(); }
    $('#ch-url').value = chatUrl();
    $('#sk-url').value = streakUrl();
    $('#mu-url').value = musicUrl();
    $('#mu-card-url').value = cardUrl();
  }

  function onMessage(msg) {
    switch (msg.type) {
      case 'snapshot':
        if (msg.mode === 'cloud') return;
        onConfig(msg.config);
        status = msg.chatStatus;
        renderStatus();
        $('#ch-log').innerHTML = '';
        (msg.chatLog || []).forEach(addLog);
        mstate = msg.music;
        renderMusic();
        relayStatus = msg.modRelayStatus || {};
        online = msg.modsOnline || [];
        renderMods();
        break;
      case 'modRelayStatus': relayStatus = msg.status; renderMods(); break;
      case 'modsOnline': online = msg.names; renderMods(); break;
      case 'config': if (msg.config.chat) onConfig(msg.config); break;
      case 'chatStatus': status = msg.status; renderStatus(); break;
      case 'chatMessage': addLog(msg.message); break;
      case 'music': mstate = msg.state; renderMusic(); break;
      case 'musicNotice': toast(msg.text, true); break;
    }
  }

  return { onMessage };
}
