// Panel: juegos (peleas de espectadores) e iconos para las recompensas.
import { REWARD_ICONS } from '/shared/reward-icons.js';

export function createGamesUi({ api, toast, run, esc, copy, debounce, obsConnected }) {
  const $ = s => document.querySelector(s);
  let games = null;
  const save = debounce(() => api('PUT', '/api/games', games).catch(e => toast(e.message, true)), 400);
  const binds = [
    ['#gm-enabled', 'enabled', 'check'], ['#gm-reward', 'reward', 'text'], ['#gm-chat', 'chatChallenge', 'check'], ['#gm-cmd', 'command', 'text'],
    ['#gm-stats', 'statsCommand', 'text'], ['#gm-cd', 'cooldownSec', 'num'], ['#gm-auto', 'autoEveryMin', 'num'], ['#gm-pos', 'position', 'text'],
    ['#gm-scale', 'scale', 'num'], ['#gm-rksec', 'rankingSec', 'num'], ['#gm-rksize', 'rankingSize', 'num'], ['#gm-sound', 'sound', 'check'], ['#gm-announce', 'announce', 'check'],
    ['#gm-auto-max', 'autoMaxMin', 'num'], ['#gm-only-live', 'onlyLive', 'check'], ['#gm-delay', 'liveDelayMin', 'num']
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
    if (on && !$('#gm-preview').getAttribute('src')) { $('#gm-preview').src = '/games.html?demo=1&sound=0'; loadRanking(); loadDota(true); }
    else if (!on) $('#gm-preview').removeAttribute('src');
  }).observe($('#page-games'), { attributes: true, attributeFilter: ['class'] });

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
  let avatars = [], d2status = null, d2setup = null;
  const d2 = () => games?.dota2;
  const exprOpts = (a, cur) => `<option value="">— No cambiar —</option>` + (a?.expressions || []).map(e => `<option value="${esc(e.id)}"${e.id === cur ? ' selected' : ''}>${esc(e.name)}</option>`).join('');
  function fillDota() {
    const c = d2();
    if (!c) return;
    if (document.activeElement !== $('#d2-enabled')) $('#d2-enabled').checked = c.enabled;
    if (document.activeElement !== $('#d2-react')) $('#d2-react').value = c.reactSec;
    if (document.activeElement !== $('#d2-end')) $('#d2-end').value = c.endSec;
    $('#d2-avatar').innerHTML = `<option value="">— Elige un avatar —</option>` + avatars.map(a => `<option value="${esc(a.id)}"${a.id === c.avatarId ? ' selected' : ''}>${esc(a.name)}</option>`).join('');
    const a = avatars.find(x => x.id === c.avatarId);
    for (const sel of document.querySelectorAll('#d2-exprs select')) { sel.innerHTML = exprOpts(a, c[sel.dataset.k]); sel.disabled = !a; }
    $('#d2-help').textContent = !a ? 'Elige el avatar y luego qué expresión poner en cada momento.'
      : !a.expressions?.length ? `«${a.name}» no tiene expresiones: créalas en Avatares → Expresiones (por ejemplo «Muerto», «Feliz», «Enfadado»).` : '';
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
  async function loadDota(refresh = false) {
    try {
      const r = await api('GET', `/api/dota2${refresh ? '?refresh=1' : ''}`);
      d2status = r.status; d2setup = r.setup; $('#d2-cfg-text').value = r.cfgText;
      fillDotaStatus(); fillSetup();
    } catch { /* sin servidor */ }
  }
  const setD2 = (k, v) => { if (!d2()) return; d2()[k] = v; fillDota(); save(); };
  $('#d2-enabled').addEventListener('change', e => setD2('enabled', e.target.checked));
  $('#d2-avatar').addEventListener('change', e => {
    if (!d2()) return;
    Object.assign(d2(), { avatarId: e.target.value, death: '', kill: '', multikill: '', win: '', lose: '' });
    fillDota(); save();
  });
  for (const sel of document.querySelectorAll('#d2-exprs select')) sel.addEventListener('change', () => setD2(sel.dataset.k, sel.value));
  $('#d2-react').addEventListener('input', e => { const n = Number(e.target.value); if (n >= 1) { d2().reactSec = n; save(); } });
  $('#d2-end').addEventListener('input', e => { const n = Number(e.target.value); if (n >= 1) { d2().endSec = n; save(); } });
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
    if ((msg.type === 'snapshot' || msg.type === 'config') && msg.config) {
      avatars = msg.config.avatars || [];
      if (msg.config.games && !save.pending()) { games = structuredClone(msg.config.games); fill(); }
      fillDota();
    }
    if (msg.type === 'snapshot' && msg.dota2Status) { d2status = msg.dota2Status; fillDotaStatus(); }
    if (msg.type === 'dota2Status') { d2status = msg.status; fillDotaStatus(); }
    if (msg.type === 'fightEnd' && $('#page-games').classList.contains('active')) loadRanking();
    if (msg.type === 'snapshot' && msg.streamStatus) { stream = msg.streamStatus; fillAuto(); }
    if (msg.type === 'streamStatus') { stream = msg.status; fillAuto(); }
    if (msg.type === 'gamesAnnounce' && !msg.ok) toast('No se pudo anunciar al ganador en Twitch: inicia sesión en Conexiones → Twitch y activa «Leer el chat» en Chat en pantalla.', true);
  }
  return { onMessage };
}
