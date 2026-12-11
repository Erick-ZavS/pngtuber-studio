// Panel · Dota 2: pantalla de victoria/derrota, ruleta de héroes y estadísticas por semana.
// Comparte el objeto de configuración (games.dota2) y el guardado con panel-games.js.
import { DOTA_HEROES, HERO_ATTR_COLORS, heroImage, findHero } from '/shared/dota-heroes.js';
import { weekRange, summarize, inWeek, weekLine, fmtDuration } from '/shared/dota-stats.js';

export function createDotaMore({ api, toast, run, esc, copy, uploadFile, d2, save }) {
  const $ = s => document.querySelector(s);
  const setVal = (sel, v, prop = 'value') => { const el = $(sel); if (el && document.activeElement !== el) el[prop] = v; };
  const change = (sel, fn, ev) => $(sel).addEventListener(ev || ($(sel).type === 'checkbox' || $(sel).tagName === 'SELECT' ? 'change' : 'input'), e => {
    const c = d2(); if (!c) return;
    fn(c, e.target); save();
  });

  // ---------------- pantalla de victoria o derrota ----------------
  change('#d2-end-on', (c, el) => { c.endScreen.enabled = el.checked; });
  change('#d2-end-sec', (c, el) => { const n = Number(el.value); if (n >= 3 && n <= 30) c.endScreen.sec = n; });
  change('#d2-end-vol', (c, el) => { c.endScreen.volume = Number(el.value); });
  change('#d2-end-sound', (c, el) => { c.endScreen.sound = el.checked; });
  change('#d2-end-stats', (c, el) => { c.endScreen.stats = el.checked; });
  for (const b of document.querySelectorAll('[data-vid]')) b.onclick = () => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'video/mp4,video/webm';
    inp.onchange = run(async () => {
      const f = inp.files[0];
      if (!f) return;
      const url = await uploadFile(f);
      const c = d2(); if (!c) return;
      c.endScreen[b.dataset.vid] = url; fill(); save();
      toast('Vídeo subido.');
    });
    inp.click();
  };
  for (const b of document.querySelectorAll('[data-vid-clear]')) b.onclick = () => {
    const c = d2(); if (!c) return;
    c.endScreen[b.dataset.vidClear] = ''; fill(); save();
  };

  // ---------------- ruleta de héroes ----------------
  let filter = '', attr = '', lastPick = null;
  const grid = $('#hw-grid');
  grid.innerHTML = DOTA_HEROES.map(h => `<button class="hero" data-hero="${h.n}" title="${esc(h.name)}" style="--c:${HERO_ATTR_COLORS[h.attr]}"><img src="${heroImage(h.n)}" alt="" loading="lazy"><span>${esc(h.name)}</span></button>`).join('');
  const visible = () => DOTA_HEROES.filter(h => (!attr || h.attr === attr) && (!filter || h.name.toLowerCase().includes(filter)));
  function fillWheel() {
    const c = d2(); if (!c) return;
    const hw = c.heroWheel, pool = new Set(hw.pool), all = !hw.pool.length;
    const vis = new Set(visible().map(h => h.n));
    for (const b of grid.children) {
      b.hidden = !vis.has(b.dataset.hero);
      b.classList.toggle('on', all || pool.has(b.dataset.hero));
    }
    $('#hw-count').textContent = all ? `Todos (${DOTA_HEROES.length})` : `${pool.size} de ${DOTA_HEROES.length}`;
    setVal('#hw-n', hw.count); $('#hw-n-lbl').textContent = hw.count;
    setVal('#hw-norepeat', hw.noRepeat, 'checked');
    setVal('#hw-cmd', hw.command); setVal('#hw-who', hw.who);
    for (const b of $('#hw-attr').children) b.classList.toggle('on', b.dataset.attr === attr);
    $('#hw-last').innerHTML = lastPick ? `<img src="${heroImage(lastPick.n)}" alt=""><div><small>Último resultado</small><b>${esc(lastPick.name)}</b></div>` : '';
  }
  grid.onclick = e => {
    const b = e.target.closest('[data-hero]'); const c = d2();
    if (!b || !c) return;
    const hw = c.heroWheel;
    // Sin elegir = todos: al quitar uno, se parte de «todos menos ese».
    let pool = hw.pool.length ? new Set(hw.pool) : new Set(DOTA_HEROES.map(h => h.n));
    if (pool.has(b.dataset.hero)) pool.delete(b.dataset.hero); else pool.add(b.dataset.hero);
    hw.pool = pool.size === DOTA_HEROES.length ? [] : [...pool];
    fillWheel(); save();
  };
  $('#hw-q').oninput = e => { filter = e.target.value.trim().toLowerCase(); fillWheel(); };
  $('#hw-attr').onclick = e => { const b = e.target.closest('[data-attr]'); if (!b) return; attr = b.dataset.attr; fillWheel(); };
  const setPool = fn => { const c = d2(); if (!c) return; const hw = c.heroWheel; const pool = new Set(hw.pool.length ? hw.pool : DOTA_HEROES.map(h => h.n)); fn(pool); hw.pool = pool.size >= DOTA_HEROES.length ? [] : [...pool]; fillWheel(); save(); };
  $('#hw-all').onclick = () => setPool(p => visible().forEach(h => p.add(h.n)));
  $('#hw-none').onclick = () => setPool(p => visible().forEach(h => p.delete(h.n)));
  $('#hw-reset').onclick = () => { const c = d2(); if (!c) return; c.heroWheel.pool = []; fillWheel(); save(); };
  change('#hw-n', (c, el) => { c.heroWheel.count = Number(el.value); $('#hw-n-lbl').textContent = el.value; });
  change('#hw-norepeat', (c, el) => { c.heroWheel.noRepeat = el.checked; });
  change('#hw-cmd', (c, el) => { c.heroWheel.command = el.value; });
  change('#hw-who', (c, el) => { c.heroWheel.who = el.value; });
  $('#hw-spin').onclick = run(async () => {
    await save.flush?.();
    await api('POST', '/api/dota2/hero-wheel');
    toast('¡Girando! Mira la fuente de la Ruleta.');
  });

  // ---------------- estadísticas ----------------
  let matches = [], week = 0, loaded = false;
  async function loadStats() {
    matches = (await api('GET', '/api/dota2/matches')).matches || [];
    loaded = true;
    renderStats();
  }
  const f1 = n => n.toFixed(1).replace(/\.0$/, '');
  const day = t => new Date(t).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
  function renderStats() {
    const c = d2();
    if (c) { setVal('#st-on', c.stats, 'checked'); setVal('#st-cmd', c.statsCommand); }
    const { start, end } = weekRange(week);
    const last = new Date(end - 1);
    $('#st-week').textContent = week === 0 ? 'Esta semana' : week === -1 ? 'La semana pasada'
      : `Semana del ${new Date(start).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} al ${last.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`;
    $('#st-next').disabled = week >= 0;
    const list = inWeek(matches, week).sort((a, b) => b.at - a.at);
    const s = summarize(list);
    const tile = (v, l, cls = '') => `<div class="st-tile ${cls}"><b>${v}</b><span>${l}</span></div>`;
    $('#st-tiles').innerHTML = !s.games ? `<p class="muted small">No hay partidas guardadas esta semana.${loaded && !matches.length ? ' Se guardarán solas al terminar tus próximas partidas.' : ''}</p>`
      : tile(s.games, s.games === 1 ? 'partida' : 'partidas') + tile(`${s.wins}–${s.losses}`, 'victorias – derrotas')
        + tile(`${s.winrate} %`, 'de victorias', s.winrate >= 50 ? 'good' : 'bad')
        + tile(`${f1(s.kills)}/${f1(s.deaths)}/${f1(s.assists)}`, 'K/D/A medio') + tile(s.gpm, 'GPM medio') + tile(fmtDuration(s.time), 'jugando');
    $('#st-heroes').innerHTML = !s.heroes.length ? '<p class="muted small">—</p>' : `<table class="st-table"><tr><th></th><th>Héroe</th><th>Partidas</th><th>V–D</th><th>% vic.</th><th>K/D/A medio</th></tr>${s.heroes.map(h => {
      const hero = findHero(h.heroId);
      return `<tr><td>${hero ? `<img src="${heroImage(hero.n)}" alt="">` : ''}</td><td><b>${esc(h.hero)}</b></td><td>${h.games}</td><td>${h.wins}–${h.games - h.wins}</td><td class="${h.wins / h.games >= 0.5 ? 'good' : 'bad'}">${Math.round(h.wins / h.games * 100)} %</td><td>${f1(h.kills / h.games)}/${f1(h.deaths / h.games)}/${f1(h.assists / h.games)}</td></tr>`;
    }).join('')}</table>`;
    $('#st-matches').innerHTML = !list.length ? '<p class="muted small">—</p>' : list.map(m => {
      const hero = findHero(m.heroId);
      return `<div class="st-match ${m.win ? 'win' : 'lose'}">${hero ? `<img src="${heroImage(hero.n)}" alt="">` : '<span></span>'}<div class="grow"><b>${esc(hero?.name || m.hero)}</b> <span class="small">${m.win ? 'Victoria' : 'Derrota'}</span><div class="small muted">${day(m.at)} · ${m.kills}/${m.deaths}/${m.assists} · ${Math.round((m.clock || 0) / 60)} min${m.mode ? ` · ${esc(m.mode.replace(/_/g, ' ').toLowerCase())}` : ''}</div></div><button class="btn sm ghost" data-del="${m.at}" title="Borrar esta partida">✕</button></div>`;
    }).join('');
  }
  $('#st-prev').onclick = () => { week--; renderStats(); };
  $('#st-next').onclick = () => { if (week < 0) week++; renderStats(); };
  $('#st-copy').onclick = () => copy(weekLine(matches, week));
  change('#st-on', (c, el) => { c.stats = el.checked; });
  change('#st-cmd', (c, el) => { c.statsCommand = el.value; });
  $('#st-matches').onclick = run(async e => {
    const b = e.target.closest('[data-del]');
    if (!b || !confirm('¿Borrar esta partida de las estadísticas?')) return;
    await api('DELETE', `/api/dota2/matches/${b.dataset.del}`);
    await loadStats();
  });
  new MutationObserver(() => { if ($('#sub-d2-stats').classList.contains('active')) loadStats().catch(e => toast(e.message, true)); })
    .observe($('#sub-d2-stats'), { attributes: true, attributeFilter: ['class'] });

  function fill() {
    const c = d2(); if (!c) return;
    const e = c.endScreen;
    setVal('#d2-end-on', e.enabled, 'checked'); setVal('#d2-end-sec', e.sec); setVal('#d2-end-vol', e.volume);
    setVal('#d2-end-sound', e.sound, 'checked'); setVal('#d2-end-stats', e.stats, 'checked');
    const name = u => (u ? `✔ ${u.split('/').pop()}` : 'Animación incluida');
    $('#d2-vid-win').textContent = name(e.winVideo); $('#d2-vid-lose').textContent = name(e.loseVideo);
    fillWheel();
    if (loaded) renderStats();
  }
  function onMessage(msg) {
    if (msg.type === 'dota2HeroPick') { lastPick = msg.hero; fillWheel(); }
    if (msg.type === 'dota2Matches' && $('#sub-d2-stats').classList.contains('active')) loadStats().catch(() => {});
  }
  return { fill, onMessage };
}
