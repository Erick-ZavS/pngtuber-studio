// Mejoras generales del panel, para todas las páginas (también las que se dibujan después):
// - cada deslizador muestra su valor al lado (50 %, 1.2×, 300 ms…);
// - los textos de ayuda largos se recogen en dos líneas con «Ver más»;
// - las tarjetas se pliegan con un clic en su título y el panel lo recuerda.
const STORE_KEY = 'onda.folded';
let folded = new Set();
try { folded = new Set(JSON.parse(localStorage.getItem(STORE_KEY) || '[]')); } catch { /* sin almacenamiento */ }
const saveFolded = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify([...folded].slice(-300))); } catch { /* lleno */ } };

// ---------- valor de los deslizadores ----------
const decimals = step => (String(step).split('.')[1] || '').length;
function formatRange(r) {
  const v = Number(r.value), min = Number(r.min || 0), max = Number(r.max || 100), step = r.step || '1';
  const label = (r.closest('label')?.textContent || '').toLowerCase();
  if (/\(ms\)|\bms\b/.test(label)) return v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`;
  if (/\(s\)|segundos/.test(label)) return `${v.toFixed(decimals(step))} s`;
  if (min >= 0 && max <= 1 && Number(step) < 1) return `${Math.round(v * 100)} %`;
  if (/%/.test(label)) return `${Math.round(v)} %`;
  if (/fuerza|intensidad|cantidad|velocidad|escala|tamaño|zoom/.test(label) && max <= 5) return `${v.toFixed(Math.max(1, decimals(step)))}×`;
  return v.toFixed(decimals(step));
}
function enhanceRange(r) {
  if (r.dataset.rv) return;
  r.dataset.rv = '1';
  const label = r.closest('label');
  // si la etiqueta ya enseña el valor (p. ej. «Tamaño (30% del avatar)»), no se repite
  if (r.nextElementSibling?.tagName === 'OUTPUT' || label?.querySelector('output, [id$="-out"]')) return;
  const own = label ? [...label.childNodes].filter(n => n !== r).map(n => n.textContent).join('') : '';
  if (/\d/.test(own)) return;
  const out = document.createElement('output');
  out.className = 'rv';
  const upd = () => { out.textContent = formatRange(r); };
  upd();
  r.addEventListener('input', upd);
  r.addEventListener('change', upd);
  r._rvUpdate = upd;
  if (label && label.firstChild && label.firstChild.nodeType === 3) {
    // «Volumen ▬▬▬ 80 %»: el valor va en la línea del título
    const head = document.createElement('span');
    head.className = 'rv-head';
    head.append(label.firstChild, out);
    label.prepend(head);
  } else r.after(out);
}
// Los valores que cambia el código (al elegir otro elemento) no lanzan eventos: se refrescan a ratos.
setInterval(() => {
  for (const r of document.querySelectorAll('.page.active input[type=range][data-rv]')) r._rvUpdate?.();
  for (const s of document.querySelectorAll('.page.active select[data-chips-on]')) s._chipSync?.();
}, 400);

// ---------- selector en botones ----------
// <select data-chips> se ve como una cuadrícula de botones (emoji + nombre + detalle entre paréntesis).
function enhanceChips(sel) {
  if (sel.dataset.chipsOn) return;
  sel.dataset.chipsOn = '1';
  const grid = document.createElement('div');
  grid.className = 'chip-pick';
  for (const o of sel.options) {
    const m = o.textContent.trim().match(/^(\S+)\s+(.*?)(?:\s*\((.*)\))?$/u) || [];
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.v = o.value;
    const emoji = m[1] && !/[a-záéíóúñ]/i.test(m[1]) ? m[1] : '';
    const name = emoji ? m[2] : o.textContent.replace(/\s*\(.*\)$/, '');
    b.innerHTML = `<span class="ce"></span><span class="ct"><b></b><small></small></span>`;
    b.querySelector('.ce').textContent = emoji;
    b.querySelector('b').textContent = name;
    b.querySelector('small').textContent = m[3] || '';
    b.onclick = () => { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); sync(); };
    grid.appendChild(b);
  }
  const sync = () => { for (const b of grid.children) b.classList.toggle('on', b.dataset.v === sel.value); };
  sel._chipSync = sync;
  sel.classList.add('chips-hidden');
  sel.after(grid);
  sync();
}

// ---------- textos de ayuda largos ----------
function enhanceHelp(p) {
  if (p.dataset.clamp || p.textContent.length < 230 || p.closest('dialog, .no-clamp')) return;
  p.dataset.clamp = '1';
  p.classList.add('clamp');
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'more-link';
  more.textContent = 'Ver más';
  more.onclick = () => { const open = p.classList.toggle('open'); more.textContent = open ? 'Ver menos' : 'Ver más'; };
  p.after(more);
}

// ---------- tarjetas plegables ----------
function cardKey(card) {
  const page = card.closest('.page')?.id || '';
  const h = card.querySelector(':scope > h3, :scope > .row:first-child h3');
  return h ? `${page}:${h.textContent.trim().slice(0, 60)}` : '';
}
function enhanceCard(card) {
  if (card.dataset.fold || card.tagName === 'DETAILS' || card.classList.contains('no-fold')) return;
  const h = card.querySelector(':scope > h3:first-child, :scope > .row:first-child h3');
  if (!h || card.children.length < 3) return;
  card.dataset.fold = '1';
  const key = cardKey(card);
  h.classList.add('fold-head');
  h.setAttribute('aria-expanded', String(!folded.has(key)));
  const icon = document.createElement('span');
  icon.className = 'fold-ic';
  icon.setAttribute('aria-hidden', 'true');
  h.prepend(icon);
  if (folded.has(key)) card.classList.add('folded');
  h.addEventListener('click', e => {
    if (e.target.closest('input, button, a, select, label')) return;
    const now = card.classList.toggle('folded');
    h.setAttribute('aria-expanded', String(!now));
    if (now) folded.add(key); else folded.delete(key);
    saveFolded();
  });
}

function scan(root) {
  if (!(root instanceof Element)) return;
  for (const r of root.querySelectorAll('input[type=range]')) enhanceRange(r);
  for (const s of root.querySelectorAll('select[data-chips]')) enhanceChips(s);
  for (const p of root.querySelectorAll('.page p.small.muted, .page p.muted.small')) enhanceHelp(p);
  for (const c of root.querySelectorAll('.page .card')) enhanceCard(c);
}

export function enhanceUi() {
  scan(document.body);
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    setTimeout(() => { queued = false; scan(document.body); }, 60);
  }).observe(document.body, { childList: true, subtree: true });
}
