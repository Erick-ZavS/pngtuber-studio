// Panel: videos en pantalla (enlaces de YouTube, Twitch, Kick, TikTok o .mp4) y shoutouts (!so).
import { normalizeVideos, normalizeShoutout, VIDEO_FRAMES } from '/shared/defaults.js';

const FRAME_NAMES = { rounded: 'Redondeado', glass: 'Cristal', neon: 'Neón', tv: 'Tele', none: 'Sin marco' };
const PLATFORM = { youtube: 'YouTube', twitch: 'Twitch', kick: 'Kick', tiktok: 'TikTok', file: 'Video' };

export function createVideosUi({ api, toast, run, esc, copy, debounce, obsConnected }) {
  const $ = s => document.querySelector(s);
  let v = normalizeVideos({}), so = normalizeShoutout({}), st = { current: null, queue: [] };
  const saveV = debounce(() => api('PUT', '/api/videos', v).catch(e => toast(e.message, true)), 400);
  const saveSo = debounce(() => api('PUT', '/api/shoutout', so).catch(e => toast(e.message, true)), 500);
  const active = () => $('#page-videos').classList.contains('active');

  // ---------- poner videos ----------
  const add = run(async () => {
    const url = $('#vd-url').value.trim();
    if (!url) { toast('Pega el enlace de un video.', true); return; }
    $('#vd-add').disabled = true;
    try {
      const it = await api('POST', '/api/videos/add', { url });
      $('#vd-url').value = '';
      toast(`▶ «${it.title}»${st.current ? ' en la cola' : ''}`);
    } finally { $('#vd-add').disabled = false; }
  });
  $('#vd-add').onclick = add;
  $('#vd-url').addEventListener('keydown', e => { if (e.key === 'Enter') add(); });
  $('#vd-skip').onclick = run(() => api('POST', '/api/videos/skip'));
  $('#vd-clear').onclick = run(() => api('POST', '/api/videos/clear'));
  $('#vd-queue').addEventListener('click', run(async e => {
    const b = e.target.closest('[data-rm]');
    if (b) await api('POST', '/api/videos/remove', { id: b.dataset.rm });
  }));
  $('#vd-history').addEventListener('click', run(async e => {
    const b = e.target.closest('[data-replay]');
    if (b) { const it = await api('POST', '/api/videos/replay', { id: b.dataset.replay }); toast(`▶ «${it.title}» otra vez${st.current && st.current.id !== it.id ? ' (en la cola)' : ''}`); }
  }));
  $('#vd-hist-clear').onclick = run(() => api('POST', '/api/videos/history-clear'));
  $('#vd-hist-min').addEventListener('input', e => {
    const n = Number(e.target.value);
    if (e.target.value === '' || !Number.isFinite(n)) return;
    v.historyMin = n; v = normalizeVideos(v); saveV();
  });
  const ago = t => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? 'hace un momento' : `hace ${Math.round(s / 60)} min`; };
  const left = t => { if (!v.historyMin) return ''; const s = Math.round((t + v.historyMin * 60000 - Date.now()) / 1000); return s > 0 ? ` · se borra en ${s >= 60 ? `${Math.ceil(s / 60)} min` : `${s} s`}` : ''; };
  const histRow = it => `<div class="vd-row hist">
      ${it.thumb ? `<img src="${esc(it.thumb)}" alt="" loading="lazy">` : '<span class="vd-thumb">▶</span>'}
      <div class="tx"><b>${esc(it.so ? `${it.title} (shoutout a ${it.so.name})` : it.title)}</b>
      <small>${esc([PLATFORM[it.platform] || '', it.by && it.by !== 'Streamer' ? `por ${it.by}` : '', ago(it.playedAt)].filter(Boolean).join(' · ') + left(it.playedAt))}</small></div>
      ${it.link ? `<a class="btn sm ghost" href="${esc(it.link)}" target="_blank" rel="noopener" title="Abrir en su web">↗</a>` : ''}
      <button class="btn sm ghost" data-replay="${esc(it.id)}" title="Volver a ponerlo">↻</button>
    </div>`;
  function renderHistory() {
    const h = st.history || [];
    $('#vd-history').innerHTML = h.length ? h.map(histRow).join('') : `<p class="small muted">Nada todavía.${v.historyMin ? ` Cada video se quita de aquí ${v.historyMin} min después de sonar.` : ''}</p>`;
    $('#vd-hist-clear').hidden = !h.length;
  }
  setInterval(() => { if (active() && st.history?.length) renderHistory(); }, 15000);

  const row = (it, now) => `<div class="vd-row${now ? ' now' : ''}">
      ${it.thumb ? `<img src="${esc(it.thumb)}" alt="" loading="lazy">` : `<span class="vd-thumb">${it.so ? '📣' : '▶'}</span>`}
      <div class="tx"><b>${esc(it.so ? `Shoutout a ${it.so.name}` : it.title)}</b>
      <small>${esc([PLATFORM[it.platform] || '', it.so && it.kind !== 'card' ? it.title : '', it.by ? `por ${it.by}` : ''].filter(Boolean).join(' · '))}</small></div>
      ${now ? '<span class="pill ok">Sonando</span>' : `<button class="btn sm ghost" data-rm="${esc(it.id)}" title="Quitar de la cola">✕</button>`}
    </div>`;
  function renderState() {
    $('#vd-now').innerHTML = st.current ? row(st.current, true) : '<p class="small muted">No suena ningún video.</p>';
    $('#vd-queue').innerHTML = st.queue.length ? st.queue.map(x => row(x, false)).join('') : '<p class="small muted">La cola está vacía.</p>';
    renderHistory();
  }

  // ---------- diseño ----------
  $('#vd-frames').innerHTML = VIDEO_FRAMES.map(f => `<button type="button" class="style-chip" data-frame="${f}">${FRAME_NAMES[f]}</button>`).join('');
  const vBinds = [['#vd-enabled', 'enabled', 'check'], ['#vd-width', 'width', 'num'], ['#vd-volume', 'volume', 'num'], ['#vd-offx', 'offsetX', 'num'],
    ['#vd-offy', 'offsetY', 'num'], ['#vd-max', 'maxSec', 'num'], ['#vd-info', 'showInfo', 'check'], ['#vd-mods', 'mods', 'check']];
  for (const [s, key, kind] of vBinds) {
    const el = $(s);
    el.addEventListener(kind === 'check' ? 'change' : 'input', () => {
      const val = kind === 'check' ? el.checked : Number(el.value);
      if (kind === 'num' && (!Number.isFinite(val) || el.value === '')) return;
      v[key] = val;
      v = normalizeVideos(v);
      saveV();
    });
  }
  document.querySelectorAll('#vd-pos [data-a]').forEach(b => b.addEventListener('click', () => { v.position = b.dataset.a; fillV(); saveV(); }));
  $('#vd-frames').addEventListener('click', e => { const b = e.target.closest('[data-frame]'); if (b) { v.frame = b.dataset.frame; fillV(); saveV(); } });
  function fillV() {
    for (const [s, key, kind] of vBinds) {
      const el = $(s);
      if (document.activeElement === el) continue;
      if (kind === 'check') el.checked = !!v[key]; else el.value = v[key];
    }
    document.querySelectorAll('#vd-pos [data-a]').forEach(b => b.classList.toggle('on', b.dataset.a === v.position));
    if (document.activeElement !== $('#vd-hist-min')) $('#vd-hist-min').value = v.historyMin;
    document.querySelectorAll('#vd-frames [data-frame]').forEach(b => b.classList.toggle('on', b.dataset.frame === v.frame));
  }

  // ---------- shoutout ----------
  const soBinds = [['#so-enabled', 'enabled', 'check'], ['#so-command', 'command', 'text'], ['#so-cooldown', 'cooldownSec', 'num'], ['#so-raid', 'onRaid', 'check'],
    ['#so-raid-min', 'raidMin', 'num'], ['#so-raid-delay', 'raidDelaySec', 'num'], ['#so-clip', 'playClip', 'check'], ['#so-clip-max', 'clipMaxSec', 'num'],
    ['#so-recent', 'recentDays', 'num'], ['#so-mature', 'mature', 'text'], ['#so-message', 'message', 'text']];
  for (const [s, key, kind] of soBinds) {
    const el = $(s);
    el.addEventListener(kind === 'check' ? 'change' : 'input', () => {
      const val = kind === 'check' ? el.checked : kind === 'num' ? Number(el.value) : el.value;
      if (kind === 'num' && (!Number.isFinite(val) || el.value === '')) return;
      if (key === 'command' && !/^!?[\wáéíóúñ]{1,20}$/i.test(val.trim())) return;
      so[key] = key === 'command' ? `!${val.trim().replace(/^!/, '').toLowerCase()}` : val;
      showRows();
      saveSo();
    });
  }
  document.querySelectorAll('#so-who [data-who]').forEach(b => b.addEventListener('click', () => { so.who = b.dataset.who; fillSo(); saveSo(); }));
  function showRows() {
    $('#so-raid-row').hidden = !so.onRaid;
    $('#so-clip-row').hidden = !so.playClip;
  }
  function fillSo() {
    for (const [s, key, kind] of soBinds) {
      const el = $(s);
      if (document.activeElement === el) continue;
      if (kind === 'check') el.checked = !!so[key]; else el.value = so[key];
    }
    document.querySelectorAll('#so-who [data-who]').forEach(b => b.classList.toggle('on', b.dataset.who === so.who));
    showRows();
    renderDeck();
  }
  const runSo = run(async () => {
    const name = $('#so-name').value.trim();
    if (!name) { toast('Escribe el nombre del canal.', true); return; }
    $('#so-run').disabled = true;
    try {
      const r = await api('POST', '/api/shoutout', { name });
      toast(r.clip ? `📣 Shoutout a ${r.name} con un clip` : `📣 Shoutout a ${r.name} sin clip (mira el aviso con el motivo)`);
      $('#so-name').value = '';
    } finally { $('#so-run').disabled = false; }
  });
  $('#so-run').onclick = runSo;
  $('#so-name').addEventListener('keydown', e => { if (e.key === 'Enter') runSo(); });

  // ---------- OBS y Stream Deck ----------
  const url = () => `${location.origin}/video.html`;
  $('#vd-obs-url').value = url();
  $('#vd-copy').onclick = () => copy(url());
  $('#vd-open').onclick = () => window.open(url(), '_blank');
  $('#vd-obs').onclick = run(async () => {
    if (!obsConnected()) { toast('Primero conecta OBS en Conexiones → OBS (o copia la URL a mano).', true); return; }
    const r = await api('POST', '/api/obs/add-source', { kind: 'videos' });
    toast(`${r.created ? 'Añadida' : 'Actualizada'} “${r.name}” en “${r.sceneName}”`);
  });
  function renderDeck() {
    $('#vd-deck').innerHTML = ['video/skip', 'video/clear', 'shoutout/nombre_del_canal']
      .map(a => `<code>${esc(`${location.origin}/api/trigger/${a}`)}</code>`).join('');
  }
  const preview = () => {
    if (active()) { if (!$('#vd-preview').getAttribute('src')) $('#vd-preview').src = '/video.html?preview=1&bg=1'; }
    else $('#vd-preview').removeAttribute('src');
  };
  new MutationObserver(preview).observe($('#page-videos'), { attributes: true, attributeFilter: ['class'] });

  function onMessage(msg) {
    if (msg.type === 'snapshot' || msg.type === 'config') {
      if (msg.config?.videos && !saveV.pending?.()) { v = normalizeVideos(msg.config.videos); fillV(); }
      if (msg.config?.shoutout && !saveSo.pending?.()) { so = normalizeShoutout(msg.config.shoutout); fillSo(); }
      if (msg.videos) { st = msg.videos; renderState(); }
    } else if (msg.type === 'videos') { st = msg.state; renderState(); }
    else if (msg.type === 'videosNotice') toast(msg.text, true);
  }
  return { onMessage };
}
