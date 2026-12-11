// Panel: lanzamientos al avatar (canjes de puntos de canal → objetos que golpean al avatar).
import { AvatarView } from '/shared/renderer.js';
import { ThrowFx, throwImageUrl, splatUrl, handImageUrl } from '/shared/throws.js';
import { playSound } from '/shared/alert-sfx.js';
import { sourceKey, uid, THROW_IMAGES, THROW_SPLATS, THROW_SOUNDS, MAX_THROWS, normalizeThrowItem } from '/shared/defaults.js';

const IMAGE_LABELS = { pastel: 'Pastel', tomate: 'Tomate', huevo: 'Huevo', corazon: 'Corazón', estrella: 'Estrella', pelota: 'Pelota', zapato: 'Zapato', flor: 'Flor', chancla: 'Chancla', pescado: 'Pescado', almohada: 'Almohada', globo: 'Globo de agua', moneda: 'Moneda', 'bola-nieve': 'Bola de nieve', pizza: 'Pizza', pollo: 'Pollo de goma', rosa: 'Rosa', slime: 'Slime' };
const SPLAT_LABELS = { crema: 'Crema', tomate: 'Tomate', huevo: 'Huevo', estrellas: 'Estrellas', corazones: 'Corazones', mano: 'Huella de mano', agua: 'Agua', nieve: 'Nieve', slime: 'Slime' };
const HAND_LABELS = { pet: ['🤚', 'Acariciar'], punch: ['👊', 'Golpear'], slap: ['🖐️', 'Cachetada'] };
const HAND_FROM_LABELS = { sides: 'Izquierda o derecha (alterna)', left: 'Izquierda', right: 'Derecha' };
const itemThumb = i => (i.kind === 'hand' ? (String(i.image).startsWith('/uploads/') ? i.image : handImageUrl(i.hand)) : throwImageUrl(i.image));
const IMPACT_LABELS = { splat: 'Se aplasta (mancha)', stick: 'Se queda pegado', bounce: 'Rebota y cae' };
const REACTION_LABELS = { knock: 'Retroceso', shake: 'Temblor', squash: 'Aplastado', spin: 'Vuelta completa', pet: 'Contento (caricia)', none: 'Ninguna' };
const FROM_LABELS = { sides: 'Izquierda o derecha', left: 'Izquierda', right: 'Derecha', bottom: 'Abajo', top: 'Arriba (cae)', any: 'Cualquier borde' };
const SOUND_LABELS = {
  swish: 'Silbido', whoosh: 'Ráfaga de aire', splat: 'Plaf (pastel)', squish: 'Aplastón (tomate)', bonk: 'Bonk',
  boing: 'Boing', thud: 'Golpe seco', smack: 'Bofetada', punch: 'Puñetazo', pat: 'Palmadita', crack: 'Crack (huevo)', pop: 'Pop', sparkle: 'Brillo', coin: 'Moneda', none: 'Sin sonido'
};

