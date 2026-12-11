import { AvatarView } from '/shared/renderer.js';
import { connect } from '/shared/client.js';
import { sourceKey, DEFAULT_EFFECTS, uid } from '/shared/defaults.js';
import { SAMPLES } from '/shared/samples.js';
import { SceneView } from '/shared/scene.js';
import { createAlertsUi } from '/panel-alerts.js';
import { createChatUi } from '/panel-chat.js';
import { createThrowsUi } from '/panel-throws.js';
import { createWheelUi } from '/panel-wheel.js';
import { createVoiceUi } from '/panel-voice.js';
import { createChatBoxUi } from '/panel-chatbox.js';
import { createGamesUi } from '/panel-games.js';
import { createGoalsUi } from '/panel-goals.js';
import { createVideosUi } from '/panel-videos.js';
import { createReplayUi } from '/panel-replay.js';
import { createCommandsUi } from '/panel-commands.js';
import { createStreamInfoUi } from '/panel-streaminfo.js';
import { createRaidsUi } from '/panel-raids.js';
import { createRewardsUi } from '/panel-rewards.js';
import { createDecorUi } from '/panel-decor.js';
import { createKickAuthUi } from '/panel-kick.js';
import { createDeckUi } from '/panel-deck.js';
import { createL4d2Ui } from '/panel-l4d2.js';
import { enhanceUi } from '/shared/ui-enhance.js';

// ======================= utilidades =======================
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = o => structuredClone(o);
const getPath = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
const setPath = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] ??= {}), o)[last] = v; };

async function api(method, url, body) {
  const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) location.href = '/login.html';
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

// 'local' (app en tu PC) o 'cloud' (versión en internet, con clave privada en las URL)
let mode = 'local';
let overlayKey = '';
const overlayUrl = qs => `${location.origin}/overlay.html?${qs}${mode === 'cloud' ? `&key=${overlayKey}` : ''}`;
const triggerBase = () => `${location.origin}/api/trigger${mode === 'cloud' ? `/${overlayKey}` : ''}`;

let toastTimer;
function toast(msg, bad = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast show' + (bad ? ' bad' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), bad ? 5000 : 2200);
}
const run = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, true); } };

function debounce(fn, ms) {
  let t;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => { t = null; fn(...a); }, ms); };
  d.pending = () => t != null;
  d.flush = (...a) => { if (t) { clearTimeout(t); t = null; return fn(...a); } };
  return d;
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Copiado'); } catch { toast('No se pudo copiar', true); }
}

async function uploadFile(file) {
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch('/api/upload', { method: 'POST', body: fd });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Error al subir');
  return data.url;
}

// ======================= estado =======================
let config = null;
let states = {};
let exprs = {};
let members = [];
let discordStatus = {};
let obsStatus = {};
let selectedId = localStorage.getItem('selectedAvatar');
let draft = null; // copia editable del avatar seleccionado

const stateFor = key => states[key] || { speaking: false, shouting: false, level: 0, muted: false };

// ======================= pestañas =======================
const alertsUi = createAlertsUi({ api, toast, run, esc, copy, uploadFile, debounce, obsConnected: () => obsStatus.state === 'connected' });
const chatUi = createChatUi({ api, toast, run, esc, copy, uploadFile, debounce, obsConnected: () => obsStatus.state === 'connected' });
const throwsUi = createThrowsUi({ api, toast, run, esc, copy, uploadFile, debounce });
const wheelUi = createWheelUi({ api, toast, run, esc, copy, debounce, obsConnected: () => obsStatus.state === 'connected' });
const voiceUi = createVoiceUi({ api, toast, run, esc, copy, debounce, obsConnected: () => obsStatus.state === 'connected' });
const gamesUi = createGamesUi({ api, toast, run, esc, copy, debounce, uploadFile, editAvatar, obsConnected: () => obsStatus.state === 'connected' });
const replayUi = createReplayUi({ api, toast, run, esc, copy, debounce, obsConnected: () => obsStatus.state === 'connected' });
const commandsUi = createCommandsUi({ api, toast, run, esc, debounce });
const streamInfoUi = createStreamInfoUi({ api, toast, run, esc, debounce });
const raidsUi = createRaidsUi({ api, toast, run, esc, debounce });
const rewardsUi = createRewardsUi({ api, toast, run, esc, copy, uploadFile, debounce, obsConnected: () => obsStatus.state === 'connected' });
const decorUi = createDecorUi({ api, toast, run, esc, copy, debounce, obsConnected: () => obsStatus.state === 'connected' });
const kickAuthUi = createKickAuthUi({ api, toast, run });
const deckUi = createDeckUi({ api, toast, run, esc, debounce, obsConnected: () => obsStatus.state === 'connected' });
const l4d2Ui = createL4d2Ui({ api, toast, run, esc, copy, debounce, uploadFile, editAvatar, obsConnected: () => obsStatus.state === 'connected' });
const videosUi = createVideosUi({ api, toast, run, esc, copy, debounce, obsConnected: () => obsStatus.state === 'connected' });
const goalsUi = createGoalsUi({ api, toast, run, esc, copy, debounce, obsConnected: () => obsStatus.state === 'connected' });
const chatBoxUi = createChatBoxUi({ api, toast, run, copy, debounce, obsConnected: () => obsStatus.state === 'connected' });

// Barra lateral: cada botón abre una página; arriba se muestran su sección, su título y para qué sirve.
const PAGE_INFO = {
  avatars: 'Crea tus avatares, sube sus imágenes y ponlos en OBS.',
  scene: 'Junta varios avatares en una sola fuente de OBS.',
  mic: 'Elige tu micrófono y a partir de qué volumen hablas o gritas.',
  throws: 'Los espectadores le lanzan cosas a tu avatar con puntos del canal.',
  alerts: 'Diseña las alertas de seguidores, subs, bits, raids y canjes.',
  'alert-history': 'Las últimas alertas que llegaron, para repetirlas.',
  chat: 'Textos, stickers y emotes encima del stream, para ti y tus moderadores.',
  music: 'Las canciones que pide el chat con !sr.',
  wheel: 'Ruletas para el stream y el contador de tiempo.',
  'voice': 'El chat leído en voz alta con las voces de Windows.',
  mascot: 'Tu mascota: pasea, vuela, hace gestos, muestra el comentario fijado y se esconde mientras juegas.',
  goals: 'Barras que se llenan con bits, KICKs, subs o a mano, y celebran al llegar a la meta.',
  streak: 'Un contador animado cuando el chat repite el mismo emote.',
  icons: 'Iconos listos para las recompensas de puntos del canal.',
  chatbox: 'Los mensajes del chat en el stream, con varios diseños animados.',
  games: 'Peleas cómicas entre espectadores, con armas, ranking y comandos.',
  dota2: 'Tu avatar, alertas, chat, HUD, repeticiones, ruleta de héroes y estadísticas de tus partidas de Dota 2.',
  l4d2: 'Sonidos, música y caras del avatar cuando mueres, aparece el Tank o despiertas a la Witch en Left 4 Dead 2.',
  streaminfo: 'Cambia el título, la categoría y las etiquetas de tu directo en Twitch y Kick, o guárdalos en perfiles.',
  rewards: 'Recompensas de puntos de canal que suenan, muestran GIFs o videos y hacen llover emotes en el stream.',
  decor: 'Adornos para el stream según la festividad: Navidad, Halloween, Día de Muertos, verano…',
  raids: 'Haz raid a otros canales de Twitch desde aquí y guárdalos para la próxima vez.',
  deck: 'Botones para cambiar de escena, censurar, mostrar imágenes o silenciar audios en OBS.',
  commands: 'Todos los comandos del chat, «!comandos» y tus comandos propios («!redes», «!dado»…).',
  videos: 'Pon videos de YouTube, Twitch, Kick o TikTok en el stream pegando el enlace, y shoutouts con clips (!so).',
  discord: 'El bot que detecta quién habla en tu canal de voz.',
  obs: 'Conecta OBS para crear y recargar las fuentes por ti.',
  twitch: 'Tu canal de Twitch para alertas, chat y puntos.',
  kick: 'Tu canal de Kick para alertas y chat.',
  help: 'Atajos de teclado, URLs útiles y trucos.',
  backup: 'Pasa todo a otro PC: descarga una copia y cárgala en el nuevo.'
};
const FEATURE_NAMES = { pngtuber: 'PNGTuber', stream: 'Directo', alerts: 'Alertas', chat: 'Chat', interact: 'Interacción', aaa: 'Juegos AAA', connections: 'Conexiones', help: 'Ayuda' };
document.querySelectorAll('.tab').forEach(btn => btn.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b === btn));
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === `page-${btn.dataset.tab}`));
  $('#page-crumb').textContent = FEATURE_NAMES[btn.dataset.feature] || '';
  $('#page-title').textContent = btn.querySelector('span')?.textContent || btn.textContent;
  $('#page-desc').textContent = PAGE_INFO[btn.dataset.tab] || '';
  document.title = `${$('#page-title').textContent} · Onda Studio`;
  localStorage.setItem('lastPage', btn.dataset.tab);
  if (btn.dataset.tab === 'obs') renderObsUrls();
  if (btn.dataset.tab === 'alerts') requestAnimationFrame(() => alertsUi.fit());
  syncSubtabs();
}));

// Subpestañas dentro de una página (p. ej. Dota 2): una sola parte visible para no bajar tanto.
// La subpágina visible lleva la clase «active» solo si su página también está abierta.
function syncSubtabs() {
  for (const page of document.querySelectorAll('.page')) {
    const bar = page.querySelector('.subtabs');
    if (!bar) continue;
    const key = `sub:${page.id}`;
    const subs = [...bar.querySelectorAll('[data-sub]')].map(b => b.dataset.sub);
    const cur = subs.includes(localStorage.getItem(key)) ? localStorage.getItem(key) : subs[0];
    bar.querySelectorAll('[data-sub]').forEach(b => b.classList.toggle('on', b.dataset.sub === cur));
    page.querySelectorAll('.subpage').forEach(sp => {
      sp.hidden = sp.dataset.sub !== cur;
      sp.classList.toggle('active', sp.dataset.sub === cur && page.classList.contains('active'));
    });
  }
}
for (const bar of document.querySelectorAll('.subtabs')) {
  bar.addEventListener('click', e => {
    const b = e.target.closest('[data-sub]');
    if (!b) return;
    localStorage.setItem(`sub:${bar.closest('.page').id}`, b.dataset.sub);
    syncSubtabs();
  });
}
syncSubtabs();

