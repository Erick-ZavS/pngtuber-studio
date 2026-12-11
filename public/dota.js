// Dota 2 para OBS (fuente de navegador de 1920x1080): tu héroe, K/D/A, GPM, últimos golpes, reloj y
// cuánto falta para reaparecer. Solo se ve durante tus partidas. Se configura en Juegos AAA → Dota 2 → HUD.
// Al acabar la partida: pantalla de «VICTORIA» o «DERROTA» (o tu vídeo).
// Opciones en la URL: ?bg=1 (fondo para probar) · ?demo=1 (datos inventados, para ver cómo queda) · ?end=win|lose
import { connect } from '/shared/client.js';
import { playSound } from '/shared/alert-sfx.js';
import { findHero, heroImage } from '/shared/dota-heroes.js';

const W = 1920, H = 1080, MARGIN = 40;
const q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const demo = q.get('demo') === '1';
document.documentElement.classList.toggle('demo-bg', demo || q.get('bg') === '1');

function fit() { $('stage').style.transform = `scale(${Math.min(innerWidth / W, innerHeight / H) || 1})`; }
addEventListener('resize', fit);
fit();

let hud = { position: 'tl', scale: 1, gpm: true, lastHits: true, clock: true };
let endCfg = { enabled: true, sec: 7, winVideo: '', loseVideo: '', volume: 0.8, sound: true, stats: true };
let status = null, enabled = false, deadUntil = 0, deadTotal = 0, wasAlive = true, lastKills = -1;
const clock = sec => { const s = Math.max(0, Math.round(sec)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function place() {
  const el = $('hud'), sc = hud.scale, w = el.offsetWidth || 340, h = el.offsetHeight || 140;
  const [r, c] = hud.position;
  const x = c === 'l' ? MARGIN : c === 'r' ? W - MARGIN - w * sc : (W - w * sc) / 2;
  const y = r === 't' ? MARGIN : r === 'b' ? H - MARGIN - h * sc : (H - h * sc) / 2;
  Object.assign(el.style, { left: `${x}px`, top: `${y}px`, transform: `scale(${sc})`, transformOrigin: '0 0' });
  el.style.setProperty('--hide-y', r === 'b' ? '30px' : '-30px');
}

function render() {
  const s = status, el = $('hud');
  const show = (enabled || demo) && s?.receiving && s.hero && !s.spectating;
  el.classList.toggle('gone', !show);
  if (!s?.hero) return;
  el.classList.toggle('dire', s.team === 'dire');
  $('hero').textContent = s.hero;
  $('level').textContent = s.level ? `nivel ${s.level}` : '';
  $('k').textContent = s.kills; $('d').textContent = s.deaths; $('a').textContent = s.assists;
  if (lastKills >= 0 && s.kills > lastKills) { $('kda').classList.remove('bump'); void $('kda').offsetWidth; $('kda').classList.add('bump'); }
  lastKills = s.kills;
  $('streak').hidden = s.streak < 3;
  $('streak').textContent = `🔥 racha de ${s.streak}`;
  $('gpm').textContent = s.gpm; $('lh').textContent = s.lastHits; $('dn').textContent = s.denies;
  $('clock').textContent = clock(s.clock);
  $('s-gpm').hidden = !hud.gpm; $('s-lh').hidden = !hud.lastHits; $('s-clock').hidden = !hud.clock;
  if (!s.alive && s.respawn) {
    deadUntil = Date.now() + s.respawn * 1000;
    if (wasAlive || s.respawn > deadTotal) deadTotal = s.respawn; // al morir: el total para el anillo
  }
  wasAlive = !!s.alive;
  el.classList.toggle('is-dead', !s.alive);
  tick();
  place();
}
// Cuenta atrás para reaparecer entre envío y envío.
function tick() {
  const left = Math.max(0, (deadUntil - Date.now()) / 1000);
  const dead = status && !status.alive, n = Math.ceil(left);
  $('respawn').textContent = dead && n > 0 ? n : '💀';
  $('respawn-lbl').textContent = dead && n > 0 ? `Reapareces en ${n} ${n === 1 ? 'segundo' : 'segundos'}` : 'Esperando para reaparecer';
  $('ring').style.strokeDashoffset = dead && deadTotal ? 100 - Math.min(1, left / deadTotal) * 100 : 100;
}
setInterval(tick, 250);

function apply(config) {
  const d = config?.games?.dota2;
  if (!d) return;
  enabled = d.enabled;
  hud = d.hud;
  if (d.endScreen) endCfg = d.endScreen;
  render();
}

if (demo) {
  const heroes = ['Anti Mage', 'Pudge', 'Crystal Maiden', 'Juggernaut'];
  let t = 0;
  const step = () => {
    t++;
    const dead = t % 12 >= 8;
    status = { receiving: true, hero: heroes[Math.floor(t / 24) % heroes.length], level: 6 + Math.floor(t / 4) % 20, team: t % 48 < 24 ? 'radiant' : 'dire',
      kills: Math.floor(t / 3) % 25, deaths: Math.floor(t / 12) % 10, assists: Math.floor(t / 2) % 30, streak: Math.floor(t / 3) % 7,
      gpm: 380 + t * 3 % 400, lastHits: t * 4 % 300, denies: t % 25, clock: 600 + t * 7, alive: !dead, respawn: dead ? (12 - t % 12) * 1.5 : 0 };
    render();
  };
  step();
  setInterval(step, 1500);
}

// ---------- Pantalla de victoria o derrota ----------
let endTimer = null;
function hideEnd() {
  clearTimeout(endTimer);
  $('end').classList.remove('show');
  const v = $('end-video');
  v.pause(); v.hidden = true; v.removeAttribute('src'); v.load();
  setTimeout(() => { if (!$('end').classList.contains('show')) $('end-fx').innerHTML = ''; }, 700);
}
function showEnd(e) {
  if (!endCfg.enabled) return;
  hideEnd();
  const el = $('end'), win = !!e.win;
  const word = win ? 'VICTORIA' : 'DERROTA';
  $('end-title').innerHTML = [...word].map((ch, i) => `<span style="--i:${i}">${ch}</span>`).join('');
  const h = findHero(e.heroId);
  $('end-img').src = h ? heroImage(h.n) : '';
  $('end-img').hidden = !h;
  $('end-hero').textContent = e.hero || h?.name || '';
  $('end-stats').innerHTML = `<b>${e.kills}/${e.deaths}/${e.assists}</b>${e.clock ? clock(e.clock) : ''}`;
  $('end-card').hidden = !endCfg.stats;
  const video = win ? endCfg.winVideo : endCfg.loseVideo;
  el.className = `end ${win ? 'win' : 'lose'}${video ? ' video' : ''}`;
  let ms = endCfg.sec * 1000;
  if (video) {
    const v = $('end-video');
    v.hidden = false; v.src = video; v.volume = endCfg.volume; v.currentTime = 0;
    v.play().catch(() => {});
    // el vídeo manda: se ve entero (máximo 30 s)
    v.onloadedmetadata = () => { if (Number.isFinite(v.duration)) { clearTimeout(endTimer); endTimer = setTimeout(hideEnd, Math.min(30, v.duration) * 1000 + 200); } };
  } else {
    if (endCfg.sound) playSound(win ? 'epic' : 'sad', endCfg.volume);
    const fx = $('end-fx');
    fx.innerHTML = '';
    const colors = ['#ffd23f', '#ff8a3c', '#fff3b0', '#7c6cff', '#5ee08f', '#ff5fa2'];
    for (let i = 0; i < (win ? 140 : 70); i++) {
      const b = document.createElement('i');
      b.className = win ? 'bit' : 'ash';
      b.style.left = `${Math.random() * 100}%`;
      b.style.setProperty('--dx', `${(Math.random() - .5) * 300}px`);
      b.style.setProperty('--r', `${(Math.random() - .5) * 1440}deg`);
      if (win) b.style.background = colors[i % colors.length];
      b.style.animationDuration = `${(win ? 2.6 : 4) + Math.random() * 3}s`;
      b.style.animationDelay = `${(win ? .3 : 0) + Math.random() * (win ? 1.6 : 4)}s`;
      fx.append(b);
    }
  }
  requestAnimationFrame(() => el.classList.add('show'));
  endTimer = setTimeout(hideEnd, ms);
}
if (q.get('end') === 'win' || q.get('end') === 'lose') setTimeout(() => showEnd({ win: q.get('end') === 'win', heroId: 'npc_dota_hero_juggernaut', kills: 12, deaths: 3, assists: 9, clock: 2310 }), 400);

connect(msg => {
  if (msg.type === 'snapshot') { apply(msg.config); if (!demo) { status = msg.dota2Status; render(); } }
  if (msg.type === 'config') apply(msg.config);
  if (msg.type === 'dota2Status' && !demo) { status = msg.status; render(); }
  if (msg.type === 'dota2End') showEnd(msg.end);
});