export function createThrowsUi({ api, toast, run, esc, copy, uploadFile, debounce }) {
  const $ = s => document.querySelector(s);
  let throws = null, avatars = [], sel = localStorage.getItem('throwSel') || '', states = {};
  let pickTarget = null; // { item, field } para la subida de archivos

  // ---------------- vista previa ----------------
  const preview = new AvatarView($('#th-preview-avatar'));
  const soundHere = () => localStorage.getItem('throwPanelSound') !== '0';
  $('#th-panel-sound').checked = soundHere();
  $('#th-panel-sound').onchange = e => localStorage.setItem('throwPanelSound', e.target.checked ? '1' : '0');
  const fx = new ThrowFx({
    container: $('#th-preview'),
    targets: id => (preview.avatar?.id === id ? [preview] : []),
    sound: th => th.test && soundHere() // en directo los sonidos van por OBS: aquí solo se oyen las pruebas
  });
  let autoTarget = ''; // en «Automático», el avatar que está en pantalla ahora (lo dice el servidor)
  const target = () => avatars.find(a => a.id === (throws?.avatarId === 'auto' ? autoTarget : throws?.avatarId)) || avatars[0] || null;
  function renderPreview() {
    const a = target();
    if (a && preview.avatar !== a) { preview.setAvatar(a); preview.setState(states[sourceKey(a)] || {}); }
  }

  // ---------------- guardar ----------------
  // La respuesta no se aplica aquí: llega como «config» y se usa cuando no se está editando.
  const save = debounce(() => api('PUT', '/api/throws', throws).catch(e => toast(e.message, true)), 400);
  const cur = () => throws?.items.find(i => i.id === sel) || null;

  // ---------------- ajustes generales ----------------
  function renderGeneral() {
    $('#th-enabled').checked = throws.enabled;
    $('#th-hide-alert').checked = throws.hideAlert;
    if (document.activeElement !== $('#th-volume')) $('#th-volume').value = throws.volume;
    const t = target();
    const auto = throws.avatarId === 'auto' || !avatars.some(a => a.id === throws.avatarId);
    $('#th-avatar').innerHTML = avatars.length
      ? `<option value="auto" ${auto ? 'selected' : ''}>🎯 Automático${auto && t ? ` (ahora: ${esc(t.name)})` : ''}</option>`
        + avatars.map(a => `<option value="${esc(a.id)}" ${!auto && a.id === t?.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')
      : '<option value="">Crea un avatar primero</option>';
  }
  $('#th-enabled').onchange = e => { throws.enabled = e.target.checked; save(); };
  $('#th-hide-alert').onchange = e => { throws.hideAlert = e.target.checked; save(); };
  $('#th-volume').oninput = e => { throws.volume = Number(e.target.value); save(); };
  $('#th-avatar').onchange = e => { throws.avatarId = e.target.value; save(); renderPreview(); renderEditor(); };

  // ---------------- lista ----------------
  function renderList() {
    $('#th-list').innerHTML = throws.items.length ? throws.items.map(i => `
      <div class="th ${i.id === sel ? 'sel' : ''} ${i.enabled ? '' : 'off'}" data-id="${esc(i.id)}">
        <img src="${esc(itemThumb(i))}" alt="">
        <div class="meta"><div><b>${esc(i.name)}</b> ${i.count > 1 ? `<span class="badge">×${i.count}</span>` : ''}</div>
          <div class="small muted">${i.reward ? `Canje: «${esc(i.reward)}»` : 'Sin recompensa (solo prueba o Stream Deck)'}</div></div>
        <button class="btn sm" data-test="${esc(i.id)}" title="Lanzar ahora (también sale en OBS)">🎯 Probar</button>
      </div>`).join('') : '<p class="small muted">No hay lanzamientos. Crea uno con «+ Nuevo».</p>';
  }
  $('#th-list').addEventListener('click', run(async e => {
    const t = e.target.closest('[data-test]');
    if (t) { await test(throws.items.find(i => i.id === t.dataset.test)); return; }
    const row = e.target.closest('.th');
    if (!row) return;
    sel = row.dataset.id;
    localStorage.setItem('throwSel', sel);
    renderList();
    renderEditor();
  }));
  const addItem = kind => () => {
    if (throws.items.length >= MAX_THROWS) { toast(`Máximo ${MAX_THROWS} lanzamientos.`, true); return; }
    const it = kind === 'hand'
      ? normalizeThrowItem({ id: uid(), name: 'Caricia', reward: '', kind: 'hand', hand: 'pet', count: 3, gapMs: 420, size: 42, from: 'sides', reaction: 'pet', launchSound: 'none', hitSound: 'pat', impact: 'stick', splat: '' })
      : normalizeThrowItem({ id: uid(), name: `Lanzamiento ${throws.items.length + 1}`, reward: '' });
    throws.items.push(it);
    sel = it.id;
    save();
    renderList();
    renderEditor();
  };
  $('#th-add').onclick = addItem('throw');
  $('#th-add-hand').onclick = addItem('hand');

  // Valores típicos al cambiar la acción de la mano (sonido, reacción, cantidad, marca).
  const HAND_PRESETS = {
    pet: { count: 3, gapMs: 420, reaction: 'pet', strength: 1, launchSound: 'none', hitSound: 'pat', impact: 'stick', splat: '', size: 42 },
    punch: { count: 1, gapMs: 620, reaction: 'knock', strength: 1.4, launchSound: 'swish', hitSound: 'punch', impact: 'stick', splat: '', size: 40 },
    slap: { count: 1, gapMs: 750, reaction: 'knock', strength: 1.8, launchSound: 'whoosh', hitSound: 'smack', impact: 'splat', splat: 'mano', size: 48 }
  };

  async function test(item) {
    if (!item) return;
    if (!avatars.length) throw new Error('Crea un avatar primero.');
    save.flush();
    await api('POST', '/api/throws/test', { item, user: 'Tú' });
  }

  // ---------------- editor ----------------
  const opts = (labels, v) => Object.entries(labels).map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const soundRow = (field, v) => {
    const custom = !THROW_SOUNDS.includes(v);
    return `<div class="th-sound">
      <select data-f="${field}">${opts({ ...SOUND_LABELS, ...(custom ? { [v]: 'Archivo propio' } : {}) }, v)}</select>
      <button class="btn sm" data-upsound="${field}">Subir audio</button>
      <button class="btn sm" data-play="${field}" title="Escuchar">🔊</button></div>`;
  };
  function renderEditor() {
    const box = $('#th-editor');
    const it = cur();
    box.hidden = !it;
    if (!it) return;
    const exprs = target()?.expressions || [];
    const hasExpr = !it.expression || exprs.some(e => e.name.trim().toLowerCase() === it.expression.trim().toLowerCase());
    const customImg = !THROW_IMAGES.includes(it.image), customSplat = it.splat && !THROW_SPLATS.includes(it.splat);
    const triggerUrl = `${location.origin}/api/trigger/throw/${it.id}?user=Nombre`;
    const hand = it.kind === 'hand';
    const kindRow = `<div class="th-kind">
        <button data-kind="throw" class="${hand ? '' : 'on'}">🥧 Lanzar un objeto</button>
        <button data-kind="hand" class="${hand ? 'on' : ''}">🤚 Una mano</button></div>`;
    if (hand) {
      box.innerHTML = `
      <div class="row gap"><h3 class="grow">${esc(it.name)}</h3><label class="check"><input type="checkbox" data-f="enabled" ${it.enabled ? 'checked' : ''}> Activado</label></div>
      ${kindRow}
      <div class="form-grid">
        <label>Nombre<input type="text" data-f="name" maxlength="40" value="${esc(it.name)}"></label>
        <label>Recompensa de puntos (nombre exacto)<input type="text" data-f="reward" maxlength="45" value="${esc(it.reward)}" placeholder="p. ej. Dar una cachetada"></label>
      </div>
      <div class="row gap mt"><label class="check"><input type="checkbox" data-f="platforms.twitch" ${it.platforms.twitch ? 'checked' : ''}> Twitch</label><label class="check"><input type="checkbox" data-f="platforms.kick" ${it.platforms.kick ? 'checked' : ''}> Kick</label></div>

      <h4>Qué hace la mano</h4>
      <div class="th-hands">${Object.entries(HAND_LABELS).map(([k, [ic, l]]) => `<button data-hand="${k}" class="${it.hand === k ? 'on' : ''}"><img src="${handImageUrl(k)}" alt=""><span>${ic} ${l}</span></button>`).join('')}</div>
      <div class="form-grid mt">
        <label>Cuántas veces seguidas<input type="number" data-f="count" min="1" max="50" value="${it.count}"></label>
        <label>Tiempo entre ${it.hand === 'pet' ? 'caricias' : 'golpes'} (ms)<input type="number" data-f="gapMs" min="40" max="2000" step="20" value="${it.gapMs}"></label>
        ${it.hand === 'pet' ? '' : `<label>Desde dónde<select data-f="from">${opts(HAND_FROM_LABELS, ['left', 'right'].includes(it.from) ? it.from : 'sides')}</select></label>`}
        <label>Tamaño de la mano (${Math.round(it.size)}% del avatar)<input type="range" data-f="size" min="15" max="100" step="1" value="${it.size}"></label>
      </div>
      <label class="check mt"><input type="checkbox" data-f="showName" ${it.showName ? 'checked' : ''}> Mostrar quién lo hace</label>
      ${it.hand === 'pet' ? '' : `<div class="muted small mt">Marca en la cara</div><div class="th-pick">
        <button data-splat="" class="${it.impact !== 'splat' || !it.splat ? 'on' : ''}">Ninguna</button>
        ${['mano', 'estrellas', 'corazones'].map(k => `<button data-splat="${k}" class="${it.impact === 'splat' && it.splat === k ? 'on' : ''}" title="${SPLAT_LABELS[k]}"><img src="${splatUrl(k)}" alt=""></button>`).join('')}
        <button data-upimg="splat" title="Subir una marca propia">＋ Subir</button></div>
        <label class="mt" style="max-width:260px">Cuánto dura la marca (s)<input type="number" data-f="stickSec" min="0.5" max="30" step="0.5" value="${it.stickSec}"></label>`}
      <details class="mt"><summary class="small">Usar una imagen propia para la mano</summary>
        <p class="small muted">PNG con fondo transparente y los dedos (o los nudillos) apuntando <b>a la derecha</b>.</p>
        <div class="row gap">${String(it.image).startsWith('/uploads/') ? `<img src="${esc(it.image)}" alt="" style="height:48px">` : ''}
          <button class="btn sm" data-upimg="image">Subir imagen</button>
          ${String(it.image).startsWith('/uploads/') ? '<button class="btn sm ghost" data-act="hand-default">Volver a la mano incluida</button>' : ''}</div>
      </details>

      <h4>Reacción del avatar</h4>
      <div class="form-grid">
        <label>Movimiento<select data-f="reaction">${opts(REACTION_LABELS, it.reaction)}</select></label>
        <label>Fuerza<input type="range" data-f="strength" min="0.1" max="3" step="0.1" value="${it.strength}"></label>
        <label>Cara al recibirlo<select data-f="expression">
          <option value="">La de siempre</option>
          ${exprs.map(e => `<option value="${esc(e.name)}" ${e.name.trim().toLowerCase() === it.expression.trim().toLowerCase() ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}
          ${hasExpr ? '' : `<option value="${esc(it.expression)}" selected>${esc(it.expression)} (este avatar no la tiene)</option>`}
        </select></label>
        <label>Durante (ms)<input type="number" data-f="expressionMs" min="200" max="10000" step="100" value="${it.expressionMs}"></label>
      </div>
      ${exprs.length ? '' : `<p class="small muted">Para cambiar la cara, crea una expresión en el avatar (por ejemplo «${it.hand === 'pet' ? 'Feliz' : 'Dolor'}»).</p>`}

      <h4>Sonido</h4>
      <div class="form-grid">
        <label>Al aparecer${soundRow('launchSound', it.launchSound)}</label>
        <label>Al tocar al avatar${soundRow('hitSound', it.hitSound)}</label>
        <label>Volumen<input type="range" data-f="volume" min="0" max="1" step="0.05" value="${it.volume}"></label>
        <label>Enfriamiento (s)<input type="number" data-f="cooldownSec" min="0" max="3600" value="${it.cooldownSec}" title="Tiempo mínimo entre dos canjes"></label>
      </div>

      <h4>Stream Deck / atajos</h4>
      <div class="row gap"><input type="text" readonly class="mono grow" value="${esc(triggerUrl)}"><button class="btn sm" data-copy="${esc(triggerUrl)}">Copiar</button></div>

      <div class="row gap mt">
        <button class="btn primary" data-act="test">🎯 Probar</button>
        <span class="grow"></span>
        <button class="btn ghost" data-act="dup">Duplicar</button>
        <button class="btn ghost danger" data-act="del">Eliminar</button>
      </div>`;
      return;
    }
    box.innerHTML = `
      <div class="row gap"><h3 class="grow">${esc(it.name)}</h3><label class="check"><input type="checkbox" data-f="enabled" ${it.enabled ? 'checked' : ''}> Activado</label></div>
      <div class="form-grid">
        <label>Nombre<input type="text" data-f="name" maxlength="40" value="${esc(it.name)}"></label>
        <label>Recompensa de puntos (nombre exacto)<input type="text" data-f="reward" maxlength="45" value="${esc(it.reward)}" placeholder="p. ej. Lanzar un pastel"></label>
      </div>
      <div class="row gap mt"><label class="check"><input type="checkbox" data-f="platforms.twitch" ${it.platforms.twitch ? 'checked' : ''}> Twitch</label><label class="check"><input type="checkbox" data-f="platforms.kick" ${it.platforms.kick ? 'checked' : ''}> Kick</label></div>
      ${kindRow}

      <h4>Qué se lanza</h4>
      <div class="th-pick">${THROW_IMAGES.map(k => `<button data-img="${k}" class="${it.image === k ? 'on' : ''}" title="${IMAGE_LABELS[k]}"><img src="/throws/${k}.svg" alt=""></button>`).join('')}
        ${customImg ? `<button class="on" title="Imagen propia"><img src="${esc(it.image)}" alt=""></button>` : ''}
        <button data-upimg="image" title="Subir una imagen propia (PNG, GIF, WEBP)">＋ Subir</button></div>

      <h4>Al llegar</h4>
      <div class="form-grid">
        <label>Qué hace el objeto<select data-f="impact" data-rerender>${opts(IMPACT_LABELS, it.impact)}</select></label>
        <label>Cuánto dura en el avatar (s)<input type="number" data-f="stickSec" min="0.5" max="30" step="0.5" value="${it.stickSec}"></label>
      </div>
      ${it.impact === 'splat' ? `<div class="muted small mt">Mancha</div><div class="th-pick">
        <button data-splat="" class="${!it.splat ? 'on' : ''}">Ninguna</button>
        ${THROW_SPLATS.map(k => `<button data-splat="${k}" class="${it.splat === k ? 'on' : ''}" title="${SPLAT_LABELS[k]}"><img src="${splatUrl(k)}" alt=""></button>`).join('')}
        ${customSplat ? `<button class="on" title="Mancha propia"><img src="${esc(it.splat)}" alt=""></button>` : ''}
        <button data-upimg="splat" title="Subir una mancha propia">＋ Subir</button></div>` : ''}

      <h4>Lanzamiento</h4>
      <div class="form-grid">
        <label>Cantidad (más de 1 = ráfaga)<input type="number" data-f="count" min="1" max="50" value="${it.count}"></label>
        <label>Tiempo entre lanzamientos (ms)<input type="number" data-f="gapMs" min="40" max="2000" step="20" value="${it.gapMs}"></label>
        <label>Desde dónde<select data-f="from">${opts(FROM_LABELS, it.from)}</select></label>
        <label>Tamaño (${Math.round(it.size)}% del avatar)<input type="range" data-f="size" min="5" max="100" step="1" value="${it.size}"></label>
      </div>
      <div class="row gap mt"><label class="check"><input type="checkbox" data-f="spin" ${it.spin ? 'checked' : ''}> Gira en el aire</label><label class="check"><input type="checkbox" data-f="showName" ${it.showName ? 'checked' : ''}> Mostrar quién lo lanza</label></div>

      <h4>Reacción del avatar</h4>
      <div class="form-grid">
        <label>Movimiento<select data-f="reaction">${opts(REACTION_LABELS, it.reaction)}</select></label>
        <label>Fuerza<input type="range" data-f="strength" min="0.1" max="3" step="0.1" value="${it.strength}"></label>
        <label>Cara al recibir el golpe<select data-f="expression">
          <option value="">La de siempre</option>
          ${exprs.map(e => `<option value="${esc(e.name)}" ${e.name.trim().toLowerCase() === it.expression.trim().toLowerCase() ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}
          ${hasExpr ? '' : `<option value="${esc(it.expression)}" selected>${esc(it.expression)} (este avatar no la tiene)</option>`}
        </select></label>
        <label>Durante (ms)<input type="number" data-f="expressionMs" min="200" max="10000" step="100" value="${it.expressionMs}"></label>
      </div>
      ${exprs.length ? '' : '<p class="small muted">Para cambiar la cara al recibir el golpe, crea una expresión en el avatar (por ejemplo «Dolor»).</p>'}

      <h4>Sonido</h4>
      <div class="form-grid">
        <label>Al lanzar${soundRow('launchSound', it.launchSound)}</label>
        <label>Al golpear${soundRow('hitSound', it.hitSound)}</label>
        <label>Volumen<input type="range" data-f="volume" min="0" max="1" step="0.05" value="${it.volume}"></label>
        <label>Enfriamiento (s)<input type="number" data-f="cooldownSec" min="0" max="3600" value="${it.cooldownSec}" title="Tiempo mínimo entre dos canjes de este lanzamiento"></label>
      </div>

      <h4>Stream Deck / atajos</h4>
      <div class="row gap"><input type="text" readonly class="mono grow" value="${esc(triggerUrl)}"><button class="btn sm" data-copy="${esc(triggerUrl)}">Copiar</button></div>

      <div class="row gap mt">
        <button class="btn primary" data-act="test">🎯 Probar</button>
        <span class="grow"></span>
        <button class="btn ghost" data-act="dup">Duplicar</button>
        <button class="btn ghost danger" data-act="del">Eliminar</button>
      </div>`;
  }

  const setPath = (o, p, v) => { const ks = p.split('.'), last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };
  function onField(e) {
    const el = e.target.closest('[data-f]');
    const it = cur();
    if (!el || !it) return;
    const v = el.type === 'checkbox' ? el.checked : el.type === 'number' || el.type === 'range' ? Number(el.value) : el.value;
    if (typeof v === 'number' && !Number.isFinite(v)) return;
    setPath(it, el.dataset.f, v);
    if (el.dataset.f === 'size') el.parentElement.firstChild.textContent = it.kind === 'hand' ? `Tamaño de la mano (${Math.round(v)}% del avatar)` : `Tamaño (${Math.round(v)}% del avatar)`;
    save();
    if (['name', 'reward', 'enabled', 'count', 'image'].includes(el.dataset.f)) renderList();
    if ('rerender' in el.dataset) renderEditor();
  }
  $('#th-editor').addEventListener('input', e => { if (e.target.type !== 'checkbox' && e.target.tagName !== 'SELECT') onField(e); });
  $('#th-editor').addEventListener('change', e => {
    if (e.target.type === 'checkbox' || e.target.tagName === 'SELECT') onField(e);
    else if (e.target.type === 'number') {
      // Al salir del campo se ajusta al rango permitido.
      const el = e.target, v = Number(el.value);
      el.value = String(Math.min(Number(el.max), Math.max(Number(el.min), Number.isFinite(v) ? v : Number(el.min))));
      onField(e);
    }
  });
  $('#th-editor').addEventListener('click', run(async e => {
    const it = cur();
    const b = e.target.closest('button');
    if (!it || !b) return;
    if (b.dataset.img) { it.image = b.dataset.img; save(); renderList(); renderEditor(); }
    else if (b.dataset.kind) {
      if (it.kind === b.dataset.kind) return;
      it.kind = b.dataset.kind;
      if (it.kind === 'hand') Object.assign(it, HAND_PRESETS[it.hand] || HAND_PRESETS.pet, { from: 'sides', image: 'pastel' });
      else Object.assign(it, { reaction: it.reaction === 'pet' ? 'knock' : it.reaction, launchSound: 'swish', hitSound: 'splat', impact: 'splat', splat: 'crema', size: 30 });
      save(); renderList(); renderEditor();
    } else if (b.dataset.hand) {
      if (it.hand === b.dataset.hand) return;
      const was = HAND_LABELS[it.hand][1];
      it.hand = b.dataset.hand;
      Object.assign(it, HAND_PRESETS[it.hand]);
      if (!it.name || it.name === was || ['Caricia', 'Golpe', 'Cachetada'].includes(it.name)) it.name = { pet: 'Caricia', punch: 'Golpe', slap: 'Cachetada' }[it.hand];
      save(); renderList(); renderEditor();
    } else if (b.dataset.act === 'hand-default') { it.image = 'pastel'; save(); renderList(); renderEditor(); }
    else if (b.dataset.splat != null) {
      if (it.kind === 'hand') { it.impact = b.dataset.splat ? 'splat' : 'stick'; it.splat = b.dataset.splat; }
      else it.splat = b.dataset.splat;
      save(); renderEditor();
    }
    else if (b.dataset.upimg) { pickTarget = { id: it.id, field: b.dataset.upimg }; $('#th-file').click(); }
    else if (b.dataset.upsound) { pickTarget = { id: it.id, field: b.dataset.upsound }; $('#th-sound-file').click(); }
    else if (b.dataset.play) playSound(it[b.dataset.play], it.volume * throws.volume);
    else if (b.dataset.copy) copy(b.dataset.copy);
    else if (b.dataset.act === 'test') await test(it);
    else if (b.dataset.act === 'dup') {
      if (throws.items.length >= MAX_THROWS) throw new Error(`Máximo ${MAX_THROWS} lanzamientos.`);
      const copyIt = { ...structuredClone(it), id: uid(), name: `${it.name} (copia)`.slice(0, 40), reward: '' };
      throws.items.splice(throws.items.indexOf(it) + 1, 0, copyIt);
      sel = copyIt.id;
      save(); renderList(); renderEditor();
    } else if (b.dataset.act === 'del') {
      if (!confirm(`¿Eliminar «${it.name}»?`)) return;
      throws.items = throws.items.filter(x => x !== it);
      sel = throws.items[0]?.id || '';
      save(); renderList(); renderEditor();
    }
  }));
  for (const [input, kind] of [['#th-file', 'image'], ['#th-sound-file', 'sound']]) {
    $(input).addEventListener('change', run(async e => {
      const f = e.target.files[0];
      e.target.value = '';
      const it = throws.items.find(i => i.id === pickTarget?.id);
      if (!f || !it) return;
      const url = await uploadFile(f);
      it[pickTarget.field] = url;
      save(); renderList(); renderEditor();
      toast(kind === 'image' ? 'Imagen subida' : 'Sonido subido');
    }));
  }

  // ---------------- mensajes del servidor ----------------
  function onConfig(c) {
    avatars = c.avatars || [];
    // Mientras se edita, lo local manda (el servidor devuelve lo mismo ya guardado).
    const editing = save.pending() || $('#th-editor').contains(document.activeElement);
    if (!throws || !editing) throws = structuredClone(c.throws);
    if (!throws.items.some(i => i.id === sel)) sel = throws.items[0]?.id || '';
    renderPreview();
    renderGeneral();
    renderList();
    if (!editing) renderEditor();
  }

  function onMessage(msg) {
    switch (msg.type) {
      case 'snapshot':
        if (msg.mode === 'cloud' || !msg.config.throws) return;
        states = msg.states || {};
        autoTarget = msg.throwTarget || '';
        onConfig(msg.config);
        break;
      case 'throwTarget':
        autoTarget = msg.avatarId || '';
        if (throws) { renderGeneral(); renderPreview(); }
        break;
      case 'config': if (msg.config.throws) onConfig(msg.config); break;
      case 'state': {
        states[msg.source] = msg;
        if (preview.avatar && sourceKey(preview.avatar) === msg.source) preview.setState(msg);
        break;
      }
      case 'throw': fx.play(msg.throw); break;
    }
  }
  return { onMessage };
}