// Selectores de posición: los <select class="pos-pick"> se ven como la cuadrícula de «Chat en pantalla».
// El <select> sigue ahí (oculto) y es el que guarda el valor, así que el resto del código no cambia.
const POS_TITLES = { tl: 'Arriba a la izquierda', tc: 'Arriba al centro', tr: 'Arriba a la derecha', ml: 'Centro a la izquierda', mc: 'Centro', mr: 'Centro a la derecha', bl: 'Abajo a la izquierda', bc: 'Abajo al centro', br: 'Abajo a la derecha' };
function posPicker(sel) {
  const grid = document.createElement('div');
  grid.className = 'anchor-grid place-grid';
  const opts = new Set([...sel.options].map(o => o.value));
  grid.innerHTML = Object.keys(POS_TITLES).map(k => `<button type="button" data-pos="${k}" title="${POS_TITLES[k]}"${opts.has(k) ? '' : ' disabled'}></button>`).join('');
  sel.hidden = true;
  sel.after(grid);
  const sync = () => grid.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.pos === sel.value));
  // Si el código cambia sel.value, la cuadrícula se entera.
  const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  Object.defineProperty(sel, 'value', { get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v); sync(); }, configurable: true });
  grid.addEventListener('click', e => {
    const b = e.target.closest('button[data-pos]');
    if (!b || b.disabled) return;
    sel.value = b.dataset.pos;
    sel.dispatchEvent(new Event('input', { bubbles: true }));
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  sync();
}
document.querySelectorAll('select.pos-pick').forEach(posPicker);
$('#page-desc').textContent = PAGE_INFO.avatars;
document.querySelectorAll('.nav .tab').forEach(b => { b.title = b.textContent.trim(); });
// Vuelve a la última página abierta (si existe en este modo: en la nube no hay páginas «local-only»).
let restoredPage = false;
function restoreLastPage() {
  const t = document.querySelector(`.tab[data-tab="${CSS.escape(localStorage.getItem('lastPage') || '')}"]`);
  if (t && !(document.body.classList.contains('cloud') && t.classList.contains('local-only'))) t.click();
}

// ======================= Ocultar overlays =======================
function showHideAll(hidden) {
  const b = $('#btn-hide-all');
  b.classList.toggle('on', !!hidden);
  b.textContent = hidden ? '👁 Mostrar overlays' : '🙈 Ocultar overlays';
}
$('#btn-hide-all').onclick = run(async () => {
  const r = await api('POST', '/api/overlays/hidden', { hidden: 'toggle' });
  showHideAll(r.hidden);
  toast(r.hidden ? 'Overlays ocultos en OBS.' : 'Overlays visibles otra vez.');
});

// ======================= WebSocket =======================
const ws = connect(msg => {
  if (msg.type === 'overlaysHidden') showHideAll(msg.hidden);
  if (msg.type === 'snapshot') showHideAll(msg.overlaysHidden);
  alertsUi.onMessage(msg);
  chatUi.onMessage(msg);
  throwsUi.onMessage(msg);
  wheelUi.onMessage(msg);
  voiceUi.onMessage(msg);
  chatBoxUi.onMessage(msg);
  gamesUi.onMessage(msg);
  goalsUi.onMessage(msg);
  videosUi.onMessage(msg);
  replayUi.onMessage(msg);
  commandsUi.onMessage(msg);
  streamInfoUi.onMessage(msg);
  raidsUi.onMessage(msg);
  rewardsUi.onMessage(msg);
  decorUi.onMessage(msg);
  kickAuthUi.onMessage(msg);
  deckUi.onMessage(msg);
  l4d2Ui.onMessage(msg);
  switch (msg.type) {
    case 'snapshot':
      mode = msg.mode || 'local';
      overlayKey = msg.overlayKey || '';
      document.body.classList.toggle('cloud', mode === 'cloud');
      if (!restoredPage) { restoredPage = true; setTimeout(restoreLastPage); } // tras procesar todo el snapshot
      if (msg.user) {
        $('#user-name').textContent = msg.user.name;
        $('#user-avatar').src = msg.user.avatar || '';
      }
      renderTriggerHelp();
      checkVersion(msg.version);
      states = msg.states || {};
      exprs = msg.expressions || {};
      members = msg.discordMembers || [];
      onConfig(msg.config, true);
      setMusicPlaying(msg.music);
      onDiscordStatus(msg.discordStatus);
      onObsStatus(msg.obsStatus);
      renderMembers();
      if (states.mic) mic.muted = !!states.mic.muted;
      updateMuteUi();
      break;
    case 'config': onConfig(msg.config, false); break;
    case 'state':
      states[msg.source] = { speaking: msg.speaking, shouting: !!msg.shouting, level: msg.level, muted: msg.muted };
      if (msg.source === 'mic' && mic.muted !== !!msg.muted) { mic.muted = !!msg.muted; updateMuteUi(); }
      onLiveState(msg.source);
      break;
    case 'expression':
      exprs[msg.avatarId] = msg.expressionId;
      if (draft?.id === msg.avatarId) { preview.setExpression(msg.expressionId); renderExpressions(); }
      sceneView.setExpression(msg.avatarId, msg.expressionId);
      break;
    case 'discordMembers': members = msg.members; renderMembers(); renderDiscordUserSelect(); sceneView.setMembers(members); break;
    case 'discordStatus': onDiscordStatus(msg.status); break;
    case 'music': setMusicPlaying(msg.state); break;
    case 'obsStatus': onObsStatus(msg.status); break;
    case 'updateProgress': onUpdateProgress(msg); break;
  }
}, (open, code) => {
  if (code === 4001) { location.href = '/login.html'; return; }
  setPill('#pill-server', open ? 'ok' : 'bad', open ? 'Servidor' : updating ? 'Reiniciando…' : 'Sin servidor');
  // Tras actualizar, el servidor se reinicia: al volver, recargamos el panel para usar los archivos nuevos.
  if (!open && updating) updating = 'restarting';
  else if (open && updating === 'restarting') { toast('Actualización instalada. Recargando…'); setTimeout(() => location.reload(), 800); }
});

function renderTriggerHelp() {
  const b = triggerBase();
  $('#trigger-help').innerHTML = `
    <li><code>${esc(b)}/expression/&lt;avatarId&gt;/&lt;expresionId|none&gt;</code></li>
    <li><code>${esc(b)}/mute/toggle</code> (o <code>on</code> / <code>off</code>)</li>
    ${mode === 'cloud' ? '' : `<li><code>${esc(b)}/alerts/skip</code> (o <code>pause</code> / <code>resume</code> / <code>toggle</code> / <code>clear</code>)</li>`}
    ${mode === 'cloud' ? '<li>Estas URL llevan tu clave privada: no las compartas.</li>' : ''}`;
}

$('#btn-rotate-key').onclick = run(async () => {
  if (!confirm('Se generará una clave nueva y las URL que tienes en OBS dejarán de funcionar. ¿Continuar?')) return;
  const r = await api('POST', '/api/key/rotate');
  overlayKey = r.overlayKey;
  if (draft) $('#overlay-url').value = overlayUrl(`avatar=${draft.id}`);
  renderObsUrls();
  renderTriggerHelp();
  renderSceneMeta();
  toast('Clave cambiada. Pega las URL nuevas en OBS.');
});

// Versión instalada y aviso de actualización (consulta GitHub una vez cada pocas horas).
let versionChecked = false, versionInfo = null, updating = false;
async function checkVersion(v, force = false) {
  if (v) $('#app-version').textContent = `v${v}`;
    if ((versionChecked && !force) || mode === 'cloud') return;
  versionChecked = true;
  try {
    const r = await api('GET', `/api/version${force ? '?force=1' : ''}`);
    versionInfo = r;
    $('#app-version').textContent = `v${r.version}`;
    $('#app-version').title = 'Buscar actualizaciones';
    const b = $('#update-badge');
    b.textContent = `⬆ Nueva versión ${r.latest}`;
    b.href = r.url;
    b.classList.toggle('hidden', !r.updateAvailable);
    fillUpdateDialog();
  } catch { /* sin conexión */ }
}

function fillUpdateDialog() {
  const r = versionInfo;
  if (!r) return;
  $('#up-title').textContent = r.updateAvailable ? `Nueva versión ${r.latest}` : 'Onda Studio está al día';
  $('#up-versions').textContent = r.latest ? `Tienes la ${r.version} · en GitHub está la ${r.latest}` : `Tienes la ${r.version} · no se pudo consultar GitHub`;
  $('#up-go').textContent = r.updateAvailable ? 'Actualizar ahora' : 'Reinstalar la última versión';
  $('#up-github').href = r.url;
  if (r.dataDir) $('#up-data').textContent = r.dataDir;
}

async function openUpdateDialog() {
  if (mode === 'cloud') return;
  fillUpdateDialog();
  $('#up-status').textContent = '';
  $('#up-changes').innerHTML = '<span class="muted">Cargando cambios recientes…</span>';
  $('#update-dialog').showModal();
  try {
    const { commits } = await api('GET', '/api/update/changes');
    $('#up-changes').innerHTML = commits.length
      ? `<b>Últimos cambios</b><ul>${commits.map(c => `<li>${esc(c.title)} <span class="muted">${c.date ? new Date(c.date).toLocaleDateString() : ''}</span></li>`).join('')}</ul>`
      : '';
  } catch { $('#up-changes').innerHTML = ''; }
}
$('#update-badge').addEventListener('click', e => { if (mode !== 'cloud') { e.preventDefault(); openUpdateDialog(); } });
$('#app-version').addEventListener('click', openUpdateDialog);
$('#up-close').onclick = () => $('#update-dialog').close();
$('#up-open-data').onclick = run(() => api('POST', '/api/data/open'));

// ---- Copia de seguridad ----
$('#bk-open-data').onclick = run(() => api('POST', '/api/data/open'));
$('#bk-secrets').onchange = e => {
  $('#bk-export').href = e.target.checked ? '/api/backup/export' : '/api/backup/export?secrets=0';
  $('#bk-secrets-note').innerHTML = e.target.checked
    ? 'Así en el otro PC no tienes que volver a conectar nada. <b>No compartas ese archivo con nadie</b>: quien lo tenga puede usar tus cuentas.'
    : 'Sin sesiones: en el otro PC tendrás que volver a conectar Discord, OBS, Twitch y Kick (si ya estaban conectados allí, se mantienen).';
};
$('#bk-file').onchange = e => {
  const f = e.target.files[0];
  $('#bk-name').textContent = f ? `${f.name} (${(f.size / 1048576).toFixed(1)} MB)` : 'Ningún archivo elegido';
  $('#bk-import').disabled = !f;
};
$('#bk-import').onclick = async () => {
  const f = $('#bk-file').files[0];
  if (!f) return;
  if (!confirm('Se reemplazarán los ajustes y archivos de este PC por los de la copia (lo actual se guarda en «respaldos»). ¿Seguir?')) return;
  const st = $('#bk-status');
  $('#bk-import').disabled = true;
  st.className = 'status-line'; st.textContent = 'Importando…';
  try {
    const fd = new FormData();
    fd.append('file', f);
    const r = await fetch('/api/backup/import', { method: 'POST', body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'No se pudo importar.');
    st.textContent = `Listo: ${j.uploads} archivos${j.version ? ` (copia de la versión ${j.version})` : ''}. Reiniciando…`;
    setTimeout(() => location.reload(), 4000);
  } catch (e) {
    st.className = 'status-line bad'; st.textContent = e.message;
    $('#bk-import').disabled = false;
  }
};
$('#up-check').onclick = run(async () => { $('#up-status').textContent = 'Buscando…'; await checkVersion(null, true); $('#up-status').textContent = ''; });
$('#up-go').onclick = run(async () => {
  if (!confirm('Se descargará la última versión desde GitHub y la app se reiniciará. ¿Continuar?')) return;
  updating = true;
  $('#up-go').disabled = true;
  $('#up-status').className = 'status-line';
  $('#up-status').textContent = 'Empezando…';
  try { await api('POST', '/api/update'); } catch (e) { updating = false; $('#up-go').disabled = false; throw e; }
});
function onUpdateProgress(msg) {
  const el = $('#up-status');
  el.textContent = msg.text;
  el.className = `status-line${msg.error ? ' bad' : ''}`;
  if (msg.error) { updating = false; $('#up-go').disabled = false; }
}

function setPill(sel, cls, text) {
  const p = $(sel);
  p.classList.remove('ok', 'warn', 'bad', 'live');
  if (cls) p.classList.add(cls);
  if (text) p.textContent = text;
}

function onConfig(c, first) {
  const pending = saveAvatar.pending() && draft;
  config = c;
  if (pending) {
    const i = config.avatars.findIndex(a => a.id === draft.id);
    if (i >= 0) config.avatars[i] = clone(draft);
  }
  if (!config.avatars.some(a => a.id === selectedId)) selectedId = config.avatars[0]?.id || null;
  renderAvatarList();
  const server = config.avatars.find(a => a.id === selectedId);
  if (first || !draft || draft.id !== selectedId) selectAvatar(selectedId);
  else if (!pending && server && JSON.stringify(server) !== JSON.stringify(draft)) selectAvatar(selectedId, true);
  if (first) { fillMicSettings(); fillDiscordSettings(); fillObsSettings(); maybeAutoStartMic(); }
  renderObsUrls();
  renderScenes();
}

function onLiveState(source) {
  // Puntos verdes en la lista
  document.querySelectorAll('.avatar-item').forEach(el => {
    const a = config?.avatars.find(x => x.id === el.dataset.id);
    if (a && sourceKey(a) === source) el.querySelector('.dot').classList.toggle('on', stateFor(source).speaking);
  });
  if (draft && sourceKey(draft) === source && !testTalk.active) preview.setState(stateFor(source));
  sceneView.setStates(states);
  if (source.startsWith('discord:')) {
    const row = document.querySelector(`.member-row[data-id="${source.slice(8)}"]`);
    const st = stateFor(source);
    row?.classList.toggle('speaking', st.speaking);
    row?.classList.toggle('shouting', !!st.shouting);
    row?.querySelector('.lvl')?.style.setProperty('--v', `${st.speaking ? Math.round((st.level || 0) * 100) : 0}%`);
  }
}

// ======================= lista de avatares =======================
function renderAvatarList() {
  const box = $('#avatar-items');
  box.innerHTML = config.avatars.map(a => {
    const img = a.images.idle || a.images.talking;
    const src = a.source.type === 'discord' ? `Discord · ${esc(members.find(m => m.id === a.source.userId)?.name || a.source.userId || 'sin usuario')}` : a.source.type === 'tts' ? 'Mascota · voz del chat' : 'Micrófono';
    return `<div class="avatar-item ${a.id === selectedId ? 'active' : ''}" data-id="${a.id}">
      ${img ? `<img src="${esc(img)}" alt="">` : '<div class="noimg"></div>'}
      <div class="meta"><div class="name">${esc(a.name)}</div><div class="src">${src}</div></div>
      <span class="dot ${stateFor(sourceKey(a)).speaking ? 'on' : ''}"></span></div>`;
  }).join('');
  box.querySelectorAll('.avatar-item').forEach(el => el.addEventListener('click', () => {
    saveAvatar.flush();
    selectAvatar(el.dataset.id);
    renderAvatarList();
  }));
  renderSamples();
  $('#editor-empty').classList.toggle('hidden', config.avatars.length > 0);
  $('#editor-body').classList.toggle('hidden', config.avatars.length === 0);
}

const createAvatar = run(async (template) => {
  saveAvatar.flush();
  const a = await api('POST', '/api/avatars', template ? { template } : {});
  focusNew(a);
  document.querySelector('.tab[data-tab="avatars"]').click();
  toast(`Avatar “${a.name}” creado`);
});
$('#btn-new-avatar').onclick = () => createAvatar();

// Personajes de ejemplo: cada uno se añade una sola vez; si ya está en la lista, el botón lo abre.
// Se reconoce por su imagen de reposo, así también cuentan los que se añadieron en el primer inicio.
// ---- paquete de imágenes: el servidor arma el avatar según el nombre de cada archivo ----
const SLOT_NAMES = { idle: 'callado', talking: 'hablando', idleBlink: 'parpadeo', talkingBlink: 'hablando con parpadeo', shouting: 'grito', muted: 'silenciado' };
async function uploadPack(files, fromFolder) {
  files = [...files].filter(f => /\.(png|gif|webp|jpe?g|zip)$/i.test(f.name));
  if (!files.length) { toast('No hay imágenes (PNG, GIF, WEBP, JPG) ni .zip en lo que elegiste.', true); return; }
  const fd = new FormData();
  const paths = files.map(f => f.webkitRelativePath || f.name);
  for (const f of files) fd.append('files', f);
  fd.append('paths', JSON.stringify(paths));
  const first = paths[0].split('/');
  // Nombre: la carpeta, el .zip, o el prefijo común de los archivos (Michi_callado.png, Michi_hablando.png → «Michi»).
  const heads = files.map(f => f.name.replace(/\.[^.]+$/, '').split(/[_\-\s.]+/)[0]);
  const common = files.length > 1 && heads.every(h => h.toLowerCase() === heads[0].toLowerCase()) ? heads[0] : '';
  fd.append('name', fromFolder && first.length > 1 ? first[0] : files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '') : common || 'Avatar');
  toast('Subiendo paquete…');
  const res = await fetch('/api/avatars/pack', { method: 'POST', body: fd });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'No se pudo subir el paquete');
  const list = data.avatars || [];
  if (!list.length) throw new Error('No se pudo armar ningún avatar con esas imágenes.');
  const a = list[0];
  const desc = x => `“${x.name}”: ${x.slots.map(k => SLOT_NAMES[k] || k).join(', ')}${x.expressions ? ` + ${x.expressions} expresión${x.expressions === 1 ? '' : 'es'}` : ''}`;
  toast(list.length === 1 ? `Avatar ${desc(a)}` : `${list.length} avatares creados: ${list.map(x => `“${x.name}”`).join(', ')}`);
  await new Promise(r => setTimeout(r, 300));
  if (config.avatars.some(x => x.id === a.id)) { selectAvatar(a.id); renderAvatarList(); }
}
$('#btn-pack').onclick = () => $('#pack-files').click();
$('#btn-pack-folder').onclick = () => $('#pack-folder').click();
$('#pack-files').addEventListener('change', run(async e => { await uploadPack(e.target.files, false); e.target.value = ''; }));
$('#pack-folder').addEventListener('change', run(async e => { await uploadPack(e.target.files, true); e.target.value = ''; }));
{
  const box = $('#pack-drop');
  box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('over'); });
  box.addEventListener('dragleave', () => box.classList.remove('over'));
  box.addEventListener('drop', run(async e => { e.preventDefault(); box.classList.remove('over'); await uploadPack(e.dataTransfer.files, false); }));
}

