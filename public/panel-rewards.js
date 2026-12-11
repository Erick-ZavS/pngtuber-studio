// Panel · Recompensas de puntos de canal (sonidos, imágenes, GIF, videos, efectos y lluvia de emotes en /fx.html).
import { normalizeRewards, ALERT_SOUNDS, REWARD_EFFECTS, REWARD_POSITIONS } from '/shared/defaults.js';

const SOUNDS = {
  airhorn: '📯 Bocina', tada: '🎺 Ta-dá', epic: '💥 Épico', boom: '💣 Explosión', rocket: '🚀 Cohete', cash: '💰 Caja registradora', coins: '🪙 Monedas',
  levelup: '⬆️ Subir de nivel', magic: '✨ Magia', bell: '🔔 Campanas', legendary: '👑 Legendario', supernova: '🌟 Supernova',
  chime: 'Campanita', pop: 'Pop', coin: 'Moneda', fanfare: 'Fanfarria', whoosh: 'Whoosh', sparkle: 'Brillo', none: 'Sin sonido'
};
const EFFECTS = { none: 'Ninguno', sparkles: 'Destellos', confetti: 'Confeti', coins: 'Lluvia de monedas', hearts: 'Corazones', fireworks: 'Fuegos artificiales', explosion: 'Explosión', mega: '🔥 Mega explosión' };
const POS = { tl: 'Arriba izq.', tc: 'Arriba', tr: 'Arriba der.', ml: 'Izquierda', cc: 'Centro', mr: 'Derecha', bl: 'Abajo izq.', bc: 'Abajo', br: 'Abajo der.' };
const TEXT = { pill: 'Etiqueta', big: 'Texto grande', none: 'Sin texto' };
const MEDIA_ACCEPT = 'image/png,image/gif,image/webp,image/jpeg,image/apng,image/avif,video/webm,video/mp4';
const AUDIO_ACCEPT = 'audio/mpeg,audio/mp3,audio/ogg,audio/wav,audio/x-wav,audio/webm,audio/aac,audio/mp4,audio/x-m4a';
const isVideo = u => /\.(webm|mp4)(\?|#|$)/i.test(u);

export function createRewardsUi({ api, toast, run, esc, copy, uploadFile, debounce, obsConnected }) {
  const $ = s => document.querySelector(s);
  let rw = null;
  let sel = localStorage.getItem('rewardSel') || '';
  let twitch = { loggedIn: false, ready: false, rewards: [] };
  const save = debounce(() => api('PUT', '/api/rewards', rw).catch(e => toast(e.message, true)), 400);
  const cur = () => rw?.items.find(i => i.id === sel) || null;
  const opt = (map, v) => Object.entries(map).map(([k, n]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(n)}</option>`).join('');
  const onTwitch = i => i.twitchId && twitch.rewards.some(r => r.id === i.twitchId);

  // ---------- lista ----------
  function renderList() {
    $('#rw-list').innerHTML = rw.items.length ? rw.items.map(i => {
      const tags = [i.media ? (isVideo(i.media) ? '🎬' : '🖼️') : '', i.sound !== 'none' ? '🔊' : '', i.effect !== 'none' ? '✨' : '', i.emoteRain ? '🌧️' : ''].join('');
      return `<div class="rw-item ${i.id === sel ? 'sel' : ''} ${i.enabled ? '' : 'off'}" data-id="${esc(i.id)}" style="--c:${i.color}">
        <span class="rw-dot"></span>
        <div class="grow"><b>${esc(i.name)}</b><span class="small muted">${i.cost.toLocaleString('es')} puntos · ${tags || 'sin efectos'}${onTwitch(i) ? ' · <span class="rw-tw">✓ en Twitch</span>' : ''}</span></div>
        <button class="btn sm ghost" data-test="${esc(i.id)}" title="Probar en OBS">▶</button>
      </div>`;
    }).join('') : '<p class="small muted">Aún no hay recompensas.</p>';
  }
  $('#rw-list').addEventListener('click', run(async e => {
    const t = e.target.closest('[data-test]');
    if (t) { await api('POST', `/api/rewards/${t.dataset.test}/test`); toast('Probando en /fx.html'); return; }
    const it = e.target.closest('.rw-item');
    if (it) { sel = it.dataset.id; localStorage.setItem('rewardSel', sel); renderList(); renderEditor(); }
  }));
  $('#rw-new').onclick = run(async () => {
    const it = await api('POST', '/api/rewards/new', { name: `Recompensa ${rw.items.length + 1}` });
    sel = it.id; localStorage.setItem('rewardSel', sel);
  });

  // ---------- editor ----------
  function renderEditor() {
    const i = cur();
    const box = $('#rw-editor');
    if (!i) { box.innerHTML = '<div class="card"><p class="muted">Elige una recompensa de la lista o crea una nueva.</p></div>'; return; }
    const builtin = ALERT_SOUNDS.includes(i.sound);
    const tw = i.twitchId ? (onTwitch(i) ? 'Creada en Twitch' : 'Ya no está en Twitch (se borró allí)') : 'Solo por nombre';
    box.innerHTML = `
      <div class="card">
        <div class="row gap"><h3 class="grow">${esc(i.name)}</h3><label class="check"><input type="checkbox" data-k="enabled" ${i.enabled ? 'checked' : ''}> Activada</label></div>
        <div class="form-grid">
          <label class="span2">Nombre (igual que en Twitch / Kick)<input type="text" data-k="name" maxlength="45" value="${esc(i.name)}"></label>
          <label>Precio (puntos)<input type="number" data-k="cost" data-num min="1" value="${i.cost}"></label>
          <label>Espera entre usos (s)<input type="number" data-k="cooldownSec" data-num min="0" max="3600" value="${i.cooldownSec}"></label>
          <label>Color<input type="color" data-k="color" value="${i.color}"></label>
          <label class="span2">Descripción en Twitch<input type="text" data-k="prompt" maxlength="200" value="${esc(i.prompt)}" placeholder="Opcional"></label>
        </div>
        <div class="row gap wrap mt">
          <label class="check"><input type="checkbox" data-k="userInput" ${i.userInput ? 'checked' : ''}> Pedir un mensaje al canjear</label>
          <label class="check"><input type="checkbox" data-p="twitch" ${i.platforms.twitch ? 'checked' : ''}> Twitch</label>
          <label class="check"><input type="checkbox" data-p="kick" ${i.platforms.kick ? 'checked' : ''}> Kick</label>
        </div>
        <div class="row gap wrap mt rw-twbar">
          <span class="small muted grow">Twitch: ${esc(tw)}</span>
          <button class="btn sm" id="rw-tw-sync">${onTwitch(i) ? '⟳ Actualizar en Twitch' : '＋ Crear en Twitch'}</button>
          ${i.twitchId ? '<button class="btn sm ghost" id="rw-tw-del">Quitar de Twitch</button>' : ''}
        </div>
      </div>
      <div class="card">
        <div class="row gap"><h3 class="grow">Sonido</h3><button class="btn sm ghost" id="rw-test">▶ Probar en OBS</button></div>
        <div class="form-grid">
          <label>Sonido<select data-k="sound">${opt({ ...SOUNDS, ...(builtin ? {} : { [i.sound]: '🎵 Archivo propio' }) }, i.sound)}</select></label>
          <label>Volumen<input type="range" data-k="soundVolume" data-num min="0" max="1" step="0.05" value="${i.soundVolume}"></label>
        </div>
        <div class="row gap mt"><button class="btn sm" id="rw-sound-up">⬆ Subir sonido (MP3, OGG, WAV)</button></div>
      </div>
      <div class="card">
        <h3>Imagen, GIF o video</h3>
        ${i.media ? `<div class="rw-media">${isVideo(i.media) ? `<video src="${esc(i.media)}" muted loop autoplay playsinline></video>` : `<img src="${esc(i.media)}" alt="">`}<button class="btn sm ghost" id="rw-media-del">Quitar</button></div>` : '<p class="small muted">Sin imagen: solo sonido, texto y efectos.</p>'}
        <div class="row gap mt"><button class="btn sm" id="rw-media-up">⬆ Subir imagen / GIF / video</button></div>
        <div class="form-grid mt">
          <label>Posición<select data-k="mediaPos">${opt(Object.fromEntries(REWARD_POSITIONS.map(p => [p, POS[p]])), i.mediaPos)}</select></label>
          <label>Tamaño (% del ancho)<input type="range" data-k="mediaSize" data-num min="5" max="100" step="1" value="${i.mediaSize}"></label>
          <label title="Los videos duran lo que duren (hasta 60 s)">Duración (s)<input type="number" data-k="durationSec" data-num min="1" max="60" step="0.5" value="${i.durationSec}"></label>
        </div>
        ${i.media && isVideo(i.media) ? `<label class="check mt"><input type="checkbox" data-k="mediaMuted" ${i.mediaMuted ? 'checked' : ''}> Video sin sonido</label>` : ''}
        <div class="form-grid mt">
          <label class="span2">Texto <span class="small muted">{user} {reward} {message}</span><input type="text" data-k="text" maxlength="120" value="${esc(i.text)}"></label>
          <label>Estilo del texto<select data-k="textStyle">${opt(TEXT, i.textStyle)}</select></label>
        </div>
      </div>
      <div class="card">
        <h3>Efectos</h3>
        <div class="form-grid">
          <label>Efecto en pantalla<select data-k="effect">${opt(Object.fromEntries(REWARD_EFFECTS.map(e => [e, EFFECTS[e]])), i.effect)}</select></label>
        </div>
        <label class="check mt"><input type="checkbox" data-k="emoteRain" ${i.emoteRain ? 'checked' : ''}> Lluvia de emotes</label>
        <div class="form-grid mt" ${i.emoteRain ? '' : 'hidden'}>
          <label>Qué emotes<select data-k="emoteSource">${opt({ chat: 'Los del mensaje o los del chat', custom: 'Mis imágenes' }, i.emoteSource)}</select></label>
          <label>Cantidad<input type="range" data-k="emoteAmount" data-num min="0.3" max="3" step="0.1" value="${i.emoteAmount}"></label>
        </div>
        <div class="rw-emotes mt" ${i.emoteRain && i.emoteSource === 'custom' ? '' : 'hidden'}>
          ${i.emoteImages.map((u, n) => `<span><img src="${esc(u)}" alt=""><button data-emo-del="${n}" title="Quitar">✕</button></span>`).join('')}
          ${i.emoteImages.length < 8 ? '<button class="btn sm" id="rw-emo-up">＋ Imagen</button>' : ''}
        </div>
      </div>
      <div class="card"><button class="btn danger" id="rw-del">Eliminar recompensa</button></div>`;
    bindEditor(i);
  }

  const pickFile = accept => new Promise(res => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = accept;
    inp.onchange = () => res(inp.files[0] || null);
    inp.click();
  });
  function bindEditor(i) {
    const box = $('#rw-editor');
    const rerender = new Set(['sound', 'emoteRain', 'emoteSource', 'enabled', 'color']);
    box.querySelectorAll('[data-k]').forEach(el => {
      const ev = el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(ev, () => {
        const k = el.dataset.k;
        let v = el.type === 'checkbox' ? el.checked : el.dataset.num != null ? Number(el.value) : el.value;
        if (el.dataset.num != null && (!Number.isFinite(v) || el.value === '')) return;
        i[k] = v;
        save();
        if (k === 'name') box.querySelector('h3').textContent = v;
        if (k === 'name' || k === 'cost' || rerender.has(k)) renderList();
        if (rerender.has(k) && k !== 'color' && k !== 'enabled') renderEditor();
      });
    });
    box.querySelectorAll('[data-p]').forEach(el => el.onchange = () => { i.platforms[el.dataset.p] = el.checked; save(); });
    $('#rw-test').onclick = run(async () => { await save.flush?.(); await api('PUT', '/api/rewards', rw); await api('POST', `/api/rewards/${i.id}/test`); toast('Probando en /fx.html'); });
    $('#rw-sound-up').onclick = run(async () => {
      const f = await pickFile(AUDIO_ACCEPT); if (!f) return;
      i.sound = await uploadFile(f); save(); renderEditor();
    });
    $('#rw-media-up').onclick = run(async () => {
      const f = await pickFile(MEDIA_ACCEPT); if (!f) return;
      i.media = await uploadFile(f); save(); renderEditor(); renderList();
    });
    const md = $('#rw-media-del'); if (md) md.onclick = () => { i.media = ''; save(); renderEditor(); renderList(); };
    const eu = $('#rw-emo-up'); if (eu) eu.onclick = run(async () => {
      const f = await pickFile('image/png,image/gif,image/webp,image/jpeg'); if (!f) return;
      i.emoteImages.push(await uploadFile(f)); save(); renderEditor();
    });
    box.querySelectorAll('[data-emo-del]').forEach(b => b.onclick = () => { i.emoteImages.splice(Number(b.dataset.emoDel), 1); save(); renderEditor(); });
    $('#rw-tw-sync').onclick = run(async () => {
      await api('PUT', '/api/rewards', rw);
      const r = await api('POST', `/api/rewards/${i.id}/twitch`);
      toast(r.created ? `«${i.name}» creada en Twitch.` : `«${i.name}» actualizada en Twitch.`);
      loadTwitch();
    });
    const td = $('#rw-tw-del'); if (td) td.onclick = run(async () => {
      if (!confirm(`¿Quitar «${i.name}» de tu canal de Twitch? (aquí se queda)`)) return;
      await api('DELETE', `/api/rewards/${i.id}/twitch`); toast('Quitada de Twitch.'); loadTwitch();
    });
    $('#rw-del').onclick = run(async () => {
      const both = i.twitchId && confirm(`¿Borrar también «${i.name}» de Twitch?\nAceptar = sí · Cancelar = solo de aquí`);
      if (!both && !confirm(`¿Eliminar «${i.name}»?`)) return;
      await api('DELETE', `/api/rewards/${i.id}${both ? '?twitch=1' : ''}`);
      sel = '';
    });
  }

  // ---------- ajustes ----------
  $('#rw-enabled').onchange = e => { rw.enabled = e.target.checked; save(); };
  $('#rw-hide-alert').onchange = e => { rw.hideAlert = e.target.checked; save(); };
  $('#rw-volume').oninput = e => { rw.volume = Number(e.target.value); save(); };
  const url = () => `${location.origin}/fx.html`;
  $('#rw-obs-url').value = url();
  $('#rw-deck').textContent = `${location.origin}/api/trigger/reward/<id>`;
  $('#rw-copy').onclick = () => copy(url());
  $('#rw-open').onclick = () => window.open(`${url()}?bg=1`, '_blank');
  $('#rw-obs').onclick = run(async () => {
    if (!obsConnected()) { toast('Primero conecta OBS en Conexiones → OBS (o copia la URL a mano).', true); return; }
    const r = await api('POST', '/api/obs/add-source', { kind: 'fx' });
    toast(`${r.created ? 'Añadida' : 'Actualizada'} “${r.name}” en “${r.sceneName}”`);
  });

  async function loadTwitch() {
    try { twitch = await api('GET', '/api/rewards/twitch'); } catch { /* sin conexión */ }
    $('#rw-tw-state').textContent = !twitch.loggedIn ? 'Twitch: sin sesión iniciada.'
      : !twitch.ready ? '⚠ Twitch: vuelve a iniciar sesión (Conexiones → Twitch) para poder crear recompensas.'
        : twitch.error ? `⚠ ${twitch.error}` : `Twitch: ${twitch.rewards.length} recompensa(s) creadas desde Onda Studio.`;
    if (rw) { renderList(); if (document.activeElement?.closest?.('#rw-editor') == null) renderEditor(); }
  }
  new MutationObserver(() => { if ($('#page-rewards').classList.contains('active')) loadTwitch(); })
    .observe($('#page-rewards'), { attributes: true, attributeFilter: ['class'] });

  function onMessage(msg) {
    if (msg.type !== 'snapshot' && msg.type !== 'config') return;
    if (!msg.config?.rewards || save.pending?.()) return;
    rw = normalizeRewards(msg.config.rewards);
    if (!cur()) sel = rw.items[0]?.id || '';
    $('#rw-enabled').checked = rw.enabled;
    $('#rw-hide-alert').checked = rw.hideAlert;
    if (document.activeElement !== $('#rw-volume')) $('#rw-volume').value = rw.volume;
    renderList();
    // no rehacer el editor mientras se escribe en él
    if (!document.activeElement?.closest?.('#rw-editor')) renderEditor();
  }
  return { onMessage };
}
