// Panel · Left 4 Dead 2: instalación del addon, sonidos/música por evento y reacciones del avatar.
import { L4D2_EVENTS, GAME_SFX } from '/shared/defaults.js';
import { playSound } from '/shared/alert-sfx.js';

export const SFX_NAMES = {
  sad: 'Trombón triste', alarm: 'Alarma', heartbeat: 'Latido', tada: 'Tachán', fanfare: 'Fanfarria', epic: 'Épico', airhorn: 'Bocina',
  boom: 'Explosión', boing: 'Boing', bonk: 'Bonk', chime: 'Campanita', bell: 'Campana', whoosh: 'Whoosh', splat: 'Splat', levelup: 'Subir de nivel'
};

export function createL4d2Ui({ api, toast, run, esc, copy, debounce, obsConnected, uploadFile, editAvatar }) {
  const $ = s => document.querySelector(s);
  let l4 = null, avatars = [], info = null, lastEvent = null, preview = null;
  const save = debounce(() => api('PUT', '/api/games', { l4d2: l4 }).catch(e => toast(e.message, true)), 400);
  const fileName = u => decodeURIComponent(String(u || '').split('/').pop());

  // Botones de prueba
  $('#l4-tests').insertAdjacentHTML('beforeend', L4D2_EVENTS.map(e => `<button class="btn sm" data-l4="${e.key}" title="${esc(e.label)}">${e.icon} ${esc(e.label.split(' (')[0])}</button>`).join('')
    + '<button class="btn sm ghost" data-l4="reset">Restablecer</button>');
  $('#l4-tests').onclick = run(async e => {
    const b = e.target.closest('[data-l4]'); if (!b) return;
    await save.flush?.();
    await api('POST', '/api/l4d2/simulate', { event: b.dataset.l4 });
  });

  // ---------- conexión ----------
  async function load(refresh = false) {
    try { info = await api('GET', `/api/l4d2${refresh ? '?refresh=1' : ''}`); fillSetup(); } catch (e) { toast(e.message, true); }
  }
  new MutationObserver(() => { if ($('#page-l4d2').classList.contains('active')) load(); })
    .observe($('#page-l4d2'), { attributes: true, attributeFilter: ['class'] });
  function fillSetup() {
    const s = info?.setup;
    const st = $('#l4-state');
    if (!s) st.textContent = 'Buscando Left 4 Dead 2…';
    else if (!s.steam) st.textContent = '❌ No se encontró Steam en este PC.';
    else if (!s.dir) st.textContent = '❌ No se encontró Left 4 Dead 2 en tus bibliotecas de Steam.';
    else st.innerHTML = s.addon === 'ok' ? '✅ Addon instalado.' : s.addon === 'outdated' ? '⚠️ El addon es de una versión anterior: vuelve a instalarlo.' : '1. Instala el addon en el juego:';
    $('#l4-install').hidden = !s?.dir || s.addon === 'ok';
    $('#l4-uninstall').hidden = !s?.dir || s.addon === 'missing';
    if (info?.script && !$('#l4-script').value) $('#l4-script').value = info.script;
    fillLive();
  }
  function fillLive() {
    const pill = $('#l4-pill'), live = $('#l4-live');
    const on = l4?.enabled;
    if (!on) { pill.textContent = 'Desactivado'; pill.className = 'pill'; live.textContent = 'Actívalo para que la app escuche al juego.'; return; }
    if (info?.active) {
      pill.textContent = 'Recibiendo datos'; pill.className = 'pill ok';
      const ev = lastEvent && L4D2_EVENTS.find(e => e.key === lastEvent.key);
      live.textContent = ev ? `Último: ${ev.icon} ${ev.label} (${new Date(lastEvent.at).toLocaleTimeString('es-ES')})` : 'El juego está conectado.';
    } else {
      pill.textContent = 'Esperando al juego'; pill.className = 'pill';
      live.textContent = info?.setup?.addon === 'ok' ? 'Abre una partida (en solitario o creada por ti).' : 'Instala el addon en Conexión.';
    }
  }
  $('#l4-install').onclick = run(async () => { info = { ...info, ...(await api('POST', '/api/l4d2/install')) }; fillSetup(); toast('Addon instalado. Si el juego estaba abierto, reinícialo.'); });
  $('#l4-uninstall').onclick = run(async () => {
    if (!confirm('¿Quitar el addon de Onda Studio de Left 4 Dead 2?')) return;
    info = { ...info, ...(await api('POST', '/api/l4d2/uninstall')) }; fillSetup(); toast('Addon quitado.');
  });
  $('#l4-copy-script').onclick = () => copy($('#l4-script').value);
  const url = () => `${location.origin}/l4d2.html`;
  $('#l4-url').value = url();
  $('#l4-copy').onclick = () => copy(url());
  $('#l4-obs').onclick = run(async () => {
    if (!obsConnected()) { toast('Primero conecta OBS en Conexiones → OBS (o copia la URL a mano).', true); return; }
    const r = await api('POST', '/api/obs/add-source', { kind: 'l4d2' });
    toast(`${r.created ? 'Añadida' : 'Actualizada'} “${r.name}” en “${r.sceneName}”`);
  });
  $('#l4-enabled').onchange = e => { if (!l4) return; l4.enabled = e.target.checked; fillLive(); save(); };

  // ---------- sonidos y música ----------
  $('#l4-vol').oninput = e => { if (l4) { l4.volume = Number(e.target.value); save(); } };
  $('#l4-mvol').oninput = e => { if (l4) { l4.musicVolume = Number(e.target.value); save(); } };
  let soundsKey = '';
  function renderSounds() {
    const key = JSON.stringify(l4?.events);
    if (!l4 || key === soundsKey) return;
    soundsKey = key;
    $('#l4-sounds').innerHTML = L4D2_EVENTS.map(m => {
      const e = l4.events[m.key];
      const custom = e.sound.startsWith('/');
      return `<div class="l4-ev${e.enabled ? '' : ' off'}" data-k="${m.key}">
        <label class="check"><input type="checkbox" data-on ${e.enabled ? 'checked' : ''}> <b>${m.icon} ${esc(m.label)}</b></label>
        <div class="row gap wrap">
          <select data-sound>
            <option value="">Sin sonido</option>
            ${GAME_SFX.map(s => `<option value="${s}"${s === e.sound ? ' selected' : ''}>${SFX_NAMES[s] || s}</option>`).join('')}
            ${custom ? `<option value="${esc(e.sound)}" selected>🎵 ${esc(fileName(e.sound))}</option>` : ''}
          </select>
          <button class="btn sm" data-up="sound" title="Subir tu propio sonido">Subir…</button>
          <button class="btn sm ghost" data-play="sound" title="Escuchar">▶</button>
        </div>
        ${m.music ? `<div class="row gap wrap l4-music">
          <span class="small">🎶 Música en bucle:</span><span class="small muted grow">${e.music ? esc(fileName(e.music)) : 'ninguna'}</span>
          <button class="btn sm" data-up="music">Subir canción…</button>${e.music ? '<button class="btn sm ghost" data-play="music">▶</button><button class="btn sm ghost" data-clear-music>Quitar</button>' : ''}
        </div>` : ''}
      </div>`;
    }).join('');
  }
  const ev = el => { const k = el.closest('[data-k]')?.dataset.k; return k && l4 ? [k, l4.events[k]] : [null, null]; };
  $('#l4-sounds').addEventListener('change', e => {
    const [, x] = ev(e.target); if (!x) return;
    if (e.target.matches('[data-on]')) x.enabled = e.target.checked;
    if (e.target.matches('[data-sound]')) x.sound = e.target.value;
    save(); renderSounds();
  });
  $('#l4-sounds').addEventListener('click', run(async e => {
    const b = e.target.closest('button'); if (!b) return;
    const [k, x] = ev(b); if (!x) return;
    if (b.dataset.play) {
      preview?.pause?.();
      const src = x[b.dataset.play];
      preview = playSound(src, b.dataset.play === 'music' ? l4.musicVolume : l4.volume);
      if (preview && b.dataset.play === 'music') setTimeout(() => preview?.pause(), 8000);
    } else if (b.dataset.up) {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'audio/*' });
      input.onchange = run(async () => {
        const f = input.files[0]; if (!f) return;
        const u = await uploadFile(f);
        l4.events[k][b.dataset.up] = u; save(); renderSounds();
        toast('Audio subido.');
      });
      input.click();
    } else if (b.hasAttribute('data-clear-music')) { x.music = ''; save(); renderSounds(); }
  }));

  // ---------- avatar ----------
  let reactKey = '';
  const exprOpts = (a, cur) => `<option value="">— No cambiar —</option>` + (a?.expressions || []).map(e => `<option value="${esc(e.id)}"${e.id === cur ? ' selected' : ''}>${esc(e.name)}</option>`).join('');
  function renderReacts() {
    if (!l4) return;
    $('#l4-avatar').innerHTML = `<option value="">— Elige un avatar —</option>` + avatars.map(a => `<option value="${esc(a.id)}"${a.id === l4.avatarId ? ' selected' : ''}>${esc(a.name)}</option>`).join('');
    if (document.activeElement !== $('#l4-react-sec')) $('#l4-react-sec').value = l4.reactSec;
    const a = avatars.find(x => x.id === l4.avatarId);
    const key = JSON.stringify([a?.id, a?.expressions, L4D2_EVENTS.map(m => l4.events[m.key].expr)]);
    if (key === reactKey && $('#l4-exprs').childElementCount) return;
    reactKey = key;
    $('#l4-exprs').innerHTML = (!a ? `<p class="small muted">${avatars.length ? 'Elige primero el avatar que reacciona.' : 'Crea primero un avatar en PNGTuber → Avatares.'}</p>` : '')
      + L4D2_EVENTS.map(m => {
        const cur = l4.events[m.key].expr, ex = a?.expressions?.find(e => e.id === cur);
        const th = (slot, name) => `<button type="button" class="thumb${ex?.[slot] ? ' has' : ''}" data-k="${m.key}" data-slot="${slot}" title="${ex ? `Subir imagen ${name}` : 'Elige o crea primero una expresión'}"${ex ? '' : ' disabled'}><i${ex?.[slot] ? ` style="background-image:url('${esc(ex[slot])}')"` : ''}>＋</i><span>${name}</span></button>`;
        return `<div class="d2-react${a ? '' : ' disabled'}">
          <div class="lbl">${m.icon} ${esc(m.label)}<small>${m.sticky ? 'hasta que te levantan' : 'unos segundos'}</small></div>
          <div class="pick"><select data-k="${m.key}"${a ? '' : ' disabled'}>${exprOpts(a, cur)}</select><button type="button" class="btn sm" data-new="${m.key}"${a ? '' : ' disabled'}>+ Nueva</button></div>
          <div class="imgs">${th('idle', 'callado')}${th('talking', 'hablando')}</div>
        </div>`;
      }).join('');
  }
  $('#l4-avatar').onchange = e => {
    if (!l4) return;
    l4.avatarId = e.target.value;
    for (const m of L4D2_EVENTS) l4.events[m.key].expr = '';
    renderReacts(); save();
  };
  $('#l4-react-sec').oninput = e => { const n = Number(e.target.value); if (l4 && n >= 1) { l4.reactSec = n; save(); } };
  $('#l4-exprs').addEventListener('change', e => {
    const sel = e.target.closest('select[data-k]'); if (!sel || !l4) return;
    l4.events[sel.dataset.k].expr = sel.value; renderReacts(); save();
  });
  $('#l4-exprs').addEventListener('click', run(async e => {
    const nb = e.target.closest('[data-new]'), tb = e.target.closest('.thumb');
    const id = l4?.avatarId; if (!id) return;
    if (nb) {
      const m = L4D2_EVENTS.find(x => x.key === nb.dataset.new);
      const name = prompt('Nombre de la nueva expresión:', `L4D2 · ${m.label}`.slice(0, 40));
      if (!name) return;
      const exId = `x${Math.random().toString(36).slice(2, 9)}`;
      await editAvatar(id, av => { av.expressions.push({ id: exId, name: name.slice(0, 40), key: '', idle: '', talking: '' }); });
      l4.events[m.key].expr = exId; renderReacts(); save();
      toast('Expresión creada: ahora sube sus imágenes.');
    } else if (tb && !tb.disabled) {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/png,image/gif,image/webp,image/jpeg' });
      input.onchange = run(async () => {
        const f = input.files[0]; if (!f) return;
        const u = await uploadFile(f);
        const exId = l4.events[tb.dataset.k].expr;
        await editAvatar(id, av => { const ex = av.expressions.find(x => x.id === exId); if (ex) ex[tb.dataset.slot] = u; });
        toast('Imagen guardada.');
      });
      input.click();
    }
  }));

  function fill() {
    if (!l4) return;
    $('#l4-enabled').checked = l4.enabled;
    if (document.activeElement !== $('#l4-vol')) $('#l4-vol').value = l4.volume;
    if (document.activeElement !== $('#l4-mvol')) $('#l4-mvol').value = l4.musicVolume;
    renderSounds(); renderReacts(); fillLive();
  }
  function onMessage(msg) {
    if ((msg.type === 'snapshot' || msg.type === 'config') && msg.config) {
      avatars = msg.config.avatars || [];
      if (msg.config.games?.l4d2 && !save.pending()) l4 = structuredClone(msg.config.games.l4d2);
      fill();
    }
    if (msg.type === 'snapshot' && msg.l4d2) { info = { ...info, ...msg.l4d2 }; fillLive(); }
    if (msg.type === 'l4d2Event' && msg.key !== 'stop') { lastEvent = { key: msg.key, at: msg.at || Date.now() }; if (!msg.test) info = { ...info, active: true }; fillLive(); }
    if (msg.type === 'l4d2Hello') { info = { ...info, active: true }; fillLive(); }
  }
  return { onMessage };
}