const sampleInList = s => config?.avatars.find(a => a.images.idle === s.images.idle);
let addingSample = false;

function renderSamples() {
  $('#samples').innerHTML = SAMPLES.map(s => {
    const existing = sampleInList(s);
    const label = esc(s.name.replace(/ \(.*\)$/, ''));
    const desc = s.source.type === 'discord' ? 'para Discord' : s.source.type === 'tts' ? 'mascota del chat' : 'para tu micrófono';
    return `<button class="sample ${existing ? 'added' : ''}" data-sample="${s.key}" ${addingSample ? 'disabled' : ''}
      title="${existing ? `Ya está en tu lista: haz clic para abrirlo` : `Añadir ${label} a tu lista`}">
      <img src="${s.images.idle}" alt=""><b>${label}</b><span>${desc}</span>
      <span class="state">${existing ? '✓ Añadido' : '+ Añadir'}</span></button>`;
  }).join('');
}

$('#samples').addEventListener('click', async e => {
  const s = SAMPLES.find(x => x.key === e.target.closest('[data-sample]')?.dataset.sample);
  if (!s || addingSample) return;
  const existing = sampleInList(s);
  if (existing) {
    saveAvatar.flush();
    selectAvatar(existing.id);
    renderAvatarList();
    return;
  }
  addingSample = true;
  renderSamples();
  const { key, ...template } = clone(s);
  try { await createAvatar(template); } finally { addingSample = false; renderSamples(); }
});
$('#btn-new-avatar-2').onclick = () => createAvatar();

$('#btn-duplicate').onclick = run(async () => {
  saveAvatar.flush();
  const a = await api('POST', `/api/avatars/${draft.id}/duplicate`);
  focusNew(a);
});
$('#btn-delete').onclick = run(async () => {
  if (!confirm(`¿Eliminar el avatar “${draft.name}”? Esta acción no se puede deshacer.`)) return;
  saveAvatar.flush();
  await api('DELETE', `/api/avatars/${draft.id}`);
});

// Selecciona un avatar recién creado (la respuesta HTTP y el aviso por WebSocket pueden llegar en cualquier orden).
function focusNew(avatar) {
  selectedId = avatar.id;
  localStorage.setItem('selectedAvatar', avatar.id);
  if (!config.avatars.some(x => x.id === avatar.id)) config.avatars.push(avatar);
  selectAvatar(avatar.id);
  renderAvatarList();
}

// ======================= editor =======================
const preview = new AvatarView($('#preview'));

let lastSave = Promise.resolve();
const saveAvatar = debounce(() => {
  if (!draft) return;
  lastSave = fetch(`/api/avatars/${draft.id}`, {
    method: 'PUT', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft)
  }).then(async r => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'No se pudo guardar'); })
    .catch(e => toast(e.message, true));
}, 300);

// Cambiar un avatar desde otra página (p. ej. reacciones de Dota 2) sin pisar lo que se esté editando.
async function editAvatar(id, fn) {
  saveAvatar.flush(); await lastSave;
  const a = config.avatars.find(x => x.id === id);
  if (!a) throw new Error('Ese avatar ya no existe.');
  const copy = clone(a);
  fn(copy);
  await api('PUT', `/api/avatars/${id}`, copy);
}

function changed({ list = false } = {}) {
  preview.setAvatar(draft);
  const i = config.avatars.findIndex(a => a.id === draft.id);
  if (i >= 0) config.avatars[i] = clone(draft);
  if (list) renderAvatarList();
  saveAvatar();
}

function selectAvatar(id, keepScroll) {
  selectedId = id;
  if (id) localStorage.setItem('selectedAvatar', id);
  const a = config.avatars.find(x => x.id === id);
  draft = a ? clone(a) : null;
  if (!draft) return;
  preview.setAvatar(draft);
  preview.setExpression(exprs[draft.id]);
  preview.setState(stateFor(sourceKey(draft)));
  $('#editor-body').classList.toggle('is-discord', draft.source.type === 'discord');
  document.querySelectorAll('#editor-body [data-path]').forEach(el => { el.value = getPath(draft, el.dataset.path) ?? ''; });
  $('#f-invisible').checked = !!draft.invisible;
  $('#overlay-url').value = overlayUrl(`avatar=${draft.id}`);
  renderDiscordUserSelect();
  renderSlots();
  renderEffects();
  renderLayout();
  renderExpressions();
  if (!keepScroll) $('#editor').scrollTop = 0;
}

document.querySelectorAll('#editor-body [data-path]').forEach(el => {
  el.addEventListener('input', () => {
    setPath(draft, el.dataset.path, el.value);
    if (el.dataset.path === 'source.type') {
      $('#editor-body').classList.toggle('is-discord', el.value === 'discord');
      preview.setState(stateFor(sourceKey(draft)));
    }
    if (el.dataset.path === 'source.userId') renderDiscordUserSelect();
    changed({ list: true });
  });
});

