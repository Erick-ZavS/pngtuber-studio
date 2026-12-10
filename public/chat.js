// Chat en pantalla para OBS (fuente de navegador de 1920x1080): los mensajes del chat de Twitch y Kick
// con varios diseños. Se configura en el panel (Chat → Chat en pantalla).
// Opciones en la URL (para ignorar lo del panel): ?style=glass|bubbles|neon|minimal|retro|sticker
//   ?pos=tl|tc|tr|ml|mr|bl|bc|br  ?max=8  ?hide=30 (segundos, 0 = nunca)  ?demo=1 (mensajes de ejemplo)
import { connect } from '/shared/client.js';
import { normalizeChatBox } from '/shared/defaults.js';

const W = 1920, H = 1080;
const q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const demo = q.get('demo') === '1';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function fit() { $('stage').style.transform = `scale(${Math.min(innerWidth / W, innerHeight / H) || 1})`; }
addEventListener('resize', fit);
fit();

let box = normalizeChatBox({});
// Lo de la URL manda sobre lo del panel.
function opts() {
  const o = { ...box };
  if (q.get('style')) o.style = q.get('style');
  if (/^(t|m|b)(l|c|r)$/.test(q.get('pos') || '')) o.position = q.get('pos');
  if (q.get('max')) o.maxMessages = Number(q.get('max')) || o.maxMessages;
  if (q.get('hide') != null) o.hideAfterSec = Number(q.get('hide')) || 0;
  if (['left', 'center', 'right'].includes(q.get('align'))) o.align = q.get('align');
  return normalizeChatBox(o);
}

function apply() {
  const o = opts(), col = $('col');
  document.body.className = `s-${o.style}`;
  document.documentElement.classList.toggle('demo-bg', demo && q.get('bg') !== '0');
  col.className = `col r-${o.position[0]} c-${o.position[1]} a-${o.align}${o.newestTop ? ' newest-top' : ''}${o.height ? ' fixed-h' : ''}`;
  col.style.setProperty('--w', `${o.width}px`);
  col.style.setProperty('--m', `${o.margin}px`);
  col.style.setProperty('--ox', `${o.offsetX}px`);
  col.style.setProperty('--oy', `${o.offsetY}px`);
  col.style.setProperty('--h', `${o.height}px`);
  col.style.setProperty('--fs', `${o.fontSize}px`);
  col.style.setProperty('--from', o.align === 'right' ? '40px' : o.align === 'center' ? '0px' : '-40px');
  trim();
}

const PLAT = {
  twitch: '<svg class="plat" viewBox="0 0 24 24"><path fill="#a970ff" d="M4.3 2 3 5.4V19h4.6v2.5h2.6l2.5-2.5h3.7l5-5V2H4.3Zm15.4 11.1-2.9 2.9h-4.6l-2.5 2.5V16H5.9V3.8h13.8v9.3ZM16.8 7v5.1h-1.7V7h1.7Zm-4.6 0v5.1h-1.7V7h1.7Z"/></svg>',
  kick: '<svg class="plat" viewBox="0 0 24 24"><rect width="24" height="24" rx="5" fill="#53fc18"/><path fill="#000" d="M6 5h4v4h2V7h2V5h4v6h-2v2h2v6h-4v-2h-2v-2h-2v4H6V5Z"/></svg>'
};
const BADGES = [['broadcaster', '🎥'], ['mod', '⚔'], ['vip', '◆'], ['sub', '★']];

const shown = [];
function add(m) {
  const o = opts();
  const text = (m.parts || []).map(p => (p.t === 'emote' ? p.name : p.v)).join('').trim();
  if (!text) return;
  if (o.hideCommands && text.startsWith('!')) return;
  const ignore = o.ignore.split(/[\s,]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
  if (ignore.includes(String(m.user || '').toLowerCase())) return;
  const el = document.createElement('div');
  el.className = 'msg';
  const uc = /^#[0-9a-f]{6}$/i.test(m.color || '') ? m.color : pickColor(m.user);
  el.style.setProperty('--uc', uc);
  el.style.setProperty('--tilt', `${(Math.random() * 4 - 2).toFixed(1)}deg`);
  const badges = o.showBadges ? BADGES.filter(([k]) => m.roles?.[k]).map(([k, s]) => `<span class="badge b-${k}">${s}</span>`).join('') : '';
  const body = (m.parts || []).map(p => (p.t === 'emote' ? `<img src="${esc(p.url)}" alt="${esc(p.name)}">` : esc(p.v))).join('');
  el.innerHTML = `<div class="head">${o.showPlatform ? PLAT[m.platform] || '' : ''}${badges}<span class="name">${esc(m.user)}</span></div><div class="text">${body}</div>`;
  $('col').appendChild(el);
  shown.push(el);
  if (o.hideAfterSec > 0) el.hideTimer = setTimeout(() => remove(el), o.hideAfterSec * 1000);
  trim();
}
function remove(el) {
  const i = shown.indexOf(el);
  if (i < 0) return;
  shown.splice(i, 1);
  clearTimeout(el.hideTimer);
  el.classList.add('out');
  setTimeout(() => el.remove(), 650);
}
function trim() {
  const max = opts().maxMessages;
  while (shown.length > max) remove(shown[0]);
}
// Si el chat no manda color, uno fijo por nombre.
const COLORS = ['#ff6b8b', '#ffb547', '#ffe066', '#5ee08f', '#4fd2e0', '#6ea8ff', '#a98bff', '#ff8be0'];
function pickColor(name = '') {
  let h = 0;
  for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

connect(msg => {
  if (msg.config?.chat?.box) { box = msg.config.chat.box; apply(); }
  if (msg.type === 'chatMessage' && !demo) add(msg.message);
});
apply();

// Vista previa del panel: mensajes de ejemplo.
if (demo) {
  const E = n => ({ t: 'emote', name: n, url: n === 'Kappa' ? 'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/3.0' : 'https://static-cdn.jtvnw.net/emoticons/v2/1902/default/dark/3.0' });
  const T = v => ({ t: 'text', v });
  const lines = [
    { user: 'Luna_Gamer', color: '#ff7ab6', platform: 'twitch', roles: { sub: true }, parts: [T('¡Holaaa! ¿Qué jugamos hoy? '), E('Kappa')] },
    { user: 'ElModerador', color: '#3ddc97', platform: 'twitch', roles: { mod: true }, parts: [T('Recordad ser amables en el chat 💜')] },
    { user: 'pixel_pro', color: '#4fc3f7', platform: 'kick', roles: {}, parts: [T('ese salto estuvo brutal')] },
    { user: 'VipVanessa', color: '#ffd23f', platform: 'twitch', roles: { vip: true, sub: true }, parts: [E('Keepo'), T(' JAJAJA '), E('Kappa')] },
    { user: 'Novato123', color: '', platform: 'kick', roles: {}, parts: [T('primera vez por aquí, me encanta el avatar')] },
    { user: 'Streamer', color: '#a396ff', platform: 'twitch', roles: { broadcaster: true }, parts: [T('¡Gracias por venir! 🎉')] }
  ];
  let i = 0;
  const tick = () => { add(lines[i++ % lines.length]); };
  tick(); setTimeout(tick, 400); setTimeout(tick, 800);
  setInterval(tick, 1800);
}
