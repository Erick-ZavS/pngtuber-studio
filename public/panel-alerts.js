// Panel: editor de alertas, historial y conexiones con Twitch y Kick (solo versión local).
import { ALERT_TYPES, ALERT_ANIMS, ALERT_SOUNDS, ALERT_FONTS, ALERT_CANVAS, defaultAlertType, sampleAlert } from '/shared/defaults.js';
import { AlertPlayer, buildAlert, fitText, iconSvg, playSound, PLATFORM, alertTypeLabel } from '/shared/alert-view.js';

const $ = s => document.querySelector(s);
const W = ALERT_CANVAS.width, H = ALERT_CANVAS.height;

const ANIM_LABELS = {
  fade: 'Fundido', pop: 'Pop', zoom: 'Zoom', bounce: 'Rebote', 'slide-up': 'Deslizar (abajo)', 'slide-down': 'Deslizar (arriba)',
  'slide-left': 'Deslizar (izquierda)', 'slide-right': 'Deslizar (derecha)', none: 'Ninguna'
};
const SOUND_LABELS = { chime: 'Campanita', pop: 'Pop', coin: 'Moneda', fanfare: 'Fanfarria', whoosh: 'Whoosh', none: 'Sin sonido' };
const LAYOUTS = { top: 'Imagen arriba', left: 'Imagen a la izquierda', image: 'Solo imagen (texto encima)', text: 'Solo texto' };
const VARS = ['user', 'amount', 'currency', 'message', 'reward', 'tier', 'platform'];