$('#f-invisible').addEventListener('change', e => {
  if (!draft) return;
  draft.invisible = e.target.checked;
  preview.setAvatar(draft);
  changed({ list: true });
});

function renderDiscordUserSelect() {
  if (!draft) return;
  const sel = $('#f-discord-user');
  const cur = draft.source.userId;
  const opts = members.map(m => `<option value="${m.id}">${esc(m.name)}</option>`);
  if (cur && !members.some(m => m.id === cur)) opts.unshift(`<option value="${esc(cur)}">ID ${esc(cur)} (no está en el canal)</option>`);
  sel.innerHTML = `<option value="">${members.length ? '— Elige a alguien —' : '— Nadie en el canal —'}</option>` + opts.join('');
  sel.value = cur || '';
}
$('#f-discord-user').addEventListener('change', e => {
  draft.source.userId = e.target.value;
  $('#f-userid').value = e.target.value;
  const m = members.find(x => x.id === e.target.value);
  if (m && /^(Avatar \d+|Nuevo avatar)$/.test(draft.name)) { draft.name = m.name; $('#f-name').value = m.name; }
  preview.setState(stateFor(sourceKey(draft)));
  changed({ list: true });
});

// ---- imágenes ----
const SLOTS = [
  ['idle', 'Reposo', 'callado'],
  ['talking', 'Hablando', 'boca abierta'],
  ['idleBlink', 'Reposo', 'ojos cerrados'],
  ['talkingBlink', 'Hablando', 'ojos cerrados'],
  ['shouting', 'Gritando', 'voz muy fuerte'],
  ['muted', 'Silenciado', 'opcional'],
  ['singing', 'Cantando', 'suena una canción'],
  ['singingTalking', 'Cantando', 'hablando (opcional)']
];

function makeSlot(get, set, { label = '', sub = '', mini = false } = {}) {
  const el = document.createElement('div');
  el.className = 'slot' + (mini ? ' mini' : '');
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/png,image/gif,image/webp,image/jpeg,image/apng,image/avif';
  input.hidden = true;
  const paint = () => {
    const url = get();
    el.innerHTML = (url ? `<img src="${esc(url)}" alt=""><button class="clear" title="Quitar">×</button>` : '<span class="plus">+</span>') +
      (mini ? '' : `<span class="lbl"><b>${esc(label)}</b><br>${esc(sub)}</span>`);
    el.appendChild(input);
    el.querySelector('.clear')?.addEventListener('click', ev => { ev.stopPropagation(); set(''); paint(); });
  };
  const handle = run(async file => {
    if (!file) return;
    el.style.opacity = .5;
    try { set(await uploadFile(file)); } finally { el.style.opacity = ''; }
    paint();
  });
  el.addEventListener('click', () => input.click());
  input.addEventListener('change', () => handle(input.files[0]));
  el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('drag'); });
  el.addEventListener('dragleave', () => el.classList.remove('drag'));
  el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('drag'); handle(e.dataTransfer.files[0]); });
  paint();
  return el;
}

function renderSlots() {
  const box = $('#slots');
  box.innerHTML = '';
  for (const [key, label, sub] of SLOTS) {
    box.appendChild(makeSlot(() => draft.images[key], v => { draft.images[key] = v; changed({ list: true }); }, { label, sub }));
  }
}

// ---- efectos ----
// [campo, etiqueta, min, max, paso, unidad] | [campo, etiqueta, 'color'|'bool']
const FX = [
  { key: 'glow', label: 'Resplandor', desc: 'se ilumina suavemente al hablar', fields: [['color', 'Color', 'color'], ['size', 'Tamaño', 0, 15, 0.5, '%'], ['strength', 'Intensidad', 0, 1, 0.05], ['brightness', 'Iluminar', 0, 0.6, 0.01]] },
  { key: 'dim', label: 'Oscurecer en silencio', desc: 'resalta cuando hablas', fields: [['amount', 'Cantidad', 0, 0.8, 0.01]] },
  { key: 'bounce', label: 'Rebote', desc: 'saltitos suaves al hablar', fields: [['height', 'Altura', 0, 20, 0.5, '%'], ['stiffness', 'Rigidez', 60, 600, 10], ['damping', 'Amortiguación', 4, 40, 1], ['syllables', 'Seguir sílabas', 'bool']] },
  { key: 'squash', label: 'Estirar / aplastar', desc: 'efecto elástico con el rebote', fields: [['amount', 'Cantidad', 0, 1.5, 0.05]] },
  { key: 'sway', label: 'Balanceo', desc: 'inclinación suave mientras hablas', fields: [['degrees', 'Grados', 0, 10, 0.1, '°'], ['speed', 'Velocidad', 0.2, 5, 0.1]] },
  { key: 'breathe', label: 'Respiración', desc: 'movimiento leve en reposo', fields: [['amount', 'Cantidad', 0, 4, 0.1, '%'], ['speed', 'Velocidad', 0.2, 3, 0.05]] },
  { key: 'scaleTalk', label: 'Zoom al hablar', desc: 'crece un poco con la voz', fields: [['amount', 'Cantidad', 0, 20, 0.5, '%']] },
  { key: 'shake', label: 'Temblor', desc: 'vibra con el volumen (para gritos)', fields: [['amount', 'Cantidad', 0, 3, 0.1, '%']] },
  { key: 'shout', label: 'Gritando', desc: 'al hablar muy fuerte: usa la imagen «Gritando» y se intensifica', fields: [['zoom', 'Zoom extra', 0, 20, 0.5, '%'], ['shake', 'Temblor', 0, 4, 0.1, '%'], ['glow', 'Brillo extra', 0, 1.5, 0.05]] },
  { key: 'sing', label: 'Cantando', desc: 'mientras suena una canción del bot de música: usa la imagen «Cantando» y se mueve al ritmo', fields: [['bpm', 'Ritmo (BPM)', 50, 180, 1], ['sway', 'Balanceo', 0, 12, 0.5, '°'], ['bob', 'Saltito', 0, 8, 0.5, '%'], ['notes', 'Notas musicales', 'bool']] },
  { key: 'blink', label: 'Parpadeo', desc: 'usa las imágenes de ojos cerrados', fields: [['minMs', 'Cada (mín) ms', 800, 8000, 100], ['maxMs', 'Cada (máx) ms', 1000, 12000, 100], ['durationMs', 'Duración ms', 60, 400, 10]] }
];

const PRESETS = {
  'Suave': {},
  'Saltarín': { bounce: { enabled: true, height: 9, stiffness: 220, damping: 10, syllables: true }, squash: { enabled: true, amount: 1 }, sway: { enabled: true, degrees: 3.5, speed: 2 } },
  'Brillante': { glow: { size: 9, strength: 1, brightness: 0.25 }, dim: { enabled: true, amount: 0.4 }, bounce: { enabled: true, height: 3 } },
  'Energético': { bounce: { enabled: true, height: 8, stiffness: 320, damping: 12 }, shake: { enabled: true, amount: 0.5 }, scaleTalk: { enabled: true, amount: 6 }, sway: { enabled: true, degrees: 4, speed: 3 } },
  'Mínimo': { glow: { enabled: false }, bounce: { enabled: false }, squash: { enabled: false }, sway: { enabled: false }, breathe: { enabled: true, amount: 0.6 }, dim: { enabled: true, amount: 0.15 } }
};

$('#presets').innerHTML = Object.keys(PRESETS).map(n => `<button class="btn sm preset" data-p="${n}">${n}</button>`).join('');
$('#presets').addEventListener('click', e => {
  const name = e.target.dataset?.p;
  if (!name) return;
  const keep = { color: draft.effects.glow.color, blink: draft.effects.blink, muted: draft.effects.muted, sing: draft.effects.sing };
  const fx = clone(DEFAULT_EFFECTS);
  for (const [k, v] of Object.entries(PRESETS[name])) Object.assign(fx[k], v);
  fx.glow.color = keep.color; fx.blink = keep.blink; fx.muted = keep.muted; fx.sing = keep.sing;
  draft.effects = fx;
  renderEffects();
  changed();
  toast(`Ajuste “${name}” aplicado`);
});

function sliderRow(obj, field, label, min, max, step, unit = '', onChange) {
  const row = document.createElement('label');
  row.className = 'fx-row';
  const fmt = v => (step < 1 ? Number(v).toFixed(step < 0.1 ? 2 : 1) : v) + unit;
  row.innerHTML = `<span>${esc(label)}</span><input type="range" min="${min}" max="${max}" step="${step}"><output></output>`;
  const input = row.querySelector('input'), out = row.querySelector('output');
  input.value = obj[field];
  out.textContent = fmt(obj[field]);
  input.addEventListener('input', () => { obj[field] = Number(input.value); out.textContent = fmt(input.value); onChange(); });
  return row;
}

function fieldRow(obj, f, onChange) {
  const [field, label, a] = f;
  if (a === 'color' || a === 'bool') {
    const row = document.createElement('label');
    row.className = 'fx-row';
    row.innerHTML = `<span>${esc(label)}</span><span><input type="${a === 'color' ? 'color' : 'checkbox'}"></span><output></output>`;
    const input = row.querySelector('input');
    if (a === 'color') input.value = obj[field]; else input.checked = !!obj[field];
    input.addEventListener('input', () => { obj[field] = a === 'color' ? input.value : input.checked; onChange(); });
    return row;
  }
  return sliderRow(obj, field, label, f[2], f[3], f[4], f[5] || '', onChange);
}

function renderEffects() {
  const box = $('#effects');
  box.innerHTML = '';
  const fx = draft.effects;

  const general = document.createElement('div');
  general.className = 'fx-group';
  general.innerHTML = '<div class="fx-head">General</div><div class="fx-body"></div>';
  const gb = general.querySelector('.fx-body');
  gb.appendChild(sliderRow(fx, 'transitionMs', 'Fundido (ms)', 0, 400, 10, '', changed));
  const mutedRow = document.createElement('label');
  mutedRow.className = 'fx-row';
  mutedRow.innerHTML = `<span>Si está silenciado</span><select><option value="gray">Gris</option><option value="hide">Ocultar</option><option value="none">Nada</option></select><output></output>`;
  const ms = mutedRow.querySelector('select');
  ms.value = fx.muted.style;
  ms.addEventListener('change', () => { fx.muted.style = ms.value; changed(); });
  gb.appendChild(mutedRow);
  box.appendChild(general);

  for (const def of FX) {
    const obj = fx[def.key];
    const g = document.createElement('div');
    g.className = 'fx-group' + (obj.enabled ? '' : ' off');
    g.innerHTML = `<label class="fx-head check"><input type="checkbox" ${obj.enabled ? 'checked' : ''}> ${esc(def.label)} <span class="desc">— ${esc(def.desc)}</span></label><div class="fx-body"></div>`;
    g.querySelector('input').addEventListener('change', e => { obj.enabled = e.target.checked; g.classList.toggle('off', !obj.enabled); changed(); });
    const body = g.querySelector('.fx-body');
    for (const f of def.fields) body.appendChild(fieldRow(obj, f, changed));
    box.appendChild(g);
  }
}

function renderLayout() {
  const box = $('#layout');
  box.innerHTML = '<div class="fx-body" style="margin-left:0"></div>';
  const b = box.firstChild;
  b.appendChild(sliderRow(draft.layout, 'scale', 'Tamaño', 0.3, 2, 0.05, '×', changed));
  b.appendChild(sliderRow(draft.layout, 'offsetY', 'Desplazar Y', -40, 40, 1, '%', changed));
  b.appendChild(fieldRow(draft.layout, ['flip', 'Voltear horizontal', 'bool'], changed));
}

