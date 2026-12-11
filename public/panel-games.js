// Panel: juegos (peleas de espectadores) e iconos para las recompensas.
import { REWARD_ICONS } from '/shared/reward-icons.js';
import { createDotaMore } from '/panel-dota-more.js';

export function createGamesUi({ api, toast, run, esc, copy, debounce, obsConnected, uploadFile, editAvatar }) {
  const $ = s => document.querySelector(s);
  let games = null;
  const save = debounce(() => api('PUT', '/api/games', { fight: games.fight, dota2: games.dota2 }).catch(e => toast(e.message, true)), 400);
  const binds = [
    ['#gm-enabled', 'enabled', 'check'], ['#gm-reward', 'reward', 'text'], ['#gm-chat', 'chatChallenge', 'check'], ['#gm-cmd', 'command', 'text'],
    ['#gm-stats', 'statsCommand', 'text'], ['#gm-cd', 'cooldownSec', 'num'], ['#gm-auto', 'autoEveryMin', 'num'], ['#gm-pos', 'position', 'text'],
    ['#gm-scale', 'scale', 'num'], ['#gm-rksec', 'rankingSec', 'num'], ['#gm-rksize', 'rankingSize', 'num'], ['#gm-sound', 'sound', 'check'], ['#gm-announce', 'announce', 'check'],
    ['#gm-auto-max', 'autoMaxMin', 'num'], ['#gm-only-live', 'onlyLive', 'check'], ['#gm-delay', 'liveDelayMin', 'num'],
    ['#gm-theme', 'theme', 'text'], ['#gm-dark', 'darkHumor', 'check'], ['#gm-blood', 'blood', 'check']
  ];
  let stream = null;
  const PRESETS = ['0', '5', '10', '15', '20', '30', '45', '60'];
  $('#gm-auto-preset').addEventListener('change', e => {
    if (!games) return;
    if (e.target.value !== 'custom') { games.fight.autoEveryMin = Number(e.target.value); save(); }
    fillAuto(true);
  });
  // Estado de las automáticas con lo que sabemos del directo.
  function fillAuto(fromPreset = false) {
    if (!games) return;
    const f = games.fight, v = String(f.autoEveryMin);
    if (!fromPreset) $('#gm-auto-preset').value = PRESETS.includes(v) ? v : 'custom';
    $('#gm-auto-row').hidden = $('#gm-auto-preset').value !== 'custom';
    $('#gm-delay-row').hidden = !f.onlyLive;
    const pill = $('#gm-auto-state'), note = $('#gm-auto-note');
    const range = f.autoMaxMin > f.autoEveryMin ? `entre ${f.autoEveryMin} y ${f.autoMaxMin} min` : `cada ${f.autoEveryMin} min`;
    if (!f.enabled || !f.autoEveryMin) { pill.textContent = 'Apagadas'; pill.className = 'pill'; note.textContent = ''; return; }
    if (d2playing) { pill.textContent = 'En pausa: jugando Dota 2'; pill.className = 'pill warn'; note.textContent = 'Vuelven solas al terminar la partida.'; return; }
    const known = stream && (stream.twitch || stream.kick);
    if (f.onlyLive && known && !stream.live) { pill.textContent = 'Esperando el directo'; pill.className = 'pill'; note.textContent = `Empezarán ${f.liveDelayMin ? `${f.liveDelayMin} min después de` : 'al'} empezar el directo, y luego ${range}.`; return; }
    if (f.onlyLive && known && stream.live && Date.now() - stream.startedAt < f.liveDelayMin * 60000) {
      const at = new Date(stream.startedAt + f.liveDelayMin * 60000);
      pill.textContent = `Desde las ${at.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`; pill.className = 'pill';
      note.textContent = `El directo acaba de empezar: la primera pelea llegará pasados ${f.liveDelayMin} min, y luego ${range}.`; return;
    }
    pill.textContent = 'Activas'; pill.className = 'pill ok';
    note.textContent = `Una pelea ${range} si hay al menos dos personas que escribieron en los últimos 15 minutos.${f.onlyLive && !known ? ' (No se sabe si estás en directo: inicia sesión en Twitch o conecta Kick.)' : ''}`;
  }
  for (const [sel, key, kind] of binds) {
    const el = $(sel);
    el.addEventListener(kind === 'check' || el.tagName === 'SELECT' ? 'change' : 'input', () => {
      if (!games) return;
      const v = kind === 'check' ? el.checked : kind === 'num' ? Number(el.value) : el.value;
      if (kind === 'num' && !Number.isFinite(v)) return;
      games.fight[key] = v;
      help(); fillAuto();
      save();
    });
  }
  function help() {
    const f = games.fight;
    $('#gm-help').textContent = `En el chat: «${f.command}» reta a alguien al azar, «${f.command} @nombre» a esa persona. «${f.statsCommand}» dice cuántas peleas ganó y cuántas hizo (o «${f.statsCommand} @nombre»). Los mods y tú no tenéis espera.`;
  }
  function fill() {
    for (const [sel, key, kind] of binds) {
      const el = $(sel);
      if (document.activeElement === el) continue;
      if (kind === 'check') el.checked = !!games.fight[key]; else el.value = games.fight[key] ?? '';
    }
    help(); fillAuto();
  }

  // ---------------- ranking ----------------
  async function loadRanking() {
    try {
      const r = await api('GET', '/api/games/ranking');
      $('#gm-total').textContent = r.total ? `${r.total} ${r.total === 1 ? 'persona' : 'personas'}` : '';
      $('#gm-rank').innerHTML = r.ranking.length ? r.ranking.map((u, i) => `<div class="r"><span class="pos">${i + 1}</span>${u.avatar ? `<img src="${esc(u.avatar)}" alt="" referrerpolicy="no-referrer">` : `<span class="ini">${esc((u.name || '?')[0].toUpperCase())}</span>`}
        <b>${esc(u.name)}</b><span><b class="w">${u.wins}</b> victorias</span><span class="muted small">${u.fights} peleas · ${Math.round((u.wins / u.fights) * 100)} %</span></div>`).join('')
        : '<p class="small muted">Todavía no hay peleas.</p>';
    } catch { /* sin servidor */ }
  }
  $('#gm-reset').onclick = run(async () => {
    if (!confirm('¿Borrar todas las victorias y peleas? No se puede deshacer.')) return;
    await api('DELETE', '/api/games/stats');
    loadRanking();
  });
  $('#gm-fight').onclick = run(async () => {
    await api('POST', '/api/games/fight', { a: $('#gm-a').value, b: $('#gm-b').value });
    toast('¡Pelea en marcha!');
  });

  // vista previa: la misma fuente de OBS con fondo
  new MutationObserver(() => {
    const on = $('#page-games').classList.contains('active');
    if (on && !$('#gm-preview').getAttribute('src')) { $('#gm-preview').src = '/games.html?demo=1&sound=0'; loadRanking(); }
    else if (!on) $('#gm-preview').removeAttribute('src');
  }).observe($('#page-games'), { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(() => { if ($('#page-dota2').classList.contains('active')) loadDota(true); })
    .observe($('#page-dota2'), { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(() => {
    const on = $('#sub-d2-hud').classList.contains('active');
    if (on && !$('#d2-preview').getAttribute('src')) $('#d2-preview').src = '/dota.html?demo=1';
    else if (!on) $('#d2-preview').removeAttribute('src');
  }).observe($('#sub-d2-hud'), { attributes: true, attributeFilter: ['class'] });

  const url = () => `${location.origin}/games.html`;
  $('#gm-url').value = url();
  $('#gm-copy').onclick = () => copy(url());
  $('#gm-open').onclick = () => window.open(url(), '_blank');
  $('#gm-obs').onclick = run(async () => {
    if (!obsConnected()) { toast('Primero conecta OBS en Conexiones → OBS (o copia la URL a mano).', true); return; }
    const r = await api('POST', '/api/obs/add-source', { kind: 'games' });
    toast(`${r.created ? 'Añadida' : 'Actualizada'} “${r.name}” en “${r.sceneName}”`);
  });

  // ---------------- Dota 2 ----------------
  let avatars = [], throwItems = [], wheels = [], d2status = null, d2setup = null, d2pred = null, d2predProblem = '', d2playing = false;
  const d2 = () => games?.dota2;
  const more = createDotaMore({ api, toast, run, esc, copy, uploadFile, d2, save });
  const exprOpts = (a, cur) => `<option value="">— No cambiar —</option>` + (a?.expressions || []).map(e => `<option value="${esc(e.id)}"${e.id === cur ? ' selected' : ''}>${esc(e.name)}</option>`).join('');
  function fillDota() {
    const c = d2();
    if (!c) return;
    if (document.activeElement !== $('#d2-enabled')) $('#d2-enabled').checked = c.enabled;
    if (document.activeElement !== $('#d2-react')) $('#d2-react').value = c.reactSec;
    if (document.activeElement !== $('#d2-end')) $('#d2-end').value = c.endSec;
    $('#d2-avatar').innerHTML = `<option value="">— Elige un avatar —</option>` + avatars.map(a => `<option value="${esc(a.id)}"${a.id === c.avatarId ? ' selected' : ''}>${esc(a.name)}</option>`).join('');
    const a = avatars.find(x => x.id === c.avatarId);
    renderReacts(a, c);
    // fase 2 y 3
    const setVal = (sel, v, prop = 'value') => { const el = $(sel); if (document.activeElement !== el) el[prop] = v; };
    setVal('#d2-alerts', c.alerts, 'checked'); setVal('#d2-chat', c.chat, 'checked'); setVal('#d2-announce', c.announce, 'checked');
    setVal('#d2-pause', c.pauseFights, 'checked'); setVal('#d2-pred', c.predictions, 'checked');
    setVal('#d2-cmd-kda', c.kdaCommand); setVal('#d2-cmd-hero', c.heroCommand); setVal('#d2-cmd-score', c.scoreCommand);
    setVal('#d2-pred-title', c.predictionTitle); setVal('#d2-pred-win', c.predictionWindowSec);
    setVal('#d2-hud-pos', c.hud.position); setVal('#d2-hud-scale', c.hud.scale);
    setVal('#d2-hud-gpm', c.hud.gpm, 'checked'); setVal('#d2-hud-lh', c.hud.lastHits, 'checked'); setVal('#d2-hud-clock', c.hud.clock, 'checked');
    $('#d2-throw').innerHTML = `<option value="">— Nada —</option>` + throwItems.map(t => `<option value="${esc(t.id)}"${t.id === c.deathThrow ? ' selected' : ''}>${esc(t.name)}</option>`).join('');
    $('#d2-wheel').innerHTML = `<option value="">— Ninguna —</option>` + wheels.map(w => `<option value="${esc(w.id)}"${w.id === c.loseWheel ? ' selected' : ''}>${esc(w.name || w.title || 'Ruleta')}</option>`).join('');
    fillPred();
    more.fill();
    $('#d2-help').textContent = !a ? (avatars.length ? 'Elige primero el avatar que reacciona.' : 'Crea primero un avatar en PNGTuber → Avatares.')
      : 'Las imágenes: la de la izquierda es en silencio y la de la derecha hablando (si la dejas vacía, usa la de silencio). También se editan en Avatares → Expresiones.';
  }
  function fillDotaStatus() {
    const s = d2status, pill = $('#d2-pill'), live = $('#d2-live');
    if (!s?.receiving) {
      pill.textContent = 'Sin datos'; pill.className = 'pill';
      live.textContent = s?.lastAt ? `Último envío de Dota 2: ${new Date(s.lastAt).toLocaleTimeString('es-ES')}.` : 'Dota 2 todavía no ha enviado nada (¿está abierto con la opción de lanzamiento?).';
      return;
    }
    pill.textContent = 'Recibiendo datos'; pill.className = 'pill ok';
    if (s.spectating) live.textContent = 'Estás observando una partida: las reacciones solo funcionan cuando juegas tú.';
    else if (s.hero) live.textContent = `${s.hero} · ${s.kills}/${s.deaths}/${s.assists}${s.streak >= 2 ? ` · racha de ${s.streak}` : ''}${s.alive ? '' : ` · 💀 muerto${s.respawn ? ` (${s.respawn} s)` : ''}`}`;
    else live.textContent = s.inMatch ? 'En partida (eligiendo héroe)…' : 'Dota 2 abierto, fuera de partida.';
  }
  function fillSetup() {
    const st = d2setup;
    if (!st) return;
    const cfgState = $('#d2-cfg-state');
    if (!st.steam) cfgState.textContent = '❌ No se encontró Steam: instálalo a mano (abajo).';
    else if (!st.dota) cfgState.textContent = '❌ No se encontró Dota 2 en tus bibliotecas de Steam: instálalo a mano (abajo).';
    else cfgState.textContent = st.cfg === 'ok' ? '✅ Archivo de Onda Studio instalado en Dota 2.' : st.cfg === 'outdated' ? '⚠️ El archivo está desactualizado: vuelve a instalarlo.' : 'Falta instalar el archivo de Onda Studio en Dota 2.';
    $('#d2-install').textContent = st.cfg === 'ok' ? 'Reinstalar' : 'Instalar en Dota 2';
    $('#d2-install').disabled = !st.dota;
    $('#d2-opt-state').textContent = st.launchOption === true ? '✅ ya está puesta' : st.launchOption === false ? '⚠️ todavía no está puesta' : '';
  }
  function fillPred() {
    const pill = $('#d2-pred-pill'), p = d2pred || { state: 'idle' };
    const txt = { idle: '', open: 'Abierta', won: 'Resuelta: ganó', lost: 'Resuelta: perdió', canceled: 'Cancelada', error: 'Error' }[p.state] || '';
    pill.textContent = txt; pill.hidden = !txt;
    pill.className = 'pill' + (p.state === 'open' ? ' live' : p.state === 'error' ? ' bad' : p.state === 'idle' ? '' : ' ok');
    $('#d2-pred-note').textContent = p.state === 'error' ? p.error
      : d2predProblem || 'Opciones: «Sí, gana» y «No, pierde». Si cierras Dota 2 o empiezas otra partida sin terminar, se cancela y se devuelven los puntos. Solo para afiliados y partners.';
  }
  async function loadDota(refresh = false) {
    try {
      const r = await api('GET', `/api/dota2${refresh ? '?refresh=1' : ''}`);
      d2status = r.status; d2setup = r.setup; $('#d2-cfg-text').value = r.cfgText;
      d2pred = r.prediction; d2predProblem = r.predictionProblem; fillPred();
      fillDotaStatus(); fillSetup();
    } catch { /* sin servidor */ }
  }
  // ---- reacciones: elegir, crear y subir imágenes de expresiones sin salir de aquí ----
  const REACTS = [
    ['death', 'Al morir', 'hasta reaparecer', 'Muerto'], ['kill', 'Asesinato', 'unos segundos', 'Asesino'],
    ['multikill', 'Multi-kill', '2 o más seguidos', 'Imparable'], ['win', 'Victoria', 'al ganar', 'Feliz'], ['lose', 'Derrota', 'al perder', 'Triste']
  ];
  let reactKey = '';
  function renderReacts(a, c) {
    const box = $('#d2-exprs');
    const key = JSON.stringify([a?.id, a?.expressions, REACTS.map(r => c[r[0]])]);
    if (key === reactKey && box.childElementCount) return; // no rehacer mientras eliges
    reactKey = key;
    box.innerHTML = REACTS.map(([k, label, sub]) => {
      const ex = a?.expressions?.find(e => e.id === c[k]);
      const th = (slot, name) => `<button type="button" class="thumb${ex?.[slot] ? ' has' : ''}" data-k="${k}" data-slot="${slot}" title="${ex ? `Subir imagen ${name}` : 'Elige o crea primero una expresión'}"${ex ? '' : ' disabled'}><i${ex?.[slot] ? ` style="background-image:url('${esc(ex[slot])}')"` : ''}>＋</i><span>${name}</span></button>`;
      return `<div class="d2-react${a ? '' : ' disabled'}">
        <div class="lbl">${label}<small>${sub}</small></div>
        <div class="pick"><select data-k="${k}"${a ? '' : ' disabled'}>${exprOpts(a, c[k])}</select><button type="button" class="btn sm" data-new="${k}"${a ? '' : ' disabled'} title="Crear una expresión nueva para esto">+ Nueva</button></div>
        <div class="imgs">${th('idle', 'callado')}${th('talking', 'hablando')}</div>
      </div>`;
    }).join('');
  }
  $('#d2-exprs').addEventListener('change', e => { const sel = e.target.closest('select[data-k]'); if (sel) setD2(sel.dataset.k, sel.value); });
  $('#d2-exprs').addEventListener('click', run(async e => {
    const nb = e.target.closest('[data-new]'), tb = e.target.closest('.thumb');
    const c = d2(), id = c?.avatarId;
    if (!id) return;
    if (nb) {
      const r = REACTS.find(x => x[0] === nb.dataset.new);
      const name = prompt('Nombre de la nueva expresión:', `Dota · ${r[3]}`);
      if (!name) return;
      const exId = `x${Math.random().toString(36).slice(2, 9)}`;
      await editAvatar(id, av => { av.expressions.push({ id: exId, name: name.slice(0, 40), key: '', idle: '', talking: '' }); });
      setD2(r[0], exId);
      toast('Expresión creada: ahora sube sus imágenes.');
    } else if (tb && !tb.disabled) {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/png,image/gif,image/webp,image/jpeg' });
      input.onchange = run(async () => {
        const f = input.files[0];
        if (!f) return;
        const url = await uploadFile(f);
        const exId = d2()[tb.dataset.k];
        await editAvatar(id, av => { const ex = av.expressions.find(x => x.id === exId); if (ex) ex[tb.dataset.slot] = url; });
        toast('Imagen guardada.');
      });
      input.click();
    }
  }));

  const setD2 = (k, v) => { if (!d2()) return; d2()[k] = v; fillDota(); save(); };
  $('#d2-enabled').addEventListener('change', e => setD2('enabled', e.target.checked));
  $('#d2-avatar').addEventListener('change', e => {
    if (!d2()) return;
    Object.assign(d2(), { avatarId: e.target.value, death: '', kill: '', multikill: '', win: '', lose: '' });
    fillDota(); save();
  });
  $('#d2-react').addEventListener('input', e => { const n = Number(e.target.value); if (n >= 1) { d2().reactSec = n; save(); } });
  $('#d2-end').addEventListener('input', e => { const n = Number(e.target.value); if (n >= 1) { d2().endSec = n; save(); } });
  const bindD2 = (sel, key, kind = 'text', obj = () => d2()) => {
    const el = $(sel);
    el.addEventListener(kind === 'check' || el.tagName === 'SELECT' ? 'change' : 'input', () => {
      if (!d2()) return;
      const v = kind === 'check' ? el.checked : kind === 'num' ? Number(el.value) : el.value;
      if (kind === 'num' && !Number.isFinite(v)) return;
      obj()[key] = v; save();
    });
  };
  bindD2('#d2-alerts', 'alerts', 'check'); bindD2('#d2-chat', 'chat', 'check'); bindD2('#d2-announce', 'announce', 'check');
  bindD2('#d2-pause', 'pauseFights', 'check'); bindD2('#d2-pred', 'predictions', 'check');
  bindD2('#d2-cmd-kda', 'kdaCommand'); bindD2('#d2-cmd-hero', 'heroCommand'); bindD2('#d2-cmd-score', 'scoreCommand');
  bindD2('#d2-pred-title', 'predictionTitle'); bindD2('#d2-pred-win', 'predictionWindowSec', 'num');
  bindD2('#d2-throw', 'deathThrow'); bindD2('#d2-wheel', 'loseWheel');
  const hudObj = () => d2().hud;
  bindD2('#d2-hud-pos', 'position', 'text', hudObj); bindD2('#d2-hud-scale', 'scale', 'num', hudObj);
  bindD2('#d2-hud-gpm', 'gpm', 'check', hudObj); bindD2('#d2-hud-lh', 'lastHits', 'check', hudObj); bindD2('#d2-hud-clock', 'clock', 'check', hudObj);
  $('#d2-pred-open').onclick = run(async () => { await save.flush?.(); d2pred = await api('POST', '/api/dota2/prediction/open'); fillPred(); toast('Predicción abierta en Twitch.'); });
  $('#d2-pred-cancel').onclick = run(async () => { d2pred = await api('POST', '/api/dota2/prediction/cancel'); fillPred(); });
  const d2url = () => `${location.origin}/dota.html`;
  $('#d2-url').value = d2url();
  $('#d2-copy').onclick = () => copy(d2url());
  $('#d2-open').onclick = () => window.open(d2url(), '_blank');
  $('#d2-obs').onclick = run(async () => {
    if (!obsConnected()) { toast('Primero conecta OBS en Conexiones → OBS (o copia la URL a mano).', true); return; }
    const r = await api('POST', '/api/obs/add-source', { kind: 'dota' });
    toast(`${r.created ? 'Añadida' : 'Actualizada'} “${r.name}” en “${r.sceneName}”`);
  });
  $('#d2-install').onclick = run(async () => {
    d2setup = await api('POST', '/api/dota2/install'); fillSetup();
    toast('Instalado. Si Dota 2 estaba abierto, reinícialo.');
  });
  $('#d2-copy-opt').onclick = () => copy('-gamestateintegration');
  $('#d2-copy-cfg').onclick = () => copy($('#d2-cfg-text').value);
  for (const b of document.querySelectorAll('[data-d2]')) b.onclick = run(async () => {
    await save.flush?.();
    await api('POST', '/api/dota2/simulate', { event: b.dataset.d2 });
  });

  // ---------------- iconos de recompensas ----------------
  $('#reward-icons').innerHTML = REWARD_ICONS.map(i => `<a href="/rewards/${i.file}.png" download="${i.file}.png" title="Descargar PNG de 112×112"><img src="/rewards/${i.file}.svg" alt="">${esc(i.label)}</a>`).join('');

  function onMessage(msg) {
    more.onMessage(msg);
    if ((msg.type === 'snapshot' || msg.type === 'config') && msg.config) {
      avatars = msg.config.avatars || [];
      throwItems = msg.config.throws?.items || []; wheels = msg.config.wheels?.items || [];
      if (msg.config.games && !save.pending()) { games = structuredClone(msg.config.games); fill(); }
      fillDota();
    }
    if (msg.type === 'snapshot' && msg.dota2Status) { d2status = msg.dota2Status; fillDotaStatus(); }
    if (msg.type === 'dota2Status') { d2status = msg.status; fillDotaStatus(); }
    if (msg.type === 'snapshot' && msg.dota2Prediction) { d2pred = msg.dota2Prediction; fillPred(); }
    if (msg.type === 'dota2Prediction') { d2pred = msg.status; fillPred(); }
    if (msg.type === 'snapshot') { d2playing = !!msg.dota2Playing; fillAuto(); }
    if (msg.type === 'dota2Playing') { d2playing = msg.playing; fillAuto(); }
    if (msg.type === 'fightEnd' && $('#page-games').classList.contains('active')) loadRanking();
    if (msg.type === 'snapshot' && msg.streamStatus) { stream = msg.streamStatus; fillAuto(); }
    if (msg.type === 'streamStatus') { stream = msg.status; fillAuto(); }
    if (msg.type === 'gamesAnnounce' && !msg.ok) toast('No se pudo anunciar al ganador en Twitch: inicia sesión en Conexiones → Twitch y activa «Leer el chat» en Conexiones → Twitch.', true);
  }
  return { onMessage };
}
