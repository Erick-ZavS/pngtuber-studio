// Panel: metas (barras de bits/KICKs/subs/seguidores o a mano) con celebración al llegar.
import { normalizeGoal, newGoal, GOAL_STYLES } from '/shared/defaults.js';

const STYLE_NAMES = { candy: 'Caramelo', glass: 'Cristal', neon: 'Neón', minimal: 'Mínimo', retro: 'Retro', pill: 'Píldora' };
const SOURCE_NAMES = { donations: 'Bits + KICKs', bits: 'Solo bits (Twitch)', kicks: 'Solo KICKs (Kick)', subs: 'Subs y regalos', follows: 'Seguidores', dota_kills: 'Asesinatos en Dota 2', manual: 'A mano (personalizada)' };

export function createGoalsUi({ api, toast, run, esc, copy, debounce, obsConnected }) {
  const $ = s => document.querySelector(s);
  let items = [], sel = '';
  const save = debounce(() => api('PUT', '/api/goals', { items }).catch(e => toast(e.message, true)), 450);
  const cur = () => items.find(g => g.id === sel) || null;
  const fmt = n => (Math.round(n * 100) / 100).toLocaleString('es-ES');

  // ---------- lista ----------
  function renderList() {
    if (!items.some(g => g.id === sel)) sel = items[0]?.id || '';
    $('#gl-list').innerHTML = items.length ? items.map(g => {
      const p = Math.max(0, Math.min(100, (g.current / g.target) * 100));
      return `<button class="gl-item ${g.id === sel ? 'sel' : ''}" data-id="${esc(g.id)}">
        <span class="gl-top"><b>${esc(g.name)}</b>${g.visible ? '' : '<span class="pill">Oculta</span>'}${g.current >= g.target ? '<span class="pill ok">¡Conseguida!</span>' : ''}</span>
        <span class="gl-bar"><i style="width:${p}%;background:linear-gradient(90deg,${g.color},${g.color2})"></i></span>
        <small>${esc(g.prefix)}${fmt(g.current)} / ${esc(g.prefix)}${fmt(g.target)} ${esc(g.unit)} · ${esc(SOURCE_NAMES[g.source])}</small>
      </button>`;
    }).join('') : '<p class="small muted">Todavía no hay metas.</p>';
    $('#gl-editor').hidden = !cur();
  }
  $('#gl-list').addEventListener('click', e => {
    const b = e.target.closest('[data-id]');
    if (!b) return;
    sel = b.dataset.id;
    renderList(); fill();
  });
  $('#gl-add').onclick = () => add({ name: 'Meta de bits y KICKs', source: 'donations', target: 5000 });
  $('#gl-add-manual').onclick = () => add({ name: 'Meta personalizada', source: 'manual', target: 100, unit: '', style: 'pill', color: '#21c58e', color2: '#46d4ff' });
  function add(o) {
    if (items.length >= 12) { toast('Máximo 12 metas.', true); return; }
    const g = newGoal(o);
    items.push(g);
    sel = g.id;
    renderList(); fill(); save();
  }
  $('#gl-del').onclick = () => {
    const g = cur();
    if (!g || !confirm(`¿Borrar la meta «${g.name}»?`)) return;
    items = items.filter(x => x !== g);
    renderList(); fill(); save();
  };

  // ---------- editor ----------
  const binds = [
    ['#gl-name', 'name', 'text'], ['#gl-visible', 'visible', 'check'], ['#gl-source', 'source', 'text'], ['#gl-target', 'target', 'num'],
    ['#gl-unit', 'unit', 'text'], ['#gl-prefix', 'prefix', 'text'], ['#gl-when', 'whenReached', 'text'], ['#gl-party', 'celebrateSec', 'num'],
    ['#gl-sound', 'sound', 'check'], ['#gl-nums', 'showNumbers', 'check'], ['#gl-pct', 'showPercent', 'check'], ['#gl-last', 'showLast', 'check'],
    ['#gl-color', 'color', 'text'], ['#gl-color2', 'color2', 'text'], ['#gl-pos', 'position', 'text'], ['#gl-width', 'width', 'num'],
    ['#gl-scale', 'scale', 'num'], ['#gl-offy', 'offsetY', 'num']
  ];
  for (const [s, key, kind] of binds) {
    const el = $(s);
    el.addEventListener(kind === 'check' || el.tagName === 'SELECT' ? 'change' : 'input', () => {
      const g = cur();
      if (!g) return;
      const v = kind === 'check' ? el.checked : kind === 'num' ? Number(el.value) : el.value;
      if (kind === 'num' && !Number.isFinite(v)) return;
      // Al cambiar la fuente, la unidad por defecto cambia con ella (si no la habías escrito tú).
      if (key === 'source') {
        const before = normalizeGoal({ source: g.source }).unit;
        if (!g.unit || g.unit === before) g.unit = normalizeGoal({ source: v }).unit;
      }
      g[key] = v;
      Object.assign(g, normalizeGoal(g));
      renderList(); fillProgress();
      if (key === 'source' || key === 'unit') fill();
      save();
    });
  }
  $('#gl-styles').innerHTML = GOAL_STYLES.map(s => `<button class="style-chip" data-style="${s}">${STYLE_NAMES[s]}</button>`).join('');
  $('#gl-styles').addEventListener('click', e => {
    const b = e.target.closest('[data-style]'), g = cur();
    if (!b || !g) return;
    g.style = b.dataset.style;
    fill(); save();
  });

  function fill() {
    const g = cur();
    if (!g) return;
    for (const [s, key, kind] of binds) {
      const el = $(s);
      if (document.activeElement === el) continue;
      if (kind === 'check') el.checked = !!g[key]; else el.value = g[key] ?? '';
    }
    $('#gl-styles').querySelectorAll('[data-style]').forEach(b => b.classList.toggle('on', b.dataset.style === g.style));
    $('#gl-source-note').textContent = g.source === 'manual'
      ? 'No suma nada sola: súmale con los botones de abajo o desde el Stream Deck.'
      : g.source === 'dota_kills' ? 'Suma 1 por cada asesinato tuyo en Dota 2 (con Dota 2 activado en Juegos AAA → Dota 2). También puedes sumar a mano.'
      : g.source === 'donations' ? 'Suma los bits de Twitch y los KICKs de Kick (1 bit = 1 KICK). También puedes sumar a mano.'
      : 'Suma sola con cada alerta real (las pruebas no cuentan). También puedes sumar a mano.';
    fillProgress();
    const u = `${location.origin}/goals.html?id=${encodeURIComponent(g.id)}`;
    $('#gl-url-one').value = u;
    $('#gl-deck').innerHTML = ['add?n=1', 'add?n=10', 'sub?n=1', 'reset', 'toggle', 'celebrate']
      .map(a => `<code>${esc(`${location.origin}/api/trigger/goal/${g.id}/${a}`)}</code>`).join('');
    const src = `/goals.html?bg=1&sound=0&id=${encodeURIComponent(g.id)}`;
    if ($('#page-goals').classList.contains('active') && $('#gl-preview').getAttribute('src') !== src) $('#gl-preview').src = src;
  }
  function fillProgress() {
    const g = cur();
    if (!g) return;
    const p = Math.max(0, (g.current / g.target) * 100);
    $('#gl-now').innerHTML = `<b>${esc(g.prefix)}${fmt(g.current)}</b> / ${esc(g.prefix)}${fmt(g.target)} ${esc(g.unit)} <span class="muted">· ${Math.floor(p)} %</span>`;
    $('#gl-now-bar').style.width = `${Math.min(100, p)}%`;
    $('#gl-now-bar').style.background = `linear-gradient(90deg, ${g.color}, ${g.color2})`;
    $('#gl-last-info').textContent = g.last?.amount ? `Último: ${g.last.amount > 0 ? '+' : ''}${fmt(g.last.amount)}${g.last.user ? ` de ${g.last.user}` : ''} · ${new Date(g.last.at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}` : '';
  }

  // ---------- sumar a mano ----------
  const act = (action, n) => run(async () => {
    const g = cur();
    if (!g) return;
    await api('POST', `/api/goals/${encodeURIComponent(g.id)}/${action}`, { n });
  })();
  $('#gl-quick').addEventListener('click', e => {
    const b = e.target.closest('[data-n]');
    if (b) act('add', Number(b.dataset.n));
  });
  $('#gl-plus').onclick = () => { const n = Number($('#gl-amount').value); if (n) act('add', Math.abs(n)); };
  $('#gl-minus').onclick = () => { const n = Number($('#gl-amount').value); if (n) act('sub', Math.abs(n)); };
  $('#gl-set').onclick = () => { const n = Number($('#gl-set-value').value); if (Number.isFinite(n) && $('#gl-set-value').value !== '') act('set', n); };
  $('#gl-reset').onclick = () => { if (confirm('¿Poner la meta a 0?')) act('reset'); };
  $('#gl-test').onclick = () => act('celebrate');

  // ---------- OBS ----------
  const url = () => `${location.origin}/goals.html`;
  $('#gl-url').value = url();
  $('#gl-copy').onclick = () => copy(url());
  $('#gl-copy-one').onclick = () => copy($('#gl-url-one').value);
  $('#gl-open').onclick = () => window.open(url(), '_blank');
  $('#gl-obs').onclick = run(async () => {
    if (!obsConnected()) { toast('Primero conecta OBS en Conexiones → OBS (o copia la URL a mano).', true); return; }
    const r = await api('POST', '/api/obs/add-source', { kind: 'goals' });
    toast(`${r.created ? 'Añadida' : 'Actualizada'} “${r.name}” en “${r.sceneName}”`);
  });
  new MutationObserver(() => {
    if ($('#page-goals').classList.contains('active')) fill();
    else $('#gl-preview').removeAttribute('src');
  }).observe($('#page-goals'), { attributes: true, attributeFilter: ['class'] });

  function onMessage(msg) {
    if ((msg.type === 'snapshot' || msg.type === 'config') && msg.config?.goals && !save.pending()) {
      items = structuredClone(msg.config.goals.items);
      renderList(); fill();
    } else if (msg.type === 'goals') {
      // Solo las cantidades: lo que estás editando no se pisa.
      for (const s of msg.goals) {
        const g = items.find(x => x.id === s.id);
        if (g) Object.assign(g, { current: s.current, last: s.last, reachedAt: s.reachedAt, visible: s.visible });
      }
      renderList(); fillProgress();
      if (msg.event?.reached && !msg.event.test) toast(`🎉 ¡Meta conseguida: ${items.find(x => x.id === msg.event.id)?.name || ''}!`);
    }
  }
  return { onMessage };
}