// ---- expresiones ----
function renderExpressions() {
  const box = $('#expressions');
  box.innerHTML = '';
  const active = exprs[draft.id];
  for (const ex of draft.expressions) {
    const row = document.createElement('div');
    row.className = 'expr';
    row.appendChild(makeSlot(() => ex.idle, v => { ex.idle = v; changed(); }, { mini: true }));
    row.appendChild(makeSlot(() => ex.talking, v => { ex.talking = v; changed(); }, { mini: true }));
    const fields = document.createElement('div');
    fields.className = 'fields';
    fields.innerHTML = `
      <div class="row gap"><input type="text" class="grow nm" title="ID: ${esc(ex.id)}" value="${esc(ex.name)}">
      <input type="text" class="key mono" maxlength="1" placeholder="tecla" value="${esc(ex.key)}" title="Tecla para activarla"></div>
      <div class="row gap">
        <button class="btn sm act">${active === ex.id ? 'Desactivar' : 'Activar'}</button>
        <button class="btn sm ghost danger del">Quitar</button>
        ${active === ex.id ? '<span class="active-badge">● activa</span>' : ''}
      </div>`;
    fields.querySelector('.nm').addEventListener('input', e => { ex.name = e.target.value; changed(); });
    fields.querySelector('.key').addEventListener('input', e => {
      ex.key = e.target.value.toLowerCase();
      if (ex.key === 'm') { toast('La M está reservada para silenciar', true); ex.key = ''; e.target.value = ''; }
      changed();
    });
    fields.querySelector('.act').addEventListener('click', () => toggleExpression(draft.id, ex.id));
    fields.querySelector('.del').addEventListener('click', () => {
      draft.expressions = draft.expressions.filter(x => x !== ex);
      if (active === ex.id) ws.send({ type: 'expression', avatarId: draft.id, expressionId: null });
      renderExpressions(); changed();
    });
    row.appendChild(fields);
    box.appendChild(row);
  }
}
$('#btn-add-expr').onclick = () => {
  draft.expressions.push({ id: uid(), name: `Expresión ${draft.expressions.length + 1}`, key: String(draft.expressions.length + 1).slice(-1), idle: '', talking: '' });
  renderExpressions();
  changed();
};

async function toggleExpression(avatarId, exprId) {
  saveAvatar.flush(); // que el servidor conozca la expresión antes de activarla
  await lastSave;
  ws.send({ type: 'expression', avatarId, expressionId: exprs[avatarId] === exprId ? null : exprId });
}

// ---- vista previa ----
$('#preview-bg').addEventListener('change', e => {
  const p = $('#preview');
  p.className = 'preview ' + (e.target.value === 'checker' ? 'checker' : `bg-${e.target.value}`);
  localStorage.setItem('previewBg', e.target.value);
});
$('#preview-bg').value = localStorage.getItem('previewBg') || 'checker';
$('#preview-bg').dispatchEvent(new Event('change'));

// Botón de prueba: simula voz con volumen variable (también se ve en OBS).
const testTalk = { active: false, timer: null };
const testBtn = $('#btn-test-talk');
function testStart(e) {
  e.preventDefault();
  if (!draft) return;
  testTalk.active = true;
  e.currentTarget.setPointerCapture?.(e.pointerId);
  const src = sourceKey(draft);
  // El grito solo existe para avatares de micrófono (Discord solo dice si alguien habla).
  const shouting = e.currentTarget.id === 'btn-test-shout' && src === 'mic';
  const pulse = () => {
    const level = shouting ? 0.85 + Math.random() * 0.15 : 0.45 + Math.random() * 0.55;
    preview.setState({ speaking: true, shouting, level, muted: false });
    ws.send({ type: 'level', source: src, speaking: true, shouting, level });
  };
  pulse();
  testTalk.timer = setInterval(pulse, 140);
}
function testEnd() {
  if (!testTalk.active) return;
  testTalk.active = false;
  clearInterval(testTalk.timer);
  preview.setState({ speaking: false, shouting: false, level: 0 });
  if (draft) ws.send({ type: 'level', source: sourceKey(draft), speaking: false, shouting: false, level: 0 });
}
// Gesto «Cantando»: sigue a la música del bot; el botón lo prueba solo en esta vista previa.
let musicPlaying = false, testSing = false;
function setMusicPlaying(m) {
  musicPlaying = !!(m?.current && !m.paused && m.players > 0);
  applySinging();
}
function applySinging() {
  preview.setSinging(musicPlaying || testSing);
  sceneView.setSinging(musicPlaying);
  $('#btn-test-sing').classList.toggle('primary', testSing);
}
$('#btn-test-sing').onclick = () => { testSing = !testSing; applySinging(); };

for (const b of [testBtn, $('#btn-test-shout')]) {
  b.addEventListener('pointerdown', testStart);
  b.addEventListener('pointerup', testEnd);
  b.addEventListener('pointercancel', testEnd);
}

$('#btn-copy-url').onclick = () => copy($('#overlay-url').value);
$('#btn-open-overlay').onclick = () => window.open($('#overlay-url').value, '_blank');
$('#btn-send-obs').onclick = run(async () => {
  if (obsStatus.state !== 'connected') { toast('Primero conecta OBS en la pestaña OBS (o copia la URL a mano).', true); return; }
  saveAvatar.flush();
  const r = await api('POST', '/api/obs/add-source', { kind: 'avatar', avatarId: draft.id });
  toast(`${r.created ? 'Añadida' : 'Actualizada'} “${r.name}” en la escena “${r.sceneName}”`);
});

// ======================= micrófono =======================
const mic = { ctx: null, stream: null, running: false, level: 0, speaking: false, shouting: false, shoutUntil: 0, holdUntil: 0, lastSend: 0, muted: false };
const saveMic = debounce(() => api('PUT', '/api/settings/mic', config.mic).catch(e => toast(e.message, true)), 300);

async function listDevices() {
  const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput');
  const sel = $('#mic-device');
  sel.innerHTML = '<option value="">Predeterminado del sistema</option>' +
    devs.filter(d => d.deviceId && d.deviceId !== 'default').map(d => `<option value="${esc(d.deviceId)}">${esc(d.label || 'Micrófono')}</option>`).join('');
  sel.value = devs.some(d => d.deviceId === config.mic.deviceId) ? config.mic.deviceId : '';
}

async function startMic() {
  await stopMic();
  const c = config.mic;
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: c.deviceId ? { exact: c.deviceId } : undefined,
      noiseSuppression: !!c.noiseSuppression, echoCancellation: false, autoGainControl: false
    }
  });
  const ctx = new AudioContext();
  await ctx.audioWorklet.addModule('/mic-worklet.js');
  const src = ctx.createMediaStreamSource(stream);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 85; // quita zumbidos graves
  const node = new AudioWorkletNode(ctx, 'level-processor');
  const sink = ctx.createGain();
  sink.gain.value = 0;
  src.connect(hp).connect(node).connect(sink).connect(ctx.destination);
  node.port.onmessage = e => onMicLevel(e.data.rms);
  Object.assign(mic, { ctx, stream, running: true });
  if (ctx.state === 'suspended') {
    toast('Haz clic en cualquier parte de la página para activar el audio');
    const resume = () => ctx.resume();
    document.addEventListener('pointerdown', resume, { once: true });
  }
  await listDevices();
  updateMicUi();
}

async function stopMic() {
  if (!mic.running) return;
  mic.stream?.getTracks().forEach(t => t.stop());
  await mic.ctx?.close().catch(() => {});
  Object.assign(mic, { ctx: null, stream: null, running: false, level: 0, speaking: false, shouting: false });
  ws.send({ type: 'level', source: 'mic', speaking: false, level: 0, muted: mic.muted });
  updateMicUi();
}

function onMicLevel(rms) {
  const c = config.mic;
  const db = 20 * Math.log10(Math.max(rms * c.gain, 1e-6));
  const norm = Math.min(1, Math.max(0, (db + 60) / 55));
  mic.level = norm > mic.level ? norm : mic.level * 0.8 + norm * 0.2;
  const now = performance.now();
  if (norm >= c.threshold) mic.holdUntil = now + c.holdMs;
  if (norm >= c.shoutThreshold) mic.shoutUntil = now + c.shoutHoldMs;
  const speaking = !mic.muted && now < mic.holdUntil;
  const shouting = speaking && now < mic.shoutUntil;
  const changedState = speaking !== mic.speaking || shouting !== mic.shouting;
  mic.speaking = speaking;
  mic.shouting = shouting;
  // Enviamos cambios al instante y el nivel ~30 veces por segundo mientras se habla.
  if (changedState || (speaking && now - mic.lastSend > 33)) {
    mic.lastSend = now;
    const level = speaking ? Math.min(1, Math.max(0, (mic.level - c.threshold) / Math.max(0.05, 1 - c.threshold)) * 0.8 + 0.2) : 0;
    ws.send({ type: 'level', source: 'mic', speaking, shouting, level, muted: mic.muted });
  }
}

function drawMeter() {
  $('#meter-fill').style.width = `${(mic.level * 100).toFixed(1)}%`;
  $('#meter').classList.toggle('speaking', mic.speaking);
  $('#meter').classList.toggle('shouting', mic.shouting);
  $('#meter-label').textContent = mic.running ? (mic.muted ? 'silenciado' : mic.shouting ? '¡gritando!' : mic.speaking ? 'hablando' : 'callado') : 'apagado';
  requestAnimationFrame(drawMeter);
}
requestAnimationFrame(drawMeter);

function updateMicUi() {
  $('#btn-mic-toggle').textContent = mic.running ? 'Desactivar micrófono' : 'Activar micrófono';
  $('#btn-mic-toggle').classList.toggle('primary', !mic.running);
  setPill('#pill-mic', mic.running ? (mic.muted ? 'warn' : 'live') : '', mic.running ? (mic.muted ? 'Mic silenciado' : 'Mic') : 'Mic apagado');
}

function updateMuteUi() {
  $('#btn-mute').textContent = mic.muted ? '🔈 Quitar silencio (M)' : '🔇 Silenciar avatar (M)';
  $('#mute-status').textContent = mic.muted ? 'Tu avatar está silenciado.' : '';
  updateMicUi();
}

function toggleMute() {
  mic.muted = !mic.muted;
  if (mic.muted) mic.speaking = false;
  ws.send({ type: 'level', source: 'mic', speaking: mic.speaking, level: 0, muted: mic.muted });
  updateMuteUi();
  toast(mic.muted ? 'Avatar silenciado' : 'Avatar activo');
}

$('#btn-mic-toggle').onclick = run(async () => { if (mic.running) await stopMic(); else await startMic(); });
$('#btn-mute').onclick = toggleMute;
$('#mic-device').addEventListener('change', run(async e => {
  config.mic.deviceId = e.target.value;
  saveMic();
  if (mic.running) await startMic();
}));

function setThresholdUi() {
  $('#meter-threshold').style.left = `${config.mic.threshold * 100}%`;
  $('#meter-shout').style.left = `${config.mic.shoutThreshold * 100}%`;
}

