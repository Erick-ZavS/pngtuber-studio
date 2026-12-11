// Panel: editor de alertas, historial y conexiones con Twitch y Kick (solo versión local).
import {
  ALERT_TYPES, ALERT_ANIMS, ALERT_SOUNDS, ALERT_FONTS, ALERT_CANVAS, ALERT_THEMES, ALERT_EFFECTS, ALERT_TEXT_ANIMS, ALERT_ICONS,
  MAX_VARIANTS, defaultAlertType, sampleAlert, sampleAmount
} from '/shared/defaults.js';
import { AlertPlayer, buildAlert, fitText, iconSvg, iconName, playSound, playMusic, PLATFORM, alertTypeLabel } from '/shared/alert-view.js';

const $ = s => document.querySelector(s);
const W = ALERT_CANVAS.width, H = ALERT_CANVAS.height;

const ANIM_LABELS = {
  'from-right': 'Desde la derecha', 'from-left': 'Desde la izquierda', rise: 'Subir suave', drop: 'Bajar suave',
  soft: 'Aparición suave', blur: 'Desenfoque', pop: 'Pop', zoom: 'Zoom (impacto)', slam: 'Golpe (gigante → normal)', flip: 'Voltear', bounce: 'Rebote', none: 'Ninguna'
};
const SOUND_LABELS = {
  legendary: '👑 Legendario', supernova: '🌟 Supernova', epic: '💥 Épico (explosión + fanfarria)', tada: '🎺 Ta-dá', cash: '💰 Caja registradora', coins: '🪙 Cascada de monedas',
  levelup: '⬆️ Subir de nivel', magic: '✨ Magia', bell: '🔔 Campanas', airhorn: '📯 Bocina', boom: '💣 Explosión', rocket: '🚀 Cohete',
  chime: 'Campanita', pop: 'Pop', coin: 'Moneda', fanfare: 'Fanfarria', whoosh: 'Whoosh', sparkle: 'Brillo', none: 'Sin sonido'
};
const LAYOUTS = { left: 'Icono / GIF a la izquierda', top: 'Icono / GIF arriba', image: 'Solo GIF (texto encima)', text: 'Solo texto' };
const THEME_LABELS = { glass: 'Cristal', banner: 'Banda compacta', neon: 'Neón', minimal: 'Mínimo (sin fondo)', classic: 'Clásico' };
const EFFECT_LABELS = {
  none: 'Ninguno', sparkles: 'Destellos', confetti: 'Confeti', coins: 'Lluvia de monedas', hearts: 'Corazones',
  fireworks: 'Fuegos artificiales', explosion: 'Explosión (toda la pantalla)', mega: '🔥 Mega explosión', supernova: '🌟 Supernova (3 explosiones + rayos)', legendary: '👑 Legendario (todo + arcoíris)'
};
const TEXT_LABELS = { rise: 'Líneas que suben', letters: 'Letra a letra', wave: 'Letra a letra + ola', none: 'Sin animación' };
const ICON_LABELS = {
  auto: 'Automático', heart: 'Corazón', star: 'Estrella', gift: 'Regalo', coin: 'Moneda (gira)', gem: 'Diamante',
  rocket: 'Cohete', crown: 'Corona', sparkle: 'Destello', trophy: 'Trofeo', sword: 'Espada', skull: 'Calavera'
};
const VARS = ['user', 'amount', 'currency', 'message', 'reward', 'tier', 'platform'];
const MEDIA_ACCEPT = 'image/png,image/gif,image/webp,image/jpeg,image/apng,image/avif,video/webm,video/mp4';
const isVideo = url => /\.(webm|mp4)(\?|#|$)/i.test(url);

export function createAlertsUi({ api, toast, run, esc, copy, uploadFile, debounce, obsConnected }) {
  let config = null;      // configuración completa (pública) del servidor
  let draft = null;       // copia editable de config.alerts
  let sel = localStorage.getItem('alertType') || 'follow';
  const varSel = {};      // variante elegida de cada tipo
  let paused = false;
  let history = [];
  let scale = 0.5;
  let lastField = null;   // último campo de texto enfocado (para insertar variables)

  const wrap = $('#al-canvas-wrap');
  const editorStage = $('#al-editor');
  const liveStage = $('#al-live');
  const soundInPanel = () => localStorage.getItem('alertPanelSound') === '1';
  const player = new AlertPlayer(liveStage, {
    getConfig: () => draft,
    sound: soundInPanel,
    onChange: playing => wrap.classList.toggle('playing', playing)
  });

  const vIndex = key => Math.min(varSel[key] || 0, draft.types[key].variants.length - 1);
  const curVar = key => draft.types[key].variants[vIndex(key)];
  const sampleFor = (key, i) => sampleAlert(key, undefined, sampleAmount(key, draft.types[key], i));

  // ---------------- guardar ----------------
  let lastSave = Promise.resolve();
  const save = debounce(() => {
    lastSave = api('PUT', '/api/alerts', draft).catch(e => toast(e.message, true));
  }, 350);
  const changed = ({ canvas = true, types = false } = {}) => {
    if (canvas) renderCanvas();
    if (types) renderTypes();
    save();
  };

  // ---------------- lienzo ----------------
  function fit() {
    const w = wrap.clientWidth;
    if (!w) return;
    scale = w / W;
    for (const st of [editorStage, liveStage]) st.style.transform = `scale(${scale})`;
  }
  new ResizeObserver(fit).observe(wrap);

  function renderCanvas() {
    if (!draft) return;
    editorStage.innerHTML = '';
    for (const def of ALERT_TYPES) {
      // Las alertas de juegos solo se ven en el lienzo cuando se están editando (no tapan las demás).
      if (def.game && def.key !== sel) continue;
      const t = draft.types[def.key];
      const i = def.key === sel ? vIndex(def.key) : 0;
      const v = t.variants[i];
      const slot = document.createElement('div');
      slot.className = 'al-slot' + (def.key === sel ? ' sel' : '') + (t.enabled ? '' : ' off');
      slot.dataset.type = def.key;
      place(slot, v);
      const preview = buildAlert(v, sampleFor(def.key, i));
      slot.appendChild(preview);
      const name = document.createElement('span');
      name.className = 'al-name';
      name.textContent = def.label + (i > 0 ? ` · desde ${v.from}` : '');
      slot.appendChild(name);
      const handle = document.createElement('div');
      handle.className = 'al-resize';
      slot.appendChild(handle);
      editorStage.appendChild(slot);
      fitText(preview);
      slot.addEventListener('pointerdown', e => startDrag(e, def.key, slot, e.target === handle));
    }
    // El seleccionado encima de los demás
    const s = editorStage.querySelector('.al-slot.sel');
    if (s) editorStage.appendChild(s);
  }

  function place(el, v) {
    Object.assign(el.style, { left: `${v.x}px`, top: `${v.y}px`, width: `${v.w}px`, height: `${v.h}px` });
  }

  const SNAP = 14;
  function snap(val, size, max) {
    for (const target of [0, (max - size) / 2, max - size]) if (Math.abs(val - target) < SNAP) return Math.round(target);
    return Math.round(val);
  }

  function startDrag(e, key, slot, resizing) {
    e.preventDefault();
    if (sel !== key) { select(key); slot = editorStage.querySelector(`.al-slot[data-type="${key}"]`); }
    const v = curVar(key);
    const start = { x: e.clientX, y: e.clientY, tx: v.x, ty: v.y, tw: v.w, th: v.h };
    try { slot.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado */ }
    let moved = false;
    slot.onpointermove = ev => {
      const dx = (ev.clientX - start.x) / scale, dy = (ev.clientY - start.y) / scale;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
      moved = true;
      if (resizing) {
        v.w = Math.round(Math.max(80, Math.min(W, start.tw + dx)));
        v.h = Math.round(Math.max(60, Math.min(H, start.th + dy)));
      } else {
        v.x = ev.altKey ? Math.round(start.tx + dx) : snap(start.tx + dx, v.w, W);
        v.y = ev.altKey ? Math.round(start.ty + dy) : snap(start.ty + dy, v.h, H);
      }
      place(slot, v);
      fillPos();
    };
    slot.onpointerup = () => {
      slot.onpointermove = slot.onpointerup = null;
      if (moved) changed();
    };
  }

  // ---------------- lista de tipos ----------------
  function renderTypes() {
    $('#al-types').innerHTML = ALERT_TYPES.map(def => {
      const t = draft.types[def.key];
      const v = t.variants[0];
      const n = t.variants.length;
      return `<button class="al-type ${def.key === sel ? 'sel' : ''} ${t.enabled ? '' : 'off'}" data-type="${def.key}">
        ${iconSvg(iconName(v, { type: def.key, platform: 'kick' }), v.style.accent, v.style.accent2, 'kick')}<b>${esc(def.label)}</b>
        <span class="plats">${n > 1 ? `${n} variantes` : def.platforms.map(p => PLATFORM[p].label).join(' · ')}</span></button>`;
    }).join('');
  }
  $('#al-types').addEventListener('click', e => {
    const b = e.target.closest('.al-type');
    if (b) select(b.dataset.type);
  });

  function select(key, variant) {
    sel = key;
    if (variant !== undefined) varSel[key] = variant;
    localStorage.setItem('alertType', key);
    renderTypes();
    renderCanvas();
    renderForm();
  }

  // ---------------- formulario del tipo seleccionado ----------------
  const opt = (map, cur) => Object.entries(map).map(([v, l]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const labels = (list, map) => Object.fromEntries(list.map(k => [k, map[k] || k]));

  function variantChips(def, t, vi) {
    if (!def.amount) return '';
    const chips = t.variants.map((v, i) => `<button class="al-var ${i === vi ? 'sel' : ''}" data-var="${i}" title="${esc(v.name || '')}">
      ${i === 0 ? 'Base' : `Desde ${v.from.toLocaleString('es')}`}${v.effect !== 'none' ? ' ✨' : ''}</button>`).join('');
    const add = t.variants.length < MAX_VARIANTS ? '<button class="al-var add" id="al-var-add" title="Otra variante para cantidades mayores">+ Variante</button>' : '';
    return `<div class="al-vars">${chips}${add}</div>
      <p class="muted small" style="margin:0">Cada variante se usa desde su cantidad hasta la siguiente. Así 1 KICK puede ser un aviso pequeño y 1000 una explosión.</p>`;
  }

  function renderForm() {
    const def = ALERT_TYPES.find(d => d.key === sel);
    const t = draft.types[sel];
    const vi = vIndex(sel);
    const v = t.variants[vi];
    const st = v.style;
    const custom = !ALERT_SOUNDS.includes(v.sound);
    const box = $('#al-type-editor');
    const media = v.image
      ? (isVideo(v.image) ? `<video src="${esc(v.image)}" muted autoplay loop playsinline class="al-thumb"></video>` : `<img src="${esc(v.image)}" alt="" class="al-thumb">`)
      : '';
    box.innerHTML = `
      <div class="al-form">
        <div class="row gap" style="align-items:center">
          <h3 class="grow" style="margin:0">${esc(def.label)}</h3>
          <label class="check"><input type="checkbox" data-t="enabled" ${t.enabled ? 'checked' : ''}> Activada</label>
        </div>
        <div class="row gap wrap">
          ${def.platforms.map(p => `<label class="check"><input type="checkbox" data-plat="${p}" ${t.platforms[p] ? 'checked' : ''}> ${PLATFORM[p].label}</label>`).join('')}
          ${def.amount ? `<label class="inline">Ignorar menos de <input type="number" data-t="minAmount" min="0" value="${t.minAmount}" style="width:80px"> ${esc(def.amount)}</label>` : ''}
        </div>
        ${variantChips(def, t, vi)}
        ${vi > 0 ? `<div class="row gap" style="align-items:end">
          <label style="width:130px">Desde (${esc(def.amount)})<input type="number" data-k="from" min="1" value="${v.from}"></label>
          <label class="grow">Nombre (opcional)<input type="text" data-k="name" value="${esc(v.name)}" maxlength="40"></label>
          <button class="btn sm ghost danger" id="al-var-del" title="Borrar esta variante">Borrar</button>
        </div>` : ''}
        <div class="row gap wrap" style="align-items:center">
          ${def.platforms.length > 1 ? `<select id="al-test-platform">${def.platforms.map(p => `<option value="${p}">${PLATFORM[p].label}</option>`).join('')}</select>` : ''}
          <button class="btn primary sm" id="al-test">▶ Probar${def.amount ? ` (${sampleAmount(sel, t, vi).toLocaleString('es')})` : ''}</button>
          <span class="muted small">se ve aquí y en OBS</span>
        </div>

        <h4>Posición y tamaño</h4>
        <div class="row gap" style="align-items:center">
          <div class="pos-grid" id="al-pos">${[0, 1, 2].map(r => [0, 1, 2].map(c => `<button data-r="${r}" data-c="${c}" title="Colocar"></button>`).join('')).join('')}</div>
          <div class="four grow">
            <label>X<input type="number" data-pos="x"></label><label>Y<input type="number" data-pos="y"></label>
            <label>Ancho<input type="number" data-pos="w"></label><label>Alto<input type="number" data-pos="h"></label>
          </div>
        </div>

        <h4>Texto</h4>
        <label>Título<input type="text" data-k="title" value="${esc(v.title)}" maxlength="200"></label>
        <label>Mensaje<input type="text" data-k="message" value="${esc(v.message)}" maxlength="300"></label>
        <div class="vars">Variables (clic para insertar): ${VARS.map(x => `<code data-insert="${x}">{${x}}</code>`).join(' ')}</div>

        <h4>Icono, GIF o vídeo</h4>
        <div class="two">
          <label>Diseño<select data-k="layout">${opt(LAYOUTS, v.layout)}</select></label>
          <label>Icono animado<select data-k="icon" ${v.image ? 'disabled title="Se usa tu GIF"' : ''}>${opt(labels(ALERT_ICONS, ICON_LABELS), v.icon)}</select></label>
        </div>
        <div class="row gap" style="align-items:center">
          <div class="al-img-slot">${media}</div>
          <button class="btn sm" id="al-img-up">${v.image ? 'Cambiar' : 'Subir GIF / imagen / vídeo'}</button>
          ${v.image ? '<button class="btn sm ghost danger" id="al-img-clear">Quitar</button>' : ''}
          <input type="file" id="al-img-file" accept="${MEDIA_ACCEPT}" hidden>
        </div>
        <p class="muted small" style="margin:0">GIF, PNG, WebP animado o vídeo WebM/MP4 (los WebM pueden tener fondo transparente). Empieza desde el principio en cada alerta.</p>

        <h4>Estilo</h4>
        <div class="two">
          <label>Tema<select data-s="theme">${opt(labels(ALERT_THEMES, THEME_LABELS), st.theme)}</select></label>
          <label>Fuente<select data-s="font">${opt(Object.fromEntries(ALERT_FONTS.map(f => [f, f])), st.font)}</select></label>
          <label>Tamaño del título<input type="number" data-s="titleSize" min="10" max="160" value="${st.titleSize}"></label>
          <label>Tamaño del mensaje<input type="number" data-s="messageSize" min="8" max="120" value="${st.messageSize}"></label>
          <label>Alineación<select data-s="align">${opt({ left: 'Izquierda', center: 'Centro', right: 'Derecha' }, st.align)}</select></label>
          <label>Animación del texto<select data-k="textAnim">${opt(labels(ALERT_TEXT_ANIMS, TEXT_LABELS), v.textAnim)}</select></label>
        </div>
        <div class="row gap wrap">
          <label class="inline">Texto <input type="color" data-s="color" value="${st.color}"></label>
          <label class="inline">Color 1 <input type="color" data-s="accent" value="${st.accent}"></label>
          <label class="inline">Color 2 <input type="color" data-s="accent2" value="${st.accent2}"></label>
          <label class="inline">Fondo <input type="color" data-s="bg" value="${st.bg}"></label>
        </div>
        <div class="row gap wrap">
          <label class="check"><input type="checkbox" data-s="shadow" ${st.shadow ? 'checked' : ''}> Sombra y brillo</label>
          <label class="check"><input type="checkbox" data-s="progress" ${st.progress ? 'checked' : ''}> Barra de tiempo</label>
          <label class="check" title="Círculo de luz de color detrás del icono"><input type="checkbox" data-s="halo" ${st.halo ? 'checked' : ''}> Brillo detrás del icono</label>
        </div>
        <div class="two">
          <label>Opacidad del fondo<input type="range" data-s="bgOpacity" min="0" max="1" step="0.05" value="${st.bgOpacity}"></label>
          <label>Bordes redondeados<input type="range" data-s="radius" min="0" max="120" step="1" value="${st.radius}"></label>
        </div>

        <h4>Animación y efectos</h4>
        <div class="two">
          <label>Entrada<select data-k="animIn">${opt(labels(ALERT_ANIMS, ANIM_LABELS), v.animIn)}</select></label>
          <label>Salida<select data-k="animOut">${opt(labels(ALERT_ANIMS, ANIM_LABELS), v.animOut)}</select></label>
          <label>Efecto en pantalla<select data-k="effect">${opt(labels(ALERT_EFFECTS, EFFECT_LABELS), v.effect)}</select></label>
          <label>Intensidad<input type="range" data-k="intensity" min="0.2" max="2" step="0.1" value="${v.intensity}" ${v.effect === 'none' ? 'disabled' : ''}></label>
        </div>
        <label>Duración: <span id="al-dur-out">${(v.duration / 1000).toFixed(1)} s</span><input type="range" data-k="duration" min="1500" max="30000" step="500" value="${v.duration}"></label>

        <h4>Sonido</h4>
        <div class="row gap" style="align-items:center">
          <select class="grow" id="al-sound">${opt({ ...SOUND_LABELS, ...(custom ? { custom: 'Archivo propio' } : {}) }, custom ? 'custom' : v.sound)}</select>
          <button class="btn sm" id="al-sound-up">Subir audio</button>
          <button class="btn sm" id="al-sound-play" title="Escuchar">🔊</button>
          <input type="file" id="al-sound-file" accept="audio/*" hidden>
        </div>
        <label>Volumen<input type="range" data-k="volume" min="0" max="1" step="0.05" value="${v.volume}"></label>

        <h4>Música durante la alerta</h4>
        <div class="row gap" style="align-items:center">
          <span class="grow muted small">${v.music ? `🎵 ${esc(decodeURIComponent(v.music.split('/').pop()))}` : 'Sin música. Suena mientras dura la alerta (se repite si es corta) y se apaga con un fundido.'}</span>
          <button class="btn sm" id="al-music-up">${v.music ? 'Cambiar' : 'Subir música'}</button>
          ${v.music ? '<button class="btn sm" id="al-music-play" title="Escuchar unos segundos">▶</button><button class="btn sm ghost danger" id="al-music-clear">Quitar</button>' : ''}
          <input type="file" id="al-music-file" accept="audio/*" hidden>
        </div>
        ${v.music ? `<label>Volumen de la música<input type="range" data-k="musicVolume" min="0" max="1" step="0.05" value="${v.musicVolume}"></label>` : ''}

        <h4>Extras</h4>
        <label class="check" title="Lee en voz alta el mensaje que escribió quien envió la alerta (usa la voz configurada abajo)"><input type="checkbox" data-k="tts" ${v.tts ? 'checked' : ''}> Leer el mensaje en voz alta (TTS)</label>
        <label class="check" title="Los emotes del mensaje (o los más usados en el chat) caen por la pantalla"><input type="checkbox" data-k="emoteRain" ${v.emoteRain ? 'checked' : ''}> Lluvia de emotes</label>

        <div class="row gap mt wrap"><span class="grow"></span>
          <button class="btn sm ghost danger" id="al-reset-all" title="Todas las alertas vuelven al diseño incluido">Restablecer todas</button>
          <button class="btn sm ghost danger" id="al-reset">Restablecer «${esc(def.label)}»</button>
        </div>
      </div>`;
    fillPos();
    bindForm(box.firstElementChild, t, v, vi); // el formulario se recrea: así los eventos no se duplican
  }

  function fillPos() {
    if (!draft?.types[sel]) return;
    const v = curVar(sel);
    for (const k of ['x', 'y', 'w', 'h']) {
      const i = document.querySelector(`#al-type-editor [data-pos="${k}"]`);
      if (i && document.activeElement !== i) i.value = v[k];
    }
  }

  function bindForm(box, t, v, vi) {
    box.addEventListener('focusin', e => { if (e.target.matches('input[type=text]')) lastField = e.target; });
    box.addEventListener('input', e => {
      const el = e.target;
      const val = el.type === 'checkbox' ? el.checked : el.type === 'number' || el.type === 'range' ? Number(el.value) : el.value;
      if (el.dataset.t) {
        t[el.dataset.t] = val;
        changed({ types: el.dataset.t === 'enabled' });
      } else if (el.dataset.k) {
        const k = el.dataset.k;
        if (k === 'from' && !(val >= 1)) return;
        v[k] = val;
        if (k === 'duration') $('#al-dur-out').textContent = `${(val / 1000).toFixed(1)} s`;
        changed({ types: k === 'icon' && vi === 0 });
        if (k === 'effect') box.querySelector('[data-k="intensity"]').disabled = val === 'none';
      } else if (el.dataset.s) {
        v.style[el.dataset.s] = val;
        changed({ types: vi === 0 && (el.dataset.s === 'accent' || el.dataset.s === 'accent2') });
      } else if (el.dataset.plat) {
        t.platforms[el.dataset.plat] = val;
        changed();
      } else if (el.dataset.pos) {
        if (!Number.isFinite(val)) return;
        v[el.dataset.pos] = Math.round(val);
        changed();
      }
    });
    // Al terminar de escribir el umbral, reordenar las variantes por cantidad.
    box.querySelector('[data-k="from"]')?.addEventListener('change', () => {
      const cur = v;
      const rest = t.variants.slice(1).sort((a, b) => a.from - b.from);
      t.variants = [t.variants[0], ...rest];
      varSel[sel] = t.variants.indexOf(cur);
      changed({ types: true });
      renderForm();
    });
    box.querySelector('.al-vars')?.addEventListener('click', e => {
      const b = e.target.closest('.al-var');
      if (!b) return;
      if (b.id === 'al-var-add') {
        const last = t.variants[t.variants.length - 1];
        const copyV = structuredClone(v);
        copyV.from = Math.max(2, last.from * 10 || 10);
        copyV.name = '';
        t.variants.push(copyV);
        select(sel, t.variants.length - 1);
        changed({ types: true });
        toast(`Variante creada: desde ${copyV.from}. Cambia la cantidad, la posición y el efecto.`);
        return;
      }
      select(sel, Number(b.dataset.var));
    });
    box.querySelector('#al-var-del')?.addEventListener('click', () => {
      if (!confirm(`¿Borrar la variante «desde ${v.from}»?`)) return;
      t.variants.splice(vi, 1);
      select(sel, Math.max(0, vi - 1));
      changed({ types: true });
    });
    box.querySelector('#al-pos').addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      const m = 40, r = Number(b.dataset.r), c = Number(b.dataset.c);
      v.x = Math.round([m, (W - v.w) / 2, W - v.w - m][c]);
      v.y = Math.round([m, (H - v.h) / 2, H - v.h - m][r]);
      fillPos();
      changed();
    });
    box.querySelector('.vars').addEventListener('click', e => {
      const x = e.target.dataset?.insert;
      if (!x) return;
      const field = lastField && box.contains(lastField) && lastField.dataset.k !== 'name' ? lastField : box.querySelector('[data-k="title"]');
      const pos = field.selectionStart ?? field.value.length;
      field.value = field.value.slice(0, pos) + `{${x}}` + field.value.slice(field.selectionEnd ?? pos);
      field.focus();
      field.setSelectionRange(pos + x.length + 2, pos + x.length + 2);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    box.querySelector('#al-test').onclick = run(async () => {
      save.flush();
      await lastSave;
      await api('POST', '/api/alerts/test', { type: sel, platform: box.querySelector('#al-test-platform')?.value, amount: sampleAmount(sel, t, vi) });
    });
    const imgFile = box.querySelector('#al-img-file');
    box.querySelector('#al-img-up').onclick = () => imgFile.click();
    imgFile.onchange = run(async () => {
      if (!imgFile.files[0]) return;
      v.image = await uploadFile(imgFile.files[0]);
      if (v.layout === 'text') v.layout = 'left';
      changed();
      renderForm();
    });
    box.querySelector('#al-img-clear')?.addEventListener('click', () => { v.image = ''; changed(); renderForm(); });
    box.querySelector('#al-sound').onchange = e => {
      if (e.target.value === 'custom') return;
      v.sound = e.target.value;
      changed({ canvas: false });
      renderForm();
    };
    const sFile = box.querySelector('#al-sound-file');
    box.querySelector('#al-sound-up').onclick = () => sFile.click();
    sFile.onchange = run(async () => {
      if (!sFile.files[0]) return;
      v.sound = await uploadFile(sFile.files[0]);
      changed({ canvas: false });
      renderForm();
      toast('Sonido subido');
    });
    box.querySelector('#al-sound-play').onclick = () => playSound(v.sound, v.volume * draft.volume);
    const mFile = box.querySelector('#al-music-file');
    box.querySelector('#al-music-up').onclick = () => mFile.click();
    mFile.onchange = run(async () => {
      if (!mFile.files[0]) return;
      v.music = await uploadFile(mFile.files[0]);
      changed({ canvas: false });
      renderForm();
      toast('Música subida');
    });
    box.querySelector('#al-music-clear')?.addEventListener('click', () => { v.music = ''; changed({ canvas: false }); renderForm(); });
    box.querySelector('#al-music-play')?.addEventListener('click', () => {
      const m = playMusic(v.music, v.musicVolume * draft.volume);
      setTimeout(() => m.stop(), 5000);
    });
    box.querySelector('#al-reset').onclick = () => {
      if (!confirm(`¿Restablecer la alerta «${alertTypeLabel(sel)}» (todas sus variantes) al diseño incluido?`)) return;
      draft.types[sel] = defaultAlertType(sel);
      varSel[sel] = 0;
      changed({ types: true });
      renderForm();
    };
    box.querySelector('#al-reset-all').onclick = () => {
      if (!confirm('¿Restablecer TODAS las alertas al diseño incluido? Se pierden tus textos, posiciones y GIF.')) return;
      for (const def of ALERT_TYPES) { draft.types[def.key] = defaultAlertType(def.key); varSel[def.key] = 0; }
      changed({ types: true });
      renderForm();
    };
  }

  // ---------------- voz (TTS) ----------------
  let voicesLoaded = false;
  async function loadVoices() {
    if (voicesLoaded) return;
    voicesLoaded = true;
    try {
      const r = await api('GET', '/api/tts/voices');
      const sel = $('#tts-voice');
      sel.innerHTML = '<option value="">Predeterminada de Windows</option>' + r.voices.map(v => `<option value="${esc(v.name)}">${esc(v.name)}${v.lang ? ` · ${esc(v.lang)}` : ''}</option>`).join('');
      sel.value = draft?.tts.voice || '';
      $('#tts-note').textContent = r.available
        ? (r.voices.length ? '' : 'No se encontraron voces de Windows; se usará la del navegador.')
        : 'La voz de Windows no está disponible en este equipo; se usará la voz del navegador/OBS.';
    } catch { voicesLoaded = false; }
  }
  function fillTts() {
    if (!draft) return;
    const t = draft.tts;
    if (document.activeElement !== $('#tts-voice')) $('#tts-voice').value = t.voice;
    $('#tts-rate').value = t.rate;
    $('#tts-volume').value = t.volume;
    if (document.activeElement !== $('#tts-template')) $('#tts-template').value = t.template;
    $('#tts-max').value = t.maxChars;
    loadVoices();
  }
  $('#tts-voice').onchange = e => { draft.tts.voice = e.target.value; changed({ canvas: false }); };
  $('#tts-rate').oninput = e => { draft.tts.rate = Number(e.target.value); changed({ canvas: false }); };
  $('#tts-volume').oninput = e => { draft.tts.volume = Number(e.target.value); changed({ canvas: false }); };
  $('#tts-template').oninput = e => { draft.tts.template = e.target.value; changed({ canvas: false }); };
  $('#tts-max').onchange = e => { draft.tts.maxChars = Math.max(20, Math.min(500, Number(e.target.value) || 200)); changed({ canvas: false }); };
  $('#tts-test').onclick = run(async () => {
    const text = (draft.tts.template || '{message}').replace('{user}', 'Espectador').replace('{message}', '¡Hola! Así suena la voz de las alertas.').replace(/\{\w+\}/g, '');
    const r = await api('POST', '/api/tts', { text, voice: draft.tts.voice, rate: draft.tts.rate });
    const vol = draft.tts.volume * draft.volume;
    if (r.url) { const a = new Audio(r.url); a.volume = vol; await a.play(); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'es-MX'; u.volume = vol; u.rate = 1 + draft.tts.rate / 10;
    speechSynthesis.speak(u);
  });

  // ---------------- barra superior ----------------
  function fillGlobal() {
    fillTts();
    $('#al-enabled').checked = draft.enabled;
    $('#al-volume').value = draft.volume;
    $('#al-gap').value = draft.gapMs;
    $('#al-panel-sound').checked = soundInPanel();
  }
  $('#al-enabled').onchange = e => { draft.enabled = e.target.checked; changed({ canvas: false }); };
  $('#al-volume').oninput = e => { draft.volume = Number(e.target.value); changed({ canvas: false }); };
  $('#al-gap').onchange = e => { draft.gapMs = Math.max(0, Number(e.target.value) || 0); changed({ canvas: false }); };
  $('#al-panel-sound').onchange = e => localStorage.setItem('alertPanelSound', e.target.checked ? '1' : '0');
  $('#al-pause').onclick = run(() => api('POST', `/api/alerts/${paused ? 'resume' : 'pause'}`));
  $('#al-skip').onclick = run(() => api('POST', '/api/alerts/skip'));
  $('#al-clear').onclick = run(async () => { await api('POST', '/api/alerts/clear'); toast('Cola de alertas vaciada.'); });
  // Omitir: ni salen ni se leen (siguen sumando a las metas y quedan en el historial).
  let alState = { paused: false, omitUntil: 0, omitInGame: false, gameActive: false };
  const omitting = () => alState.omitUntil === -1 || alState.omitUntil > Date.now();
  $('#al-omit').onclick = run(async () => {
    alState = await api('POST', `/api/alerts/${omitting() ? 'unomit' : 'omit'}`, { min: Number($('#al-omit-min').value) });
    renderAlState();
  });
  $('#al-omit-game').onchange = run(async e => { alState = await api('PUT', '/api/alerts/omit-in-game', { on: e.target.checked }); renderAlState(); });
  function renderAlState() {
    const om = omitting(), byGame = alState.omitInGame && alState.gameActive;
    const st = $('#al-ctrl-state');
    let txt = '🔔 Las alertas salen normalmente', cls = '';
    if (om) { txt = alState.omitUntil === -1 ? '🔕 Alertas omitidas hasta que lo quites' : `🔕 Alertas omitidas hasta las ${new Date(alState.omitUntil).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`; cls = 'warn'; }
    else if (byGame) { txt = '🎮 Alertas omitidas mientras juegas'; cls = 'warn'; }
    else if (paused) { txt = '⏸ Alertas en pausa: se guardan en la cola'; cls = 'warn'; }
    st.textContent = txt; st.className = `al-ctrl-state ${cls}`;
    $('#al-omit').textContent = om ? '🔔 Volver a mostrar' : '🔕 Omitir alertas';
    $('#al-omit').classList.toggle('primary', om);
    $('#al-omit-min').hidden = om;
    if (document.activeElement !== $('#al-omit-game')) $('#al-omit-game').checked = alState.omitInGame;
    // aviso en la barra lateral
    const tab = document.querySelector('.tab[data-tab="alerts"]');
    tab?.classList.toggle('tab-warn', om || byGame || paused);
    if (tab) { if (om || byGame || paused) tab.title = txt.replace(/^\S+ /, ''); else tab.removeAttribute('title'); }
  }
  setInterval(() => { if (alState.omitUntil > 0) renderAlState(); }, 15000);
  const alertsUrl = () => `${location.origin}/alerts.html`;
  $('#al-url').value = alertsUrl();
  $('#al-copy').onclick = () => copy(alertsUrl());
  $('#al-open').onclick = () => window.open(alertsUrl(), '_blank');
  $('#al-obs').onclick = run(async () => {
    if (!obsConnected()) { toast('Primero conecta OBS en Conexiones → OBS (o copia la URL a mano).', true); return; }
    const r = await api('POST', '/api/obs/add-source', { kind: 'alerts' });
    toast(`${r.created ? 'Añadida' : 'Actualizada'} “${r.name}” en “${r.sceneName}”`);
  });

  function setPaused(p) {
    paused = !!p;
    player.setPaused(paused);
    $('#al-pause').textContent = paused ? '▶ Reanudar' : '⏸ Pausar';
    $('#al-pause').classList.toggle('primary', paused);
    renderAlState?.();
  }

  // ---------------- historial ----------------
  const DESC = {
    follow: a => 'te sigue', sub: a => `se suscribió${a.amount > 1 ? ` (mes ${a.amount})` : ''}`,
    gift: a => `regaló ${a.amount} sub${a.amount === 1 ? '' : 's'}`, cheer: a => `envió ${a.amount} ${a.platform === 'kick' ? 'KICKs' : 'bits'}`,
    raid: a => `raid/host con ${a.amount} espectadores`, redeem: a => `canjeó ${a.reward || 'una recompensa'}`
  };
  function renderHistory() {
    const box = $('#al-history');
    if (!history.length) { box.innerHTML = '<p class="muted small">Todavía no ha llegado ninguna alerta. Las pruebas no se guardan aquí.</p>'; return; }
    box.innerHTML = history.map(a => {
      const p = PLATFORM[a.platform] || { label: a.platform, color: '#555' };
      return `<div class="al-hist">
        <span class="plat" style="background:${p.color};color:${a.platform === 'kick' ? '#000' : '#fff'}">${esc(p.label)}</span>
        <span class="what">${a.omitted ? '<span class="pill warn" title="Llegó mientras las alertas estaban omitidas">omitida</span> ' : ''}<b>${esc(a.user)}</b> ${esc((DESC[a.type] || (() => a.type))(a))}${a.message ? ` — <span class="muted">${esc(a.message)}</span>` : ''}</span>
        <time>${new Date(a.at).toLocaleTimeString()}</time>
        <button class="btn sm" data-replay="${esc(a.id)}">↻ Repetir</button></div>`;
    }).join('');
  }
  $('#al-history').addEventListener('click', run(async e => {
    const id = e.target.dataset?.replay;
    if (id) { await api('POST', `/api/alerts/replay/${id}`); toast('Alerta repetida'); }
  }));

  // ---------------- Twitch ----------------
  function onTwitch(s) {
    if (!s) return;
    const line = $('#tw-status');
    const txt = {
      disconnected: 'Desconectado.', login: 'Esperando a que autorices la app en Twitch…', connecting: 'Conectando…',
      connected: `Conectado: las alertas de Twitch están activas.${s.missing?.length ? ` No disponibles en tu canal: ${s.missing.join(', ')}.` : ''}`,
      error: s.error
    }[s.state] || s.state;
    line.textContent = s.state === 'connecting' && s.error ? s.error : txt;
    line.className = 'status-line ' + (s.state === 'connected' ? 'ok' : s.state === 'error' ? 'bad' : '');
    const dev = s.device;
    $('#tw-device').classList.toggle('hidden', !dev);
    if (dev) {
      $('#tw-device-link').href = dev.uri;
      $('#tw-device-link').textContent = dev.uri.replace(/^https?:\/\//, '');
      $('#tw-device-code').textContent = dev.userCode;
    }
    setPill('#pill-twitch', { connected: 'ok', connecting: 'warn', login: 'warn', error: 'bad' }[s.state] || '');
  }
  function fillTwitch(first) {
    const tw = config.twitch || {};
    if (first) $('#tw-client').value = tw.clientId || '';
    $('#tw-auto').checked = tw.autoConnect !== false;
    $('#tw-account').classList.toggle('hidden', !tw.login);
    $('#tw-login').textContent = tw.login || '';
    $('#tw-login-btn').textContent = tw.login ? 'Cambiar de cuenta' : 'Iniciar sesión con Twitch';
    $('#tw-connect').disabled = !tw.login;
    $('#tw-logout').disabled = !tw.login;
    if (tw.login) $('#tw-help').open = false;
    else if (first && !tw.clientId) $('#tw-help').open = true;
  }
  $('#tw-login-btn').onclick = run(async () => {
    const clientId = $('#tw-client').value.trim();
    if (!clientId) { toast('Pega primero el Client ID de tu app de Twitch (mira las instrucciones de abajo).', true); $('#tw-help').open = true; return; }
    const dev = await api('POST', '/api/twitch/login', { clientId });
    window.open(dev.uri, '_blank', 'noopener');
  });
  $('#tw-cancel').onclick = run(() => api('POST', '/api/twitch/cancel'));
  $('#tw-connect').onclick = run(() => api('POST', '/api/twitch/connect'));
  $('#tw-disconnect').onclick = run(() => api('POST', '/api/twitch/disconnect'));
  $('#tw-logout').onclick = run(async () => {
    if (!confirm('¿Cerrar la sesión de Twitch? Tendrás que volver a autorizar la app para recibir alertas.')) return;
    await api('POST', '/api/twitch/logout');
  });
  $('#tw-auto').onchange = run(e => api('PUT', '/api/settings/twitch', { autoConnect: e.target.checked }));

  // ---------------- Kick ----------------
  function onKick(s) {
    if (!s) return;
    const line = $('#kk-status');
    line.textContent = {
      disconnected: 'Desconectado.', connecting: s.error || 'Conectando…',
      connected: `Conectado al canal ${s.channel}: las alertas de Kick están activas.`, error: s.error
    }[s.state] || s.state;
    line.className = 'status-line ' + (s.state === 'connected' ? 'ok' : s.state === 'error' ? 'bad' : '');
    setPill('#pill-kick', { connected: 'ok', connecting: 'warn', error: 'bad' }[s.state] || '');
  }
  function onKickRelay(s) {
    if (!s) return;
    const line = $('#kk-relay-status');
    const ev = s.events?.length ? ` Eventos: ${s.events.length} de 6.` : '';
    line.textContent = {
      off: config?.kick?.relayUrl ? 'Se conectará al conectar tu canal de Kick.' : 'Sin receptor: no llegarán seguidores ni KICKs.',
      connecting: s.error || 'Conectando con el receptor…',
      connected: `Conectado al receptor: llegan seguidores, KICKs y canjes.${ev}${s.error ? ' ' + s.error : ''}`,
      error: s.error
    }[s.state] || s.state;
    line.className = 'status-line ' + (s.state === 'connected' && !s.error ? 'ok' : s.state === 'error' ? 'bad' : '');
  }
  $('#kk-relay-save').onclick = run(async () => {
    const relayUrl = $('#kk-relay-url').value.trim();
    const relayKey = $('#kk-relay-key').value;
    if (relayUrl && !relayKey && !config.kick?.hasRelayKey) { toast('Falta la clave del receptor.', true); return; }
    const r = await api('POST', '/api/kick/relay', { relayUrl, relayKey });
    $('#kk-relay-url').value = r.relayUrl;
    $('#kk-relay-key').value = '';
    toast(r.relayUrl ? 'Receptor guardado' : 'Receptor quitado');
  });

  function fillKick(first) {
    if (first) $('#kk-channel').value = config.kick?.channel || '';
    if (first) $('#kk-relay-url').value = config.kick?.relayUrl || '';
    $('#kk-relay-key').placeholder = config.kick?.hasRelayKey ? '(guardada)' : 'clave';
    $('#kk-auto').checked = config.kick?.autoConnect !== false;
  }
  $('#kk-connect').onclick = run(async () => {
    const channel = $('#kk-channel').value.trim();
    if (!channel) { toast('Escribe el nombre de tu canal de Kick.', true); return; }
    await api('POST', '/api/kick/connect', { channel });
  });
  $('#kk-channel').addEventListener('keydown', e => { if (e.key === 'Enter') $('#kk-connect').click(); });
  $('#kk-disconnect').onclick = run(() => api('POST', '/api/kick/disconnect'));
  $('#kk-auto').onchange = run(e => api('PUT', '/api/settings/kick', { autoConnect: e.target.checked }));

  function setPill(sel, cls) {
    const p = $(sel);
    p.classList.remove('ok', 'warn', 'bad', 'live');
    if (cls) p.classList.add(cls);
  }

  // ---------------- mensajes del servidor ----------------
  function onConfig(c, first) {
    config = c;
    if (!c.alerts) return; // versión en internet: sin alertas
    const incoming = JSON.stringify(c.alerts);
    if (first || (!save.pending() && incoming !== JSON.stringify(draft))) {
      const focused = document.activeElement?.closest?.('#al-type-editor');
      draft = structuredClone(c.alerts);
      fillGlobal();
      renderTypes();
      renderCanvas();
      if (first || !focused) renderForm();
    }
    fillTwitch(first);
    fillKick(first);
  }

  function onMessage(msg) {
    switch (msg.type) {
      case 'snapshot':
        onConfig(msg.config, true);
        history = msg.alertHistory || [];
        renderHistory();
        setPaused(msg.alertsPaused);
        if (msg.alertsState) { alState = msg.alertsState; renderAlState(); }
        onTwitch(msg.twitchStatus);
        onKick(msg.kickStatus);
        onKickRelay(msg.kickRelayStatus);
        break;
      case 'config': onConfig(msg.config, false); break;
      case 'alert':
        if ($('#page-alerts').classList.contains('active') && draft) player.enqueue(msg.alert);
        break;
      case 'alertControl':
        if (msg.action === 'skip') player.skip();
        else if (msg.action === 'clear') player.clear();
        setPaused(msg.paused);
        break;
      case 'alertHistory': history = msg.history; renderHistory(); break;
      case 'alertsState': alState = msg.state; paused = !!msg.state.paused; renderAlState(); break;
      case 'twitchStatus': onTwitch(msg.status); break;
      case 'kickStatus': onKick(msg.status); break;
      case 'kickRelayStatus': onKickRelay(msg.status); break;
    }
  }

  return { onMessage, fit };
}
