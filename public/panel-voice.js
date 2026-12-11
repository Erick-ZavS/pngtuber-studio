// Panel: voz del chat (TTS), mascota y comentario fijado.
import { SAMPLES } from '/shared/samples.js';
import { MASCOT_GESTURES, DEFAULT_MASCOT, BUBBLE_PRESETS } from '/shared/defaults.js';
import { bubbleStyle } from '/shared/renderer.js';

export function createVoiceUi({ api, toast, run, esc, copy, debounce, obsConnected }) {
  const $ = s => document.querySelector(s);
  let chat = null, avatars = [], players = 0, pinned = null, voicesLoaded = false, ttsAvailable = true;

  // ---------------- guardar ----------------
  // Se manda solo lo de esta página (tts y bubble); el resto del chat no se toca.
  const save = debounce(() => api('PUT', '/api/chat', { tts: chat.tts, bubble: chat.bubble }).catch(e => toast(e.message, true)), 400);

  const binds = [
    ['#vc-enabled', 'tts.enabled', 'check'], ['#vc-names', 'tts.readNames', 'check'], ['#vc-template', 'tts.template', 'text'],
    ['#vc-commands', 'tts.skipCommands', 'check'], ['#vc-links', 'tts.skipLinks', 'check'], ['#vc-emotes', 'tts.readEmotes', 'check'],
    ['#vc-emojis', 'tts.readEmojis', 'check'], ['#vc-who', 'tts.who', 'text'], ['#vc-max', 'tts.maxChars', 'num'], ['#vc-queue', 'tts.maxQueue', 'num'],
    ['#vc-twitch', 'tts.platforms.twitch', 'check'], ['#vc-kick', 'tts.platforms.kick', 'check'], ['#vc-ignore', 'tts.ignore', 'text'],
    ['#vc-voice', 'tts.voice', 'text'], ['#vc-rate', 'tts.rate', 'num'], ['#vc-volume', 'tts.volume', 'num'],
    ['#bb-pos', 'bubble.position', 'text'], ['#bb-scale', 'bubble.scale', 'num'], ['#bb-user', 'bubble.showUser', 'check'],
    ['#bb-bg', 'bubble.bg', 'text'], ['#bb-fg', 'bubble.fg', 'text'], ['#bb-border', 'bubble.border', 'text'], ['#bb-opacity', 'bubble.opacity', 'num'],
    ['#bb-bw', 'bubble.borderWidth', 'num'], ['#bb-radius', 'bubble.radius', 'num'], ['#bb-maxw', 'bubble.maxWidth', 'num'], ['#bb-font', 'bubble.font', 'text'],
    ['#bb-shadow', 'bubble.shadow', 'check'], ['#bb-tail', 'bubble.tail', 'check']
  ];
  // Vista previa del globo con el mismo estilo que en el stream.
  function bubblePreview() {
    if (!chat) return;
    const d = $('#bb-demo');
    d.className = 'pt-bubble pos-top bb-static';
    bubbleStyle(d, chat.bubble);
    d.style.setProperty('--bs', String(chat.bubble.scale));
    d.querySelector('.pt-bubble-user').hidden = !chat.bubble.showUser;
    $('#bb-styles').querySelectorAll('[data-style]').forEach(b => b.classList.toggle('on', b.dataset.style === chat.bubble.style));
  }
  $('#bb-styles').addEventListener('click', e => {
    const b = e.target.closest('[data-style]');
    if (!b || !chat) return;
    Object.assign(chat.bubble, BUBBLE_PRESETS[b.dataset.style], { style: b.dataset.style });
    fill(); save();
  });
  const get = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
  const set = (o, p, v) => { const ks = p.split('.'), last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };
  for (const [sel, path, kind] of binds) {
    const el = $(sel);
    el.addEventListener(kind === 'check' || el.tagName === 'SELECT' ? 'change' : 'input', () => {
      if (!chat) return;
      const v = kind === 'check' ? el.checked : kind === 'num' ? Number(el.value) : el.value;
      if (kind === 'num' && !Number.isFinite(v)) return;
      set(chat, path, v);
      if (path === 'tts.readNames') $('#vc-template-row').hidden = !v;
      if (path === 'tts.enabled') renderNote();
      if (path.startsWith('bubble.')) bubblePreview();
      save();
    });
  }
  function fill() {
    for (const [sel, path, kind] of binds) {
      const el = $(sel);
      if (document.activeElement === el) continue;
      if (kind === 'check') el.checked = !!get(chat, path); else el.value = get(chat, path) ?? '';
    }
    $('#vc-template-row').hidden = !chat.tts.readNames;
    bubblePreview();
  }

  // ---------------- voces ----------------
  async function loadVoices() {
    if (voicesLoaded) return;
    voicesLoaded = true;
    try {
      const r = await api('GET', '/api/tts/voices');
      ttsAvailable = r.available;
      const sel = $('#vc-voice');
      sel.innerHTML = '<option value="">La voz predeterminada de Windows</option>'
        + r.voices.map(v => `<option value="${esc(v.name)}">${esc(v.name)} (${esc(v.lang)})</option>`).join('');
      sel.value = chat?.tts.voice || '';
      $('#vc-voice-note').textContent = r.available
        ? (r.voices.some(v => /^es/i.test(v.lang)) ? 'Son las voces instaladas en Windows. Puedes añadir más en Configuración → Hora e idioma → Voz.' : 'No hay voces en español instaladas: añádelas en Configuración de Windows → Hora e idioma → Voz.')
        : 'Las voces de Windows no están disponibles: se usará la voz del navegador (la mascota se moverá sin seguir el volumen exacto).';
    } catch { voicesLoaded = false; }
  }

  // ---------------- estado ----------------
  function renderNote() {
    const p = $('#vc-players');
    p.className = `pill ${players === 1 ? 'ok' : players > 1 ? 'warn' : 'bad'}`;
    p.textContent = players === 0 ? 'Sin fuente en OBS' : players === 1 ? 'Fuente abierta' : `${players} fuentes abiertas`;
    const n = $('#vc-note');
    if (!chat?.tts.enabled) { n.className = 'status-line'; n.textContent = 'Apagada: activa «Leer el chat en voz alta» para que lea los mensajes nuevos.'; }
    else if (!players) { n.className = 'status-line bad'; n.textContent = 'Activada, pero no hay ninguna fuente /tts.html abierta: añádela a OBS (abajo).'; }
    else if (players > 1) { n.className = 'status-line bad'; n.textContent = `Hay ${players} fuentes /tts.html abiertas: cada mensaje sonará ${players} veces. Deja solo una.`; }
    else { n.className = 'status-line ok'; n.textContent = 'Leyendo el chat. Necesita el chat conectado (Conexiones → Twitch → «Chat de Twitch», o Kick).'; }
  }
  $('#vc-test').onclick = run(async () => {
    await api('POST', '/api/chat-tts/test', { text: $('#vc-test-text').value });
    if (!players) toast('Mensaje enviado, pero no hay ninguna fuente /tts.html abierta para oírlo (pulsa «Abrir»).', true);
  });
  $('#vc-skip').onclick = run(() => api('POST', '/api/chat-tts/skip'));
  $('#vc-clear').onclick = run(() => api('POST', '/api/chat-tts/clear'));

  // ---------------- OBS ----------------
  const url = () => `${location.origin}/tts.html`;
  $('#vc-copy').onclick = () => copy(url());
  $('#vc-open').onclick = () => window.open(url(), '_blank');
  $('#vc-obs').onclick = run(async () => {
    if (!obsConnected()) { toast('Primero conecta OBS en Conexiones → OBS (o copia la URL a mano).', true); return; }
    const r = await api('POST', '/api/obs/add-source', { kind: 'tts' });
    toast(`${r.created ? 'Añadida' : 'Actualizada'} “${r.name}” en “${r.sceneName}”`);
  });

  // ---------------- mascota ----------------
  const lorito = SAMPLES.find(s => s.key === 'lorito');
  function renderMascots() {
    const list = avatars.filter(a => a.source?.type === 'tts');
    $('#vc-mascots').innerHTML = list.length ? list.map(a => {
      const u = `${location.origin}/overlay.html?avatar=${a.id}`;
      return `<div class="mascot" data-id="${esc(a.id)}">
        <img src="${esc(a.images.idle || a.images.talking || '')}" alt="">
        <div class="grow"><b>${esc(a.name)}</b><input type="text" readonly class="mono" value="${esc(u)}"></div>
        <button class="btn sm" data-copy="${esc(u)}">Copiar</button>
        <button class="btn sm" data-obs="${esc(a.id)}">Enviar a OBS</button>
        <button class="btn sm ghost" data-unset="${esc(a.id)}" title="Que vuelva a reaccionar a tu micrófono">Quitar</button></div>`;
    }).join('') : '<p class="small muted">Todavía no tienes mascota.</p>';
    $('#vc-add-lorito').hidden = avatars.some(a => a.images.idle === lorito?.images.idle);
    const others = avatars.filter(a => a.source?.type !== 'tts');
    $('#vc-convert').innerHTML = others.length ? others.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('') : '<option value="">No hay otros avatares</option>';
    $('#vc-convert-btn').disabled = !others.length;
  }
  const setSource = async (id, type) => {
    const a = avatars.find(x => x.id === id);
    if (!a) return;
    await api('PUT', `/api/avatars/${id}`, { ...a, source: { type, userId: type === 'discord' ? a.source.userId : '' } });
  };
  $('#vc-mascots').addEventListener('click', run(async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.copy) copy(b.dataset.copy);
    else if (b.dataset.obs) {
      if (!obsConnected()) { toast('Primero conecta OBS en Conexiones → OBS (o copia la URL a mano).', true); return; }
      const r = await api('POST', '/api/obs/add-source', { kind: 'avatar', avatarId: b.dataset.obs });
      toast(`${r.created ? 'Añadida' : 'Actualizada'} “${r.name}” en “${r.sceneName}”`);
    } else if (b.dataset.unset) await setSource(b.dataset.unset, 'mic');
  }));
  $('#vc-add-lorito').onclick = run(async () => {
    const { key, ...template } = structuredClone(lorito);
    await api('POST', '/api/avatars', { template });
    toast('Lorito añadido: ya puedes ponerlo en OBS');
  });
  $('#vc-convert-btn').onclick = run(async () => {
    const id = $('#vc-convert').value;
    if (!id) return;
    await setSource(id, 'tts');
    toast('Listo: ahora ese avatar habla con la voz del chat');
  });

  // ---------------- mascota viva ----------------
  let mcId = '';
  const mcBinds = [['#mc-roam', 'roam', 'check'], ['#mc-size', 'size', 'num'], ['#mc-speed', 'speed', 'num'], ['#mc-faces', 'faces', 'text'],
    ['#mc-wingcolor', 'wingColor', 'text'], ['#mc-fly', 'fly', 'check'], ['#mc-wings', 'wings', 'check'], ['#mc-sleep', 'sleep', 'check'], ['#mc-react', 'react', 'check'], ['#mc-hidegames', 'hideInGames', 'check']];
  const mcAvatar = () => avatars.find(a => a.id === mcId && a.source?.type === 'tts');
  const saveMascot = debounce(() => {
    const a = mcAvatar();
    if (a) api('PUT', `/api/avatars/${a.id}`, a).catch(e => toast(e.message, true));
  }, 400);
  for (const [sel, key, kind] of mcBinds) {
    const el = $(sel);
    el.addEventListener(kind === 'check' || el.tagName === 'SELECT' ? 'change' : 'input', () => {
      const a = mcAvatar();
      if (!a) return;
      const v = kind === 'check' ? el.checked : kind === 'num' ? Number(el.value) : el.value;
      a.mascot = { ...DEFAULT_MASCOT, ...(a.mascot || {}), [key]: v };
      if (key === 'roam') $('#mc-roam-note').hidden = !v;
      saveMascot();
    });
  }
  function renderLive() {
    const list = avatars.filter(a => a.source?.type === 'tts');
    if (!list.some(a => a.id === mcId)) mcId = list[0]?.id || '';
    $('#mc-none').hidden = !!list.length;
    $('#mc-body').hidden = !list.length;
    $('#mc-which').hidden = list.length < 2;
    $('#mc-which').innerHTML = list.map(a => `<option value="${esc(a.id)}" ${a.id === mcId ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
    const a = mcAvatar();
    if (a && !saveMascot.pending()) {
      const m = { ...DEFAULT_MASCOT, ...(a.mascot || {}) };
      for (const [sel, key, kind] of mcBinds) {
        const el = $(sel);
        if (document.activeElement === el) continue;
        if (kind === 'check') el.checked = !!m[key]; else el.value = m[key];
      }
      $('#mc-roam-note').hidden = !m.roam;
    }
    if (chat?.mascot) {
      if (document.activeElement !== $('#mc-cmd')) $('#mc-cmd').value = chat.mascot.command;
      if (document.activeElement !== $('#mc-cd')) $('#mc-cd').value = chat.mascot.cooldownSec;
      $('#mc-cmd-on').checked = chat.mascot.enabled;
      $('#mc-cmd-help').textContent = `Ejemplo: «${chat.mascot.command} baila». Gestos: ${MASCOT_GESTURES.map(g => g.names[0]).join(', ')}. Sin nada detrás, uno al azar.`;
    }
  }
  $('#mc-which').onchange = e => { mcId = e.target.value; renderLive(); };
  $('#mc-gestures').innerHTML = MASCOT_GESTURES.map(g => `<button class="btn sm" data-g="${g.id}" title="!mascota ${g.names[0]}">${g.icon} ${g.label}</button>`).join('');
  $('#mc-gestures').addEventListener('click', run(async e => {
    const b = e.target.closest('[data-g]');
    if (b) await api('POST', '/api/mascot/gesture', { gesture: b.dataset.g });
  }));
  const saveCmd = debounce(() => api('PUT', '/api/chat', { mascot: chat.mascot }).catch(e => toast(e.message, true)), 500);
  $('#mc-cmd-on').onchange = e => { if (chat) { chat.mascot.enabled = e.target.checked; saveCmd(); } };
  $('#mc-cmd').oninput = e => { if (chat) { chat.mascot.command = e.target.value; saveCmd(); } };
  $('#mc-cd').oninput = e => { if (chat && Number.isFinite(Number(e.target.value))) { chat.mascot.cooldownSec = Number(e.target.value); saveCmd(); } };

  // ---------------- comentario fijado ----------------
  const partsHtml = parts => parts.map(p => (p.t === 'emote' ? `<img src="${esc(p.url)}" alt="${esc(p.name)}" title="${esc(p.name)}">` : esc(p.v))).join('');
  function renderPinned() {
    $('#pn-now').innerHTML = pinned
      ? `<div class="pin-bubble">${pinned.user ? `<b style="color:${esc(pinned.color || '#7c6cff')}">${esc(pinned.user)}</b>` : ''}<div>${partsHtml(pinned.parts)}</div></div>`
      : '<p class="small muted">No hay ningún comentario fijado.</p>';
    $('#pn-clear').disabled = !pinned;
  }
  $('#pn-set').onclick = run(async () => {
    const text = $('#pn-text').value.trim();
    if (!text) throw new Error('Escribe el comentario que quieres fijar.');
    await api('POST', '/api/pin', { text, user: '' });
    $('#pn-text').value = '';
  });
  $('#pn-text').addEventListener('keydown', e => { if (e.key === 'Enter') $('#pn-set').click(); });
  $('#pn-clear').onclick = run(() => api('DELETE', '/api/pin'));

  // Chat en vivo con botón para fijar cada mensaje.
  const log = [];
  function addLog(m) {
    log.push(m);
    if (log.length > 120) log.shift();
    const box = $('#pn-log');
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 30;
    const div = document.createElement('div');
    div.className = 'm';
    div.innerHTML = `<button class="pin-btn" title="Fijar este comentario en el globo de la mascota">📌</button><span class="pl ${m.platform}">${m.platform === 'kick' ? 'Kick' : 'Twitch'}</span><b style="color:${/^#[0-9a-f]{3,8}$/i.test(m.color || '') ? m.color : '#9b8cff'}">${esc(m.user)}</b>${partsHtml(m.parts)}`;
    div.querySelector('.pin-btn').onclick = run(() => api('POST', '/api/pin', { parts: m.parts, user: m.user, color: /^#[0-9a-f]{6}$/i.test(m.color || '') ? m.color : '', platform: m.platform }));
    box.appendChild(div);
    while (box.children.length > 120) box.firstChild.remove();
    if (atBottom) box.scrollTop = box.scrollHeight;
  }

  // ---------------- mensajes del servidor ----------------
  function onConfig(c) {
    avatars = c.avatars || [];
    if (c.chat && !save.pending()) { chat = structuredClone(c.chat); fill(); }
    $('#vc-url').value = url();
    renderMascots();
    renderLive();
    renderNote();
  }
  // ---------------- categoría del directo ----------------
  let stream = null, streamCfg = null;
  const saveStream = debounce(() => api('PUT', '/api/stream', { forceGame: streamCfg.forceGame, nonGameCategories: streamCfg.nonGameCategories }).catch(e => toast(e.message, true)), 500);
  $('#st-force').onchange = e => { if (streamCfg) { streamCfg.forceGame = e.target.value; saveStream(); } };
  $('#st-nongame').oninput = e => { if (streamCfg) { streamCfg.nonGameCategories = e.target.value; saveStream(); } };
  function renderStream() {
    if (streamCfg) {
      if (document.activeElement !== $('#st-force')) $('#st-force').value = streamCfg.forceGame;
      if (document.activeElement !== $('#st-nongame')) $('#st-nongame').value = streamCfg.nonGameCategories;
    }
    const s = stream, pill = $('#st-pill');
    if (!s || (!s.twitch && !s.kick)) {
      pill.textContent = 'Sin datos'; pill.className = 'pill';
      $('#st-status').textContent = 'Inicia sesión en Conexiones → Twitch o conecta tu canal de Kick para saber la categoría.';
    } else {
      pill.textContent = s.isGame ? '🎮 Jugando: mascota escondida' : '💬 Charlando: mascota visible';
      pill.className = s.isGame ? 'pill' : 'pill ok';
      const p = (name, x) => x ? `${name}: ${x.live ? 'en directo' : 'sin directo'}${x.category ? ` · «${x.category}»` : ''}` : '';
      $('#st-status').textContent = [p('Twitch', s.twitch), p('Kick', s.kick)].filter(Boolean).join('  ·  ') + (s.forced !== 'auto' ? '  (elegido a mano)' : '');
    }
  }

  function onMessage(msg) {
    if (msg.type === 'snapshot' && msg.streamStatus) { stream = msg.streamStatus; }
    if ((msg.type === 'snapshot' || msg.type === 'config') && msg.config?.stream) streamCfg = saveStream.pending() ? streamCfg : structuredClone(msg.config.stream);
    if (msg.type === 'streamStatus') stream = msg.status;
    if (['snapshot', 'config', 'streamStatus'].includes(msg.type)) renderStream();
    switch (msg.type) {
      case 'snapshot':
        if (msg.mode === 'cloud' || !msg.config.chat) return;
        players = msg.ttsPlayers || 0;
        pinned = msg.pinned || null;
        onConfig(msg.config);
        renderPinned();
        $('#pn-log').innerHTML = '';
        log.length = 0;
        (msg.chatLog || []).forEach(addLog);
        loadVoices();
        break;
      case 'config': if (msg.config.chat) onConfig(msg.config); break;
      case 'chatTtsPlayers': players = msg.n; renderNote(); break;
      case 'pinned': pinned = msg.pinned; renderPinned(); break;
      case 'chatMessage': addLog(msg.message); break;
    }
  }
  return { onMessage };
}