function fillMicSettings() {
  const box = $('#mic-settings');
  box.innerHTML = '<div class="fx-body" style="margin-left:0;margin-top:12px"></div>';
  const b = box.firstChild;
  const onChange = () => { setThresholdUi(); saveMic(); };
  b.appendChild(sliderRow(config.mic, 'threshold', 'Umbral', 0.02, 0.98, 0.01, '', onChange));
  b.appendChild(sliderRow(config.mic, 'holdMs', 'Retención (ms)', 50, 800, 10, '', onChange));
  b.appendChild(sliderRow(config.mic, 'shoutThreshold', 'Umbral de grito', 0.3, 1, 0.01, '', onChange));
  b.appendChild(sliderRow(config.mic, 'shoutHoldMs', 'Retención grito (ms)', 100, 1500, 20, '', onChange));
  b.appendChild(sliderRow(config.mic, 'gain', 'Ganancia', 0.5, 4, 0.1, '×', onChange));
  b.appendChild(fieldRow(config.mic, ['noiseSuppression', 'Supresión de ruido', 'bool'], () => { saveMic(); if (mic.running) startMic().catch(e => toast(e.message, true)); }));
  b.appendChild(fieldRow(config.mic, ['autoStart', 'Activar al abrir', 'bool'], saveMic));
  setThresholdUi();
}

// Arrastrar el umbral sobre el medidor
const meter = $('#meter');
meter.addEventListener('pointerdown', e => {
  meter.setPointerCapture(e.pointerId);
  // Se mueve la línea más cercana al clic: la blanca (hablar) o la roja (gritar).
  const r0 = meter.getBoundingClientRect();
  const x0 = (e.clientX - r0.left) / r0.width;
  const field = Math.abs(x0 - config.mic.shoutThreshold) < Math.abs(x0 - config.mic.threshold) ? 'shoutThreshold' : 'threshold';
  const move = ev => {
    const r = meter.getBoundingClientRect();
    const v = Math.round(Math.min(field === 'threshold' ? 0.98 : 1, Math.max(field === 'threshold' ? 0.02 : 0.3, (ev.clientX - r.left) / r.width)) * 100) / 100;
    config.mic[field] = v;
    setThresholdUi();
    fillMicSettings();
    saveMic();
  };
  move(e);
  meter.onpointermove = move;
  meter.onpointerup = () => { meter.onpointermove = null; };
});

async function maybeAutoStartMic() {
  if (!config.mic.autoStart) { updateMicUi(); return; }
  try {
    const perm = await navigator.permissions?.query({ name: 'microphone' }).catch(() => null);
    if (perm && perm.state === 'denied') { toast('El navegador bloqueó el micrófono. Permítelo en el icono del candado.', true); return; }
    await startMic();
  } catch (e) {
    toast('No se pudo activar el micrófono: ' + e.message, true);
    updateMicUi();
  }
}

// ======================= atajos de teclado =======================
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
  if (e.target.closest('input, select, textarea')) return;
  const k = e.key.toLowerCase();
  if (k === 'm') { toggleMute(); return; }
  for (const a of config?.avatars || []) {
    const ex = a.expressions.find(x => x.key && x.key === k);
    if (ex) toggleExpression(a.id, ex.id);
  }
});

// ======================= Discord =======================
function fillDiscordSettings() {
  $('#dc-token').placeholder = config.discord.hasToken ? 'Token guardado (escribe para cambiarlo)' : 'Pega aquí el token';
  $('#dc-autoconnect').checked = !!config.discord.autoConnect;
  $('#dc-autojoin').checked = !!config.discord.autoJoin;
  $('#dc-shout').checked = config.discord.shout !== false;
  if (document.activeElement !== $('#dc-shout-thr')) $('#dc-shout-thr').value = config.discord.shoutThreshold ?? 0.8;
  if (document.activeElement !== $('#dc-shout-hold')) $('#dc-shout-hold').value = config.discord.shoutHoldMs ?? 400;
  document.querySelectorAll('.member-row .lvl').forEach(el => el.style.setProperty('--thr', `${(config.discord.shoutThreshold ?? 0.8) * 100}%`));
}
$('#dc-shout').onchange = e => api('PUT', '/api/settings/discord', { shout: e.target.checked });
const saveDcShout = debounce(() => api('PUT', '/api/settings/discord', { shoutThreshold: Number($('#dc-shout-thr').value), shoutHoldMs: Number($('#dc-shout-hold').value) }), 300);
$('#dc-shout-thr').oninput = () => {
  document.querySelectorAll('.member-row .lvl').forEach(el => el.style.setProperty('--thr', `${Number($('#dc-shout-thr').value) * 100}%`));
  saveDcShout();
};
$('#dc-shout-hold').oninput = saveDcShout;
$('#dc-autoconnect').onchange = e => api('PUT', '/api/settings/discord', { autoConnect: e.target.checked });
$('#dc-autojoin').onchange = e => api('PUT', '/api/settings/discord', { autoJoin: e.target.checked });

$('#btn-dc-connect').onclick = run(async () => {
  const token = $('#dc-token').value.trim();
  if (token) await api('PUT', '/api/settings/discord', { token });
  else if (!config.discord.hasToken) throw new Error('Pega primero el token del bot.');
  $('#dc-token').value = '';
  $('#btn-dc-connect').disabled = true;
  try {
    await api('POST', '/api/discord/connect');
    toast('Bot conectado');
    await loadChannels();
  } finally { $('#btn-dc-connect').disabled = false; }
});
$('#btn-dc-disconnect').onclick = run(() => api('POST', '/api/discord/disconnect'));
$('#btn-dc-refresh').onclick = run(() => loadChannels());
$('#btn-dc-join').onclick = run(async () => {
  const guildId = $('#dc-guild').value, channelId = $('#dc-channel').value;
  if (!channelId) throw new Error('Elige un canal de voz.');
  $('#btn-dc-join').disabled = true;
  try { await api('POST', '/api/discord/join', { guildId, channelId }); toast('Bot dentro del canal'); }
  finally { $('#btn-dc-join').disabled = false; }
});
$('#btn-dc-leave').onclick = run(() => api('POST', '/api/discord/leave'));

let guilds = [];
async function loadChannels() {
  const r = await api('GET', '/api/discord/channels');
  guilds = r.guilds;
  const gs = $('#dc-guild');
  gs.innerHTML = guilds.length ? guilds.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join('') : '<option value="">El bot no está en ningún servidor</option>';
  const want = discordStatus.guildId || config.discord.guildId;
  if (guilds.some(g => g.id === want)) gs.value = want;
  fillChannels();
}
function fillChannels() {
  const g = guilds.find(x => x.id === $('#dc-guild').value);
  const cs = $('#dc-channel');
  cs.innerHTML = g?.channels.length ? g.channels.map(c => `<option value="${c.id}">🔊 ${esc(c.name)}</option>`).join('') : '<option value="">Sin canales de voz visibles</option>';
  const want = discordStatus.channelId || config.discord.channelId;
  if (g?.channels.some(c => c.id === want)) cs.value = want;
}
$('#dc-guild').addEventListener('change', fillChannels);

function onDiscordStatus(s) {
  const prev = discordStatus.state;
  discordStatus = s || {};
  const st = discordStatus.state;
  const text = {
    disconnected: 'Desconectado.',
    connecting: 'Conectando…',
    ready: `Conectado como ${discordStatus.user}. Elige un canal de voz.`,
    'in-voice': `Conectado como ${discordStatus.user} · en 🔊 ${discordStatus.channelName}`,
    error: 'No conectado'
  }[st] || '';
  const line = $('#dc-status');
  line.textContent = text + (discordStatus.error ? ` — ${discordStatus.error}` : '');
  line.className = 'status-line ' + (discordStatus.error ? 'bad' : st === 'in-voice' ? 'ok' : '');
  $('#dc-invite-row').classList.toggle('hidden', !discordStatus.invite);
  if (discordStatus.invite) $('#dc-invite').href = discordStatus.invite;
  setPill('#pill-discord', st === 'in-voice' ? 'live' : st === 'ready' ? 'ok' : st === 'error' ? 'bad' : st === 'connecting' ? 'warn' : '',
    st === 'in-voice' ? `Discord · ${discordStatus.channelName}` : 'Discord');
  if ((st === 'ready' || st === 'in-voice') && prev !== 'ready' && prev !== 'in-voice') loadChannels().catch(() => {});
}

function renderMembers() {
  const box = $('#dc-members');
  if (!members.length) {
    box.innerHTML = `<p class="muted small">${discordStatus.state === 'in-voice' ? 'No hay nadie más en el canal.' : 'El bot no está en un canal de voz.'}</p>`;
    return;
  }
  box.innerHTML = members.map(m => {
    const av = config?.avatars.find(a => a.source.type === 'discord' && a.source.userId === m.id);
    const st = stateFor(`discord:${m.id}`);
    return `<div class="member-row ${st.speaking ? 'speaking' : ''}" data-id="${m.id}">
      <img src="${esc(m.avatarUrl)}" alt="">
      <div class="who">${esc(m.name)} ${m.muted ? '🔇' : ''}<small>${av ? `Avatar: ${esc(av.name)}` : 'Sin avatar propio (en el grupo usa su foto)'}</small>
        <span class="lvl" style="--v:${st.speaking ? Math.round((st.level || 0) * 100) : 0}%;--thr:${(config?.discord.shoutThreshold ?? 0.8) * 100}%" title="Volumen (la línea es el umbral de grito)"></span></div>
      ${av ? `<button class="btn sm" data-edit="${av.id}">Editar</button>` : `<button class="btn sm" data-create="${m.id}">Crear avatar</button>`}
    </div>`;
  }).join('');
  box.querySelectorAll('[data-create]').forEach(b => b.onclick = () => {
    const m = members.find(x => x.id === b.dataset.create);
    createAvatar({ name: m.name, source: { type: 'discord', userId: m.id }, images: { idle: m.avatarUrl } });
  });
  box.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
    selectAvatar(b.dataset.edit);
    renderAvatarList();
    document.querySelector('.tab[data-tab="avatars"]').click();
  });
}

// ======================= OBS =======================
function fillObsSettings() {
  $('#obs-host').value = config.obs.host;
  $('#obs-port').value = config.obs.port;
  $('#obs-password').placeholder = config.obs.hasPassword ? '(guardada)' : '(sin contraseña)';
  $('#obs-autoconnect').checked = !!config.obs.autoConnect;
  renderGroupOptions();
}
$('#obs-autoconnect').onchange = e => api('PUT', '/api/settings/obs', { autoConnect: e.target.checked });

$('#btn-obs-connect').onclick = run(async () => {
  const body = { host: $('#obs-host').value.trim() || '127.0.0.1', port: Number($('#obs-port').value) || 4455 };
  const pw = $('#obs-password').value;
  if (pw) body.password = pw;
  await api('PUT', '/api/settings/obs', body);
  $('#obs-password').value = '';
  await api('POST', '/api/obs/connect');
  toast('Conectado a OBS');
});
$('#btn-obs-disconnect').onclick = run(() => api('POST', '/api/obs/disconnect'));
$('#btn-obs-group').onclick = run(async () => {
  const r = await api('POST', '/api/obs/add-source', { kind: 'group', query: groupQuery() });
  toast(`${r.created ? 'Añadido' : 'Actualizado'} “${r.name}” en “${r.sceneName}”`);
});
$('#btn-obs-refresh').onclick = run(async () => {
  const r = await api('POST', '/api/obs/refresh');
  toast(`${r.count} fuente(s) recargada(s)`);
});