export function createAlertsUi({ api, toast, run, esc, copy, uploadFile, debounce, obsConnected }) {
  let config = null;      // configuración completa (pública) del servidor
  let draft = null;       // copia editable de config.alerts
  let sel = localStorage.getItem('alertType') || 'follow';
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
      const t = draft.types[def.key];
      const slot = document.createElement('div');
      slot.className = 'al-slot' + (def.key === sel ? ' sel' : '') + (t.enabled ? '' : ' off');
      slot.dataset.type = def.key;
      place(slot, t);
      const preview = buildAlert(t, sampleAlert(def.key));
      slot.appendChild(preview);
      const name = document.createElement('span');
      name.className = 'al-name';
      name.textContent = def.label;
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

  function place(el, t) {
    Object.assign(el.style, { left: `${t.x}px`, top: `${t.y}px`, width: `${t.w}px`, height: `${t.h}px` });
  }

  const SNAP = 14;
  function snap(v, size, max) {
    for (const target of [0, (max - size) / 2, max - size]) if (Math.abs(v - target) < SNAP) return Math.round(target);
    return Math.round(v);
  }

  function startDrag(e, key, slot, resizing) {
    e.preventDefault();
    if (sel !== key) { select(key); slot = editorStage.querySelector(`.al-slot[data-type="${key}"]`); }
    const t = draft.types[key];
    const start = { x: e.clientX, y: e.clientY, tx: t.x, ty: t.y, tw: t.w, th: t.h };
    try { slot.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado */ }
    let moved = false;
    slot.onpointermove = ev => {
      const dx = (ev.clientX - start.x) / scale, dy = (ev.clientY - start.y) / scale;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
      moved = true;
      if (resizing) {
        t.w = Math.round(Math.max(80, Math.min(W, start.tw + dx)));
        t.h = Math.round(Math.max(60, Math.min(H, start.th + dy)));
      } else {
        t.x = ev.altKey ? Math.round(start.tx + dx) : snap(start.tx + dx, t.w, W);
        t.y = ev.altKey ? Math.round(start.ty + dy) : snap(start.ty + dy, t.h, H);
      }
      place(slot, t);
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
      return `<button class="al-type ${def.key === sel ? 'sel' : ''} ${t.enabled ? '' : 'off'}" data-type="${def.key}">
        ${iconSvg(def.key, t.style.accent)}<b>${esc(def.label)}</b>
        <span class="plats">${def.platforms.map(p => PLATFORM[p].label).join(' · ')}</span></button>`;
    }).join('');
  }
  $('#al-types').addEventListener('click', e => {
    const b = e.target.closest('.al-type');
    if (b) select(b.dataset.type);
  });

  function select(key) {
    sel = key;
    localStorage.setItem('alertType', key);
    renderTypes();
    renderCanvas();
    renderForm();
  }

  // ---------------- formulario del tipo seleccionado ----------------
  const opt = (map, cur) => Object.entries(map).map(([v, l]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`).join('');

  function renderForm() {
    const def = ALERT_TYPES.find(d => d.key === sel);
    const t = draft.types[sel];
    const st = t.style;
    const custom = !ALERT_SOUNDS.includes(t.sound);
    const box = $('#al-type-editor');
    box.innerHTML = `
      <div class="al-form">
        <div class="row gap" style="align-items:center">
          <h3 class="grow" style="margin:0">${esc(def.label)}</h3>
          <label class="check"><input type="checkbox" data-k="enabled" ${t.enabled ? 'checked' : ''}> Activada</label>
        </div>
        <div class="row gap wrap" style="align-items:center">
          ${def.platforms.length > 1 ? `<select id="al-test-platform">${def.platforms.map(p => `<option value="${p}">${PLATFORM[p].label}</option>`).join('')}</select>` : ''}
          <button class="btn primary sm" id="al-test">▶ Probar</button>
          <span class="muted small">se ve aquí y en OBS</span>
        </div>
        <div class="row gap wrap">
          ${def.platforms.map(p => `<label class="check"><input type="checkbox" data-plat="${p}" ${t.platforms[p] ? 'checked' : ''}> ${PLATFORM[p].label}</label>`).join('')}
          ${def.amount ? `<label class="inline">Mínimo de ${esc(def.amount)} <input type="number" data-k="minAmount" min="0" value="${t.minAmount}" style="width:80px"></label>` : ''}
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
        <label>Título<input type="text" data-k="title" value="${esc(t.title)}" maxlength="200"></label>
        <label>Mensaje<input type="text" data-k="message" value="${esc(t.message)}" maxlength="300"></label>
        <div class="vars">Variables (clic para insertar): ${VARS.map(v => `<code data-var="${v}">{${v}}</code>`).join(' ')}</div>

        <h4>Imagen</h4>
        <div class="row gap" style="align-items:center">
          <label class="grow">Diseño<select data-k="layout">${opt(LAYOUTS, t.layout)}</select></label>
          <div class="al-img-slot">${t.image ? `<img src="${esc(t.image)}" alt="" style="width:46px;height:46px;object-fit:contain;border-radius:6px;background:#0004">` : ''}</div>
          <button class="btn sm" id="al-img-up">${t.image ? 'Cambiar' : 'Subir imagen / GIF'}</button>
          ${t.image ? '<button class="btn sm ghost danger" id="al-img-clear">Quitar</button>' : ''}
          <input type="file" id="al-img-file" accept="image/png,image/gif,image/webp,image/jpeg,image/apng,image/avif" hidden>
        </div>

        <h4>Estilo</h4>
        <div class="two">
          <label>Fuente<select data-s="font">${opt(Object.fromEntries(ALERT_FONTS.map(f => [f, f])), st.font)}</select></label>
          <label>Alineación<select data-s="align">${opt({ left: 'Izquierda', center: 'Centro', right: 'Derecha' }, st.align)}</select></label>
          <label>Tamaño del título<input type="number" data-s="titleSize" min="10" max="160" value="${st.titleSize}"></label>
          <label>Tamaño del mensaje<input type="number" data-s="messageSize" min="8" max="120" value="${st.messageSize}"></label>
        </div>
        <div class="row gap wrap">
          <label class="inline">Texto <input type="color" data-s="color" value="${st.color}"></label>
          <label class="inline">Destacado <input type="color" data-s="accent" value="${st.accent}"></label>
          <label class="inline">Fondo <input type="color" data-s="bg" value="${st.bg}"></label>
          <label class="check"><input type="checkbox" data-s="shadow" ${st.shadow ? 'checked' : ''}> Sombra</label>
        </div>
        <div class="two">
          <label>Opacidad del fondo<input type="range" data-s="bgOpacity" min="0" max="1" step="0.05" value="${st.bgOpacity}"></label>
          <label>Bordes redondeados<input type="range" data-s="radius" min="0" max="120" step="1" value="${st.radius}"></label>
        </div>

        <h4>Animación y duración</h4>
        <div class="two">
          <label>Entrada<select data-k="animIn">${opt(Object.fromEntries(ALERT_ANIMS.map(a => [a, ANIM_LABELS[a]])), t.animIn)}</select></label>
          <label>Salida<select data-k="animOut">${opt(Object.fromEntries(ALERT_ANIMS.map(a => [a, ANIM_LABELS[a]])), t.animOut)}</select></label>
        </div>
        <label>Duración: <span id="al-dur-out">${(t.duration / 1000).toFixed(1)} s</span><input type="range" data-k="duration" min="1500" max="30000" step="500" value="${t.duration}"></label>

        <h4>Sonido</h4>
        <div class="row gap" style="align-items:center">
          <select class="grow" id="al-sound">${opt({ ...SOUND_LABELS, ...(custom ? { custom: 'Archivo propio' } : {}) }, custom ? 'custom' : t.sound)}</select>
          <button class="btn sm" id="al-sound-up">Subir audio</button>
          <button class="btn sm" id="al-sound-play" title="Escuchar">🔊</button>
          <input type="file" id="al-sound-file" accept="audio/*" hidden>
        </div>
        <label>Volumen<input type="range" data-k="volume" min="0" max="1" step="0.05" value="${t.volume}"></label>

        <div class="row gap mt"><span class="grow"></span><button class="btn sm ghost danger" id="al-reset">Restablecer esta alerta</button></div>
      </div>`;
    fillPos();
    bindForm(box.firstElementChild, t); // el formulario se recrea: así los eventos no se duplican
  }

  function fillPos() {
    const t = draft?.types[sel];
    if (!t) return;
    for (const k of ['x', 'y', 'w', 'h']) {
      const i = document.querySelector(`#al-type-editor [data-pos="${k}"]`);
      if (i && document.activeElement !== i) i.value = t[k];
    }
  }

  function bindForm(box, t) {
    box.addEventListener('focusin', e => { if (e.target.matches('input[type=text]')) lastField = e.target; });
    box.addEventListener('input', e => {
      const el = e.target;
      const val = el.type === 'checkbox' ? el.checked : el.type === 'number' || el.type === 'range' ? Number(el.value) : el.value;
      if (el.dataset.k) {
        t[el.dataset.k] = val;
        if (el.dataset.k === 'duration') $('#al-dur-out').textContent = `${(val / 1000).toFixed(1)} s`;
        changed({ types: el.dataset.k === 'enabled' });
      } else if (el.dataset.s) {
        t.style[el.dataset.s] = val;
        changed({ types: el.dataset.s === 'accent' });
      } else if (el.dataset.plat) {
        t.platforms[el.dataset.plat] = val;
        changed();
      } else if (el.dataset.pos) {
        if (!Number.isFinite(val)) return;
        t[el.dataset.pos] = Math.round(val);
        changed();
      }
    });
    box.querySelector('#al-pos').addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      const m = 40, r = Number(b.dataset.r), c = Number(b.dataset.c);
      t.x = Math.round([m, (W - t.w) / 2, W - t.w - m][c]);
      t.y = Math.round([m, (H - t.h) / 2, H - t.h - m][r]);
      fillPos();
      changed();
    });
    box.querySelector('.vars').addEventListener('click', e => {
      const v = e.target.dataset?.var;
      if (!v) return;
      const field = lastField && box.contains(lastField) ? lastField : box.querySelector('[data-k="title"]');
      const pos = field.selectionStart ?? field.value.length;
      field.value = field.value.slice(0, pos) + `{${v}}` + field.value.slice(field.selectionEnd ?? pos);
      field.focus();
      field.setSelectionRange(pos + v.length + 2, pos + v.length + 2);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    box.querySelector('#al-test').onclick = run(async () => {
      save.flush();
      await lastSave;
      await api('POST', '/api/alerts/test', { type: sel, platform: box.querySelector('#al-test-platform')?.value });
    });
    const imgFile = box.querySelector('#al-img-file');
    box.querySelector('#al-img-up').onclick = () => imgFile.click();
    imgFile.onchange = run(async () => {
      if (!imgFile.files[0]) return;
      t.image = await uploadFile(imgFile.files[0]);
      if (t.layout === 'text') t.layout = 'left';
      changed();
      renderForm();
    });
    box.querySelector('#al-img-clear')?.addEventListener('click', () => { t.image = ''; changed(); renderForm(); });
    box.querySelector('#al-sound').onchange = e => {
      if (e.target.value === 'custom') return;
      t.sound = e.target.value;
      changed({ canvas: false });
      renderForm();
    };
    const sFile = box.querySelector('#al-sound-file');
    box.querySelector('#al-sound-up').onclick = () => sFile.click();
    sFile.onchange = run(async () => {
      if (!sFile.files[0]) return;
      t.sound = await uploadFile(sFile.files[0]);
      changed({ canvas: false });
      renderForm();
      toast('Sonido subido');
    });
    box.querySelector('#al-sound-play').onclick = () => playSound(t.sound, t.volume * draft.volume);
    box.querySelector('#al-reset').onclick = () => {
      if (!confirm(`¿Restablecer la alerta «${alertTypeLabel(sel)}» a sus valores iniciales?`)) return;
      draft.types[sel] = defaultAlertType(sel);
      changed({ types: true });
      renderForm();
    };
  }

  // ---------------- barra superior ----------------
  function fillGlobal() {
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
        <span class="what"><b>${esc(a.user)}</b> ${esc((DESC[a.type] || (() => a.type))(a))}${a.message ? ` — <span class="muted">${esc(a.message)}</span>` : ''}</span>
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
      case 'twitchStatus': onTwitch(msg.status); break;
      case 'kickStatus': onKick(msg.status); break;
      case 'kickRelayStatus': onKickRelay(msg.status); break;
    }
  }

  return { onMessage, fit };
}
