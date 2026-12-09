// Panel: juegos (peleas de espectadores) e iconos para las recompensas.
import { REWARD_ICONS } from '/shared/reward-icons.js';

export function createGamesUi({ api, toast, run, esc, copy, debounce, obsConnected }) {
  const $ = s => document.querySelector(s);
  let games = null;
  const save = debounce(() => api('PUT', '/api/games', games).catch(e => toast(e.message, true)), 400);
  const binds = [
    ['#gm-enabled', 'enabled', 'check'], ['#gm-reward', 'reward', 'text'], ['#gm-chat', 'chatChallenge', 'check'], ['#gm-cmd', 'command', 'text'],
    ['#gm-stats', 'statsCommand', 'text'], ['#gm-cd', 'cooldownSec', 'num'], ['#gm-auto', 'autoEveryMin', 'num'], ['#gm-pos', 'position', 'text'],
    ['#gm-scale', 'scale', 'num'], ['#gm-rksec', 'rankingSec', 'num'], ['#gm-rksize', 'rankingSize', 'num'], ['#gm-sound', 'sound', 'check'], ['#gm-announce', 'announce', 'check']
  ];
  for (const [sel, key, kind] of binds) {
    const el = $(sel);
    el.addEventListener(kind === 'check' || el.tagName === 'SELECT' ? 'change' : 'input', () => {
      if (!games) return;
      const v = kind === 'check' ? el.checked : kind === 'num' ? Number(el.value) : el.value;
      if (kind === 'num' && !Number.isFinite(v)) return;
      games.fight[key] = v;
      help();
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
    help();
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

  const url = () => `${location.origin}/games.html`;
  $('#gm-url').value = url();
  $('#gm-copy').onclick = () => copy(url());
  $('#gm-open').onclick = () => window.open(url(), '_blank');
  $('#gm-obs').onclick = run(async () => {
    if (!obsConnected()) { toast('Primero conecta OBS en Conexiones → OBS (o copia la URL a mano).', true); return; }
    const r = await api('POST', '/api/obs/add-source', { kind: 'games' });
    toast(`${r.created ? 'Añadida' : 'Actualizada'} “${r.name}” en “${r.sceneName}”`);
  });

  // ---------------- iconos de recompensas ----------------
  $('#reward-icons').innerHTML = REWARD_ICONS.map(i => `<a href="/rewards/${i.file}.png" download="${i.file}.png" title="Descargar PNG de 112×112"><img src="/rewards/${i.file}.svg" alt="">${esc(i.label)}</a>`).join('');

  function onMessage(msg) {
    if ((msg.type === 'snapshot' || msg.type === 'config') && msg.config?.games && !save.pending()) { games = structuredClone(msg.config.games); fill(); }
    if (msg.type === 'fightEnd' && $('#page-games').classList.contains('active')) loadRanking();
  }
  return { onMessage };
}