function onObsStatus(s) {
  obsStatus = s || {};
  const st = obsStatus.state;
  const line = $('#obs-status');
  line.textContent = { connected: `Conectado (obs-websocket ${obsStatus.version}).`, connecting: 'Conectando…', disconnected: 'Desconectado.', error: '' }[st] + (obsStatus.error ? ' ' + obsStatus.error : '');
  line.className = 'status-line ' + (obsStatus.error ? 'bad' : st === 'connected' ? 'ok' : '');
  setPill('#pill-obs', st === 'connected' ? 'ok' : st === 'error' ? 'bad' : st === 'connecting' ? 'warn' : '', 'OBS');
  for (const id of ['#btn-obs-group', '#btn-obs-refresh']) $(id).disabled = st !== 'connected';
  renderObsUrls();
}

function renderObsUrls() {
  if (!config) return;
  const box = $('#obs-urls');
  box.innerHTML = config.avatars.length ? config.avatars.map(a => {
    const url = overlayUrl(`avatar=${a.id}`);
    return `<div class="url-row"><span class="nm" title="${esc(a.name)}">${esc(a.name)}</span><input type="text" readonly class="mono grow" value="${url}">
      <button class="btn sm" data-copy="${url}">Copiar</button>${obsStatus.state === 'connected' ? `<button class="btn sm" data-add="${a.id}">Añadir a OBS</button>` : ''}</div>`;
  }).join('') : '<p class="muted small">Todavía no hay avatares.</p>';
  box.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => copy(b.dataset.copy));
  box.querySelectorAll('[data-add]').forEach(b => b.onclick = run(async () => {
    const r = await api('POST', '/api/obs/add-source', { kind: 'avatar', avatarId: b.dataset.add });
    toast(`${r.created ? 'Añadida' : 'Actualizada'} “${r.name}”`);
  }));
  const meSel = document.querySelector('#group-options select[data-k="me"]');
  if (meSel) {
    const v = meSel.value;
    meSel.innerHTML = '<option value="">No</option>' + config.avatars.filter(a => a.source.type === 'mic').map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('');
    meSel.value = v;
  }
  updateGroupUrl();
}

const group = JSON.parse(localStorage.getItem('groupOpts') || 'null') || { size: 180, gap: 12, names: true, unmapped: true, onlySpeaking: false, vertical: false, align: 'center', me: '', accent: '#23a55a' };
function renderGroupOptions() {
  const box = $('#group-options');
  box.innerHTML = '<div class="fx-body" style="margin:0 0 10px"></div>';
  const b = box.firstChild;
  const on = () => { localStorage.setItem('groupOpts', JSON.stringify(group)); updateGroupUrl(); };
  b.appendChild(sliderRow(group, 'size', 'Tamaño (px)', 60, 400, 10, '', on));
  b.appendChild(sliderRow(group, 'gap', 'Separación', 0, 60, 1, '', on));
  b.appendChild(fieldRow(group, ['names', 'Mostrar nombres', 'bool'], on));
  b.appendChild(fieldRow(group, ['unmapped', 'Incluir sin avatar', 'bool'], on));
  b.appendChild(fieldRow(group, ['onlySpeaking', 'Solo quien habla', 'bool'], on));
  b.appendChild(fieldRow(group, ['vertical', 'En columna', 'bool'], on));
  b.appendChild(fieldRow(group, ['accent', 'Color resplandor', 'color'], on));
  for (const [k, label, opts] of [['align', 'Alinear', [['center', 'Centro'], ['left', 'Izquierda'], ['right', 'Derecha']]], ['me', 'Incluirme a mí', []]]) {
    const row = document.createElement('label');
    row.className = 'fx-row';
    row.innerHTML = `<span>${label}</span><select data-k="${k}">${opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select><output></output>`;
    const sel = row.querySelector('select');
    sel.addEventListener('change', () => { group[k] = sel.value; on(); });
    b.appendChild(row);
    if (k === 'align') sel.value = group.align;
  }
  renderObsUrls();
  const meSel = document.querySelector('#group-options select[data-k="me"]');
  if (meSel) meSel.value = group.me || '';
}

function groupQuery() {
  const p = new URLSearchParams();
  p.set('size', group.size);
  p.set('gap', group.gap);
  if (!group.names) p.set('names', '0');
  if (!group.unmapped) p.set('unmapped', '0');
  if (group.onlySpeaking) p.set('onlySpeaking', '1');
  if (group.vertical) p.set('vertical', '1');
  if (group.align !== 'center') p.set('align', group.align);
  if (group.me) p.set('me', group.me);
  if (group.accent !== '#23a55a') p.set('accent', group.accent);
  return p.toString();
}
function updateGroupUrl() { $('#group-url').value = overlayUrl(`group=discord&${groupQuery()}`); }
$('#btn-copy-group').onclick = () => copy($('#group-url').value);

// Guardar antes de cerrar (fetch con keepalive sobrevive al cierre de la pestaña)
window.addEventListener('beforeunload', () => saveAvatar.flush());

// ======================= escenas =======================
// Varios avatares (el tuyo y los de Discord) en el mismo lienzo, con posición y tamaño libres.
let sceneId = localStorage.getItem('sceneId');
let sceneDraft = null; // copia editable de la escena abierta
let selItem = null;    // id del elemento seleccionado en el lienzo

const sceneView = new SceneView($('#scene-canvas'), {
  editable: true,
  onSelect: id => { selItem = id; renderItemProps(); },
  onChange: () => { fillItemValues(); saveScene(); }
});

let lastSceneSave = Promise.resolve();
const saveScene = debounce(() => {
  if (!sceneDraft) return;
  lastSceneSave = fetch(`/api/scenes/${sceneDraft.id}`, {
    method: 'PUT', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sceneDraft)
  }).then(async r => {
    if (r.status === 401) location.href = '/login.html';
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'No se pudo guardar la escena');
  }).catch(e => toast(e.message, true));
}, 300);
window.addEventListener('beforeunload', () => saveScene.flush());

const selectedItem = () => sceneDraft?.items.find(i => i.id === selItem) || null;
const itemAvatar = it => config.avatars.find(a => a.id === it?.avatarId);

function renderScenes() {
  const scenes = config.scenes || [];
  $('#scene-empty').classList.toggle('hidden', scenes.length > 0);
  $('#scene-body').classList.toggle('hidden', scenes.length === 0);
  if (!scenes.some(s => s.id === sceneId)) sceneId = scenes[0]?.id || null;
  $('#scene-select').innerHTML = scenes.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  $('#scene-select').value = sceneId || '';

  const server = scenes.find(s => s.id === sceneId);
  const pending = saveScene.pending() && sceneDraft?.id === sceneId;
  if (pending) {
    // Hay cambios sin guardar: se mantiene la copia local.
    const i = scenes.findIndex(s => s.id === sceneDraft.id);
    if (i >= 0) scenes[i] = clone(sceneDraft);
  } else if (!sceneDraft || sceneDraft.id !== sceneId || JSON.stringify(server) !== JSON.stringify(sceneDraft)) {
    sceneDraft = server ? clone(server) : null;
  }
  sceneView.members = members;
  sceneView.states = states;
  sceneView.exprs = exprs;
  sceneView.setData(sceneDraft, sceneAvatars());
  if (selItem && !selectedItem()) selItem = null;
  sceneView.selected = selItem;
  sceneView.markSelected();
  renderAddSelect();
  renderItemProps();
  renderSceneMeta();
}

function renderSceneMeta() {
  if (!sceneDraft) return;
  $('#scene-size').value = `${sceneDraft.width}x${sceneDraft.height}`;
  const c = $('#scene-canvas');
  c.classList.toggle('portrait', sceneDraft.height > sceneDraft.width);
  c.classList.toggle('square', sceneDraft.height === sceneDraft.width);
  $('#scene-url').value = overlayUrl(`scene=${sceneDraft.id}`);
}

function sceneAvatars() { return config.avatars.filter(a => a.source?.type !== 'tts'); }
function renderAddSelect() {
  const used = new Set(sceneDraft?.items.map(i => i.avatarId));
  // La mascota tiene su propia fuente (página Mascota): no se puede poner en una escena.
  const list = sceneAvatars();
  $('#scene-add-avatar').innerHTML = list.length
    ? list.map(a => `<option value="${a.id}">${esc(a.name)}${a.source.type === 'discord' ? ' · Discord' : ''}${used.has(a.id) ? ' (ya está)' : ''}</option>`).join('')
    : '<option value="">Primero crea un avatar</option>';
  const firstFree = list.find(a => !used.has(a.id));
  if (firstFree) $('#scene-add-avatar').value = firstFree.id;
}

function sceneChanged() {
  sceneView.setData(sceneDraft, sceneAvatars());
  sceneView.selected = selItem;
  sceneView.markSelected();
  renderAddSelect();
  saveScene();
}

// ---- propiedades del elemento seleccionado ----
function renderItemProps() {
  const it = selectedItem();
  $('#scene-props-empty').classList.toggle('hidden', !!it);
  $('#scene-props-body').classList.toggle('hidden', !it);
  if (!it) return;
  const a = itemAvatar(it);
  $('#sp-name').textContent = a?.name || 'Avatar';
  fillItemValues();
  $('#sp-flip').checked = it.flip;
  $('#sp-visible').checked = it.visible;
  $('#sp-absent').checked = it.hideWhenAbsent;
  $('#sp-absent-row').classList.toggle('hidden', a?.source.type !== 'discord');
  const box = $('#sp-sliders');
  box.innerHTML = '';
  const onChange = () => { sceneView.relayout(it.id); saveScene(); };
  box.appendChild(sliderRow(it, 'rotation', 'Giro', -180, 180, 1, '°', onChange));
  box.appendChild(sliderRow(it, 'opacity', 'Opacidad', 0.05, 1, 0.05, '', onChange));
}

function fillItemValues() {
  const it = selectedItem();
  if (!it) return;
  for (const k of ['x', 'y', 'w', 'h']) {
    const el = $(`#sp-${k}`);
    if (document.activeElement !== el) el.value = Math.round(it[k]);
  }
}

for (const k of ['x', 'y', 'w', 'h']) {
  $(`#sp-${k}`).addEventListener('input', e => {
    const it = selectedItem();
    const v = Number(e.target.value);
    if (!it || !Number.isFinite(v)) return;
    it[k] = k === 'w' || k === 'h' ? Math.max(20, v) : v;
    sceneView.relayout(it.id);
    saveScene();
  });
}
const itemFlag = (sel, key) => $(sel).addEventListener('change', e => {
  const it = selectedItem();
  if (!it) return;
  it[key] = e.target.checked;
  sceneView.relayout(it.id);
  sceneView.applyStates();
  saveScene();
});
itemFlag('#sp-flip', 'flip');
itemFlag('#sp-visible', 'visible');
itemFlag('#sp-absent', 'hideWhenAbsent');

// ---- plantillas de posición ----
// Encaja un elemento en una caja manteniendo su proporción; ax/ay: 0 = izquierda/arriba, 0.5 = centro, 1 = derecha/abajo.
function fitItem(it, bx, by, bw, bh, ax = 0.5, ay = 1) {
  const r = it.h / it.w || 1;
  let w = bw, h = bw * r;
  if (h > bh) { h = bh; w = bh / r; }
  it.w = Math.round(w);
  it.h = Math.round(h);
  it.x = Math.round(bx + (bw - w) * ax);
  it.y = Math.round(by + (bh - h) * ay);
}

const ANCHORS = { tl: [0, 0], tc: [0.5, 0], tr: [1, 0], ml: [0, 0.5], mc: [0.5, 0.5], mr: [1, 0.5], bl: [0, 1], bc: [0.5, 1], br: [1, 1] };
function anchorItem(it, key) {
  const [ax, ay] = ANCHORS[key];
  const { width: W, height: H } = sceneDraft, m = Math.round(Math.min(W, H) * 0.025);
  it.x = Math.round(m + (W - 2 * m - it.w) * ax);
  // Abajo pegado al borde: los avatares suelen "apoyarse" en la parte inferior.
  it.y = ay === 1 ? H - it.h : Math.round(m + (H - 2 * m - it.h) * ay);
}

function applyTemplate(name) {
  const items = sceneDraft.items.filter(i => i.visible);
  if (!items.length) { toast('No hay avatares visibles en la escena.', true); return; }
  const { width: W, height: H } = sceneDraft, n = items.length, m = Math.round(Math.min(W, H) * 0.025);
  if (name === 'row') {
    const cw = (W - 2 * m) / n, ch = Math.min(H * 0.55, cw * 1.2);
    items.forEach((it, i) => fitItem(it, m + i * cw, H - ch, cw, ch));
  } else if (name === 'main') {
    const [main, ...rest] = items;
    fitItem(main, m, H * 0.2, W * 0.5, H * 0.8, 0, 1);
    if (rest.length) {
      const x0 = W * 0.52, cw = (W - m - x0) / rest.length, ch = Math.min(H * 0.38, cw * 1.2);
      rest.forEach((it, i) => fitItem(it, x0 + i * cw, H - ch, cw, ch));
    }
  } else if (name === 'corners') {
    const bw = W * 0.3, bh = H * 0.42;
    const spots = [[m, m, 0, 0], [W - m - bw, m, 1, 0], [m, H - bh, 0, 1], [W - m - bw, H - bh, 1, 1]];
    items.forEach((it, i) => { const [x, y, ax, ay] = spots[i % 4]; fitItem(it, x, y, bw, bh, ax, ay); });
  } else if (name === 'sides') {
    const left = items.filter((_, i) => i % 2 === 0), right = items.filter((_, i) => i % 2 === 1);
    for (const [list, x, ax] of [[left, m, 0], [right, W - m - W * 0.28, 1]]) {
      const ch = (H - m) / Math.max(1, list.length);
      list.forEach((it, i) => fitItem(it, x, H - (i + 1) * ch, W * 0.28, ch, ax, 1));
    }
  } else if (name === 'center') {
    const bw = Math.min(W * 0.6, (W * 0.8) / n), bh = H * 0.7, x0 = (W - bw * n) / 2;
    items.forEach((it, i) => fitItem(it, x0 + i * bw, H - bh, bw, bh));
  } else if (name === 'grid') {
    const cols = Math.ceil(Math.sqrt(n * (W / H) / 1.3)) || 1, rows = Math.ceil(n / cols);
    const cw = (W - 2 * m) / cols, ch = (H - 2 * m) / rows;
    items.forEach((it, i) => fitItem(it, m + (i % cols) * cw, m + Math.floor(i / cols) * ch, cw, ch, 0.5, 0.5));
  }
  sceneChanged();
  fillItemValues();
}
document.querySelectorAll('#scene-templates button').forEach(b => b.addEventListener('click', () => sceneDraft && applyTemplate(b.dataset.t)));
document.querySelectorAll('#sp-anchor button').forEach(b => b.addEventListener('click', () => {
  const it = selectedItem();
  if (!it) return;
  anchorItem(it, b.dataset.a);
  sceneView.relayout(it.id);
  fillItemValues();
  saveScene();
}));
document.querySelectorAll('#sp-size button').forEach(b => b.addEventListener('click', () => {
  const it = selectedItem();
  if (!it) return;
  // Cambia el tamaño manteniendo el punto de apoyo (centro de la base) y sin salirse del lienzo.
  const { width: W, height: H } = sceneDraft, k = Number(b.dataset.s);
  const cx = it.x + it.w / 2, bottom = it.y + it.h;
  fitItem(it, 0, 0, W * (k === 1 ? 1 : k * 1.2), H * k);
  it.x = Math.round(Math.max(0, Math.min(W - it.w, cx - it.w / 2)));
  it.y = Math.round(Math.max(0, Math.min(H - it.h, bottom - it.h)));
  sceneView.relayout(it.id);
  fillItemValues();
  saveScene();
}));

function moveItem(toFront) {
  const it = selectedItem();
  if (!it) return;
  sceneDraft.items = sceneDraft.items.filter(i => i !== it);
  if (toFront) sceneDraft.items.push(it); else sceneDraft.items.unshift(it);
  sceneChanged();
}
$('#sp-front').onclick = () => moveItem(true);
$('#sp-back').onclick = () => moveItem(false);
$('#sp-center').onclick = () => {
  const it = selectedItem();
  if (!it) return;
  it.x = Math.round((sceneDraft.width - it.w) / 2);
  it.y = Math.round((sceneDraft.height - it.h) / 2);
  sceneView.relayout(it.id);
  fillItemValues();
  saveScene();
};
$('#sp-remove').onclick = () => {
  sceneDraft.items = sceneDraft.items.filter(i => i.id !== selItem);
  selItem = null;
  sceneChanged();
  renderItemProps();
};
$('#sp-edit').onclick = () => {
  const a = itemAvatar(selectedItem());
  if (!a) return;
  saveAvatar.flush();
  selectAvatar(a.id);
  renderAvatarList();
  document.querySelector('.tab[data-tab="avatars"]').click();
};

// Mantener pulsado para simular que habla el avatar seleccionado (se ve también en OBS).
{
  const btn = $('#sp-test');
  let timer = null, src = null;
  btn.addEventListener('pointerdown', e => {
    const a = itemAvatar(selectedItem());
    if (!a) return;
    e.preventDefault();
    btn.setPointerCapture?.(e.pointerId);
    src = sourceKey(a);
    const pulse = () => ws.send({ type: 'level', source: src, speaking: true, level: 0.45 + Math.random() * 0.55 });
    pulse();
    timer = setInterval(pulse, 140);
  });
  const end = () => {
    if (!timer) return;
    clearInterval(timer);
    timer = null;
    ws.send({ type: 'level', source: src, speaking: false, level: 0 });
  };
  btn.addEventListener('pointerup', end);
  btn.addEventListener('pointercancel', end);
}

// Mover con las flechas
document.addEventListener('keydown', e => {
  if (!$('#page-scene').classList.contains('active') || !selectedItem()) return;
  if (e.target.closest('input, select, textarea')) return;
  const d = e.shiftKey ? 10 : 1;
  const delta = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key];
  if (!delta) return;
  e.preventDefault();
  const it = selectedItem();
  it.x += delta[0];
  it.y += delta[1];
  sceneView.relayout(it.id);
  fillItemValues();
  saveScene();
});

// ---- añadir avatares ----
$('#btn-scene-add').onclick = () => {
  const a = config.avatars.find(x => x.id === $('#scene-add-avatar').value);
  if (!a || !sceneDraft) return;
  const { width: W, height: H } = sceneDraft;
  const size = Math.round(Math.min(W, H) * (a.source.type === 'discord' ? 0.36 : 0.5));
  const it = { id: uid(), avatarId: a.id, x: Math.round((W - size) / 2), y: H - size, w: size, h: size, rotation: 0, opacity: 1, flip: false, visible: true, hideWhenAbsent: false };
  sceneDraft.items.push(it);
  selItem = it.id;
  sceneChanged();
  renderItemProps();
};

// ---- escenas: crear, renombrar, eliminar, tamaño ----
async function createScene(auto) {
  saveScene.flush();
  await lastSceneSave;
  const name = auto ? 'Escena principal' : prompt('Nombre de la escena nueva:', `Escena ${(config.scenes?.length || 0) + 1}`);
  if (name === null) return;
  const s = await api('POST', '/api/scenes', { name, auto });
  sceneId = s.id;
  localStorage.setItem('sceneId', s.id);
  if (!config.scenes.some(x => x.id === s.id)) config.scenes.push(s);
  selItem = null;
  renderScenes();
  if (!auto) toast('Escena creada. Añade avatares desde la derecha.');
}
$('#btn-scene-first').onclick = run(() => createScene(true));
$('#btn-scene-new').onclick = run(() => createScene(false));

$('#scene-select').addEventListener('change', e => {
  saveScene.flush();
  sceneId = e.target.value;
  localStorage.setItem('sceneId', sceneId);
  selItem = null;
  sceneDraft = null;
  renderScenes();
});
$('#btn-scene-rename').onclick = () => {
  if (!sceneDraft) return;
  const name = prompt('Nuevo nombre de la escena:', sceneDraft.name);
  if (!name) return;
  sceneDraft.name = name.slice(0, 60);
  const opt = $('#scene-select').selectedOptions[0];
  if (opt) opt.textContent = sceneDraft.name;
  saveScene();
};
$('#btn-scene-delete').onclick = run(async () => {
  if (!sceneDraft || !confirm(`¿Eliminar la escena “${sceneDraft.name}”? Los avatares no se borran.`)) return;
  saveScene.flush();
  await api('DELETE', `/api/scenes/${sceneDraft.id}`);
  config.scenes = config.scenes.filter(s => s.id !== sceneDraft.id);
  sceneDraft = null;
  selItem = null;
  renderScenes();
});

// Cambiar la resolución reescala posiciones y tamaños para mantener la composición.
$('#scene-size').addEventListener('change', e => {
  if (!sceneDraft) return;
  const [W, H] = e.target.value.split('x').map(Number);
  const fx = W / sceneDraft.width, fy = H / sceneDraft.height, f = Math.min(fx, fy);
  for (const it of sceneDraft.items) {
    const cx = (it.x + it.w / 2) * fx, cy = (it.y + it.h / 2) * fy;
    it.w = Math.round(it.w * f);
    it.h = Math.round(it.h * f);
    it.x = Math.round(cx - it.w / 2);
    it.y = Math.round(cy - it.h / 2);
  }
  sceneDraft.width = W;
  sceneDraft.height = H;
  renderSceneMeta();
  sceneChanged();
  fillItemValues();
});

$('#scene-bg').addEventListener('change', e => {
  const c = $('#scene-canvas');
  c.classList.remove('checker', 'bg-green', 'bg-dark', 'bg-light');
  c.classList.add(e.target.value === 'checker' ? 'checker' : `bg-${e.target.value}`);
  localStorage.setItem('sceneBg', e.target.value);
});
$('#scene-bg').value = localStorage.getItem('sceneBg') || 'checker';
$('#scene-bg').dispatchEvent(new Event('change'));

$('#btn-scene-copy').onclick = () => copy($('#scene-url').value);
$('#btn-scene-open').onclick = () => window.open($('#scene-url').value, '_blank');
$('#btn-scene-obs').onclick = run(async () => {
  if (obsStatus.state !== 'connected') { toast('Primero conecta OBS en la pestaña OBS (o copia la URL a mano).', true); return; }
  saveScene.flush();
  await lastSceneSave;
  const r = await api('POST', '/api/obs/add-source', { kind: 'scene', sceneId: sceneDraft.id });
  toast(`${r.created ? 'Añadida' : 'Actualizada'} “${r.name}” en “${r.sceneName}”`);
});

// Deslizadores con valor, ayudas plegables y tarjetas que se pliegan (en todas las páginas).
enhanceUi();
