import { AvatarView } from '/shared/renderer.js';
import { connect } from '/shared/client.js';
import { sourceKey, DEFAULT_EFFECTS } from '/shared/defaults.js';
import { SceneView } from '/shared/scene.js';
import { ThrowFx } from '/shared/throws.js';
import { Mascot } from '/shared/mascot.js';

// Parámetros de URL:
//   ?avatar=<id>                 un avatar
//   ?avatars=<id>,<id>           varios avatares en fila
//   ?group=discord               todos los usuarios del canal de voz
//     &me=<id>                   incluye tu avatar de micrófono en el grupo
//     &size=180 &gap=12 &names=1 &align=center|left|right &vertical=1
//     &unmapped=0                oculta a quien no tenga avatar propio
//     &onlySpeaking=1            muestra solo a quien está hablando
//     &accent=%2323a55a          color del resplandor para fotos de perfil
//   ?scene=<id>                  escena: varios avatares colocados libremente en un lienzo
//   &throws=0                    no mostrar aquí los lanzamientos al avatar (canjes de puntos)
//   &bubble=0                    no mostrar el globo del comentario fijado (mascota)
//   &roam=0|1                    la mascota pasea por abajo (o se queda quieta), ignorando lo elegido en el panel
const q = new URLSearchParams(location.search);
const stage = document.getElementById('stage');
const mode = q.get('scene') ? 'scene' : q.get('group') === 'discord' ? 'group' : (q.get('avatars') ? 'multi' : 'single');
let sceneView = null;

function renderScene() {
  const scene = config.scenes?.find(s => s.id === q.get('scene'));
  if (!scene) {
    sceneView?.destroy();
    sceneView = null;
    hint('Escena no encontrada. Copia la URL desde la pestaña Escena del panel.');
    return;
  }
  stage.querySelector('.hint')?.remove();
  if (!sceneView) {
    sceneView = new SceneView(stage);
    sceneView.exprs = exprs;
    sceneView.singing = singing;
  }
  sceneView.members = members;
  sceneView.states = states;
  // La mascota tiene su propia fuente: no se duplica en las escenas.
  sceneView.setData(scene, config.avatars.filter(a => a.source?.type !== 'tts'));
}

let config = null;
let members = [];
let singing = false; // suena una canción del bot de música (gesto «Cantando»)
// Solo cuenta si hay una canción, no está en pausa y hay un reproductor abierto que la toque.
const isPlaying = m => !!(m?.current && !m.paused && m.players > 0);
function applySinging() {
  sceneView?.setSinging(singing);
  for (const { view } of views.values()) view.setSinging(singing);
}
// Comentario fijado: lo muestra la mascota (avatar con la fuente «Voz del chat») en un globo.
let pinned = null;
function applyBubbles() {
  const p = q.get('bubble') === '0' ? null : pinned, opts = config?.chat?.bubble || {};
  sceneView?.setBubble(p, opts);
  for (const { view, avatar } of views.values()) view.setBubble(avatar.source?.type === 'tts' ? p : null, opts);
}
const states = {};
const exprs = {};
const views = new Map(); // clave -> { view, avatar, cell }

const accent = q.get('accent') || '#23a55a';
const pfpEffects = {
  ...structuredClone(DEFAULT_EFFECTS),
  glow: { enabled: true, color: accent, size: 6, strength: 0.95, brightness: 0.1 },
  dim: { enabled: true, amount: 0.35 },
  sway: { enabled: false, degrees: 0, speed: 1 },
  breathe: { enabled: false, amount: 0, speed: 1 },
  blink: { enabled: false, minMs: 3000, maxMs: 6000, durationMs: 120 },
  bounce: { enabled: true, height: 4, stiffness: 280, damping: 16, syllables: false },
  sing: { enabled: false, bpm: 100, sway: 0, bob: 0, notes: false }
};

const stateFor = key => states[key] || { speaking: false, level: 0, muted: false };

function mascotOpts(a) {
  const o = { ...(a.mascot || {}) };
  if (q.get('roam') === '0' || q.get('roam') === '1') o.roam = q.get('roam') === '1';
  return o;
}
const forMascots = fn => { for (const v of views.values()) if (v.mascot) fn(v.mascot); };
// Categoría de juego en el directo: las mascotas con «Desaparecer mientras juegas» se van volando (?ingame=0 lo ignora).
let streamState = null;
function applyAway() {
  for (const v of views.values()) if (v.mascot) v.mascot.setAway(q.get('ingame') !== '0' && !!streamState?.isGame && v.avatar?.mascot?.hideInGames !== false);
}

function hint(text) {
  stage.innerHTML = `<div class="hint">${text}</div>`;
}

function wanted() {
  if (!config) return [];
  const byId = id => config.avatars.find(a => a.id === id);
  if (mode === 'single') {
    const a = byId(q.get('avatar')) || (!q.get('avatar') ? config.avatars[0] : null);
    return a ? [{ key: a.id, avatar: a }] : [];
  }
  if (mode === 'multi') {
    return q.get('avatars').split(',').map(byId).filter(Boolean).map(a => ({ key: a.id, avatar: a }));
  }
  const list = [];
  const me = byId(q.get('me'));
  if (me) list.push({ key: me.id, avatar: me, name: me.name });
  for (const m of members) {
    const mapped = config.avatars.find(a => a.source.type === 'discord' && a.source.userId === m.id);
    if (mapped) list.push({ key: `u:${m.id}:${mapped.id}`, avatar: mapped, name: m.name });
    else if (q.get('unmapped') !== '0' && m.avatarUrl) {
      list.push({
        key: `u:${m.id}:pfp`, round: true, name: m.name,
        avatar: { id: `pfp-${m.id}`, source: { type: 'discord', userId: m.id }, images: { idle: m.avatarUrl }, expressions: [], effects: pfpEffects, layout: { scale: 1, flip: false, offsetY: 0 } }
      });
    }
  }
  return list;
}

function render() {
  if (!config) return;
  if (mode === 'scene') { renderScene(); return; }
  const list = wanted();
  if (mode === 'single' && !list.length) {
    for (const v of views.values()) { v.view.destroy(); v.mascot?.destroy(); }
    views.clear();
    hint(config.avatars.length ? 'Avatar no encontrado. Copia la URL desde el panel.' : 'Crea un avatar en el panel de Onda Studio.');
    return;
  }
  stage.querySelector('.hint')?.remove();

  let container = stage;
  if (mode !== 'single') {
    container = stage.querySelector('.group');
    if (!container) {
      container = document.createElement('div');
      container.className = 'group' + (q.get('vertical') === '1' ? ' vertical' : '');
      const align = { left: 'flex-start', right: 'flex-end' }[q.get('align')] || 'center';
      container.style.setProperty('--justify', align);
      container.style.setProperty('--size', `${Number(q.get('size')) || 180}px`);
      container.style.setProperty('--gap', `${Number(q.get('gap') ?? 12)}px`);
      container.style.setProperty('--accent', accent);
      stage.appendChild(container);
    }
  }

  const keep = new Set(list.map(i => i.key));
  for (const [k, v] of views) if (!keep.has(k)) { v.view.destroy(); v.cell?.remove(); v.mascot?.destroy(); views.delete(k); }

  for (const item of list) {
    let entry = views.get(item.key);
    if (!entry) {
      let parent = container, cell = null;
      if (mode !== 'single') {
        cell = document.createElement('div');
        cell.className = 'member';
        container.appendChild(cell);
        parent = cell;
      }
      // La mascota (fuente «Voz del chat») va dentro de su «cuerpo»: pasea, vuela y hace gestos.
      const mascot = mode === 'single' && item.avatar.source?.type === 'tts' ? new Mascot(stage, mascotOpts(item.avatar)) : null;
      if (mascot) parent = mascot.holder;
      const view = new AvatarView(parent, { round: !!item.round });
      if (mascot) {
        const hit = view.hit.bind(view);
        view.hit = (...a) => { mascot.onHit(); return hit(...a); };
      }
      if (cell && item.name && q.get('names') !== '0' && mode === 'group') {
        const label = document.createElement('div');
        label.className = 'name';
        cell.appendChild(label);
      }
      entry = { view, cell, mascot };
      views.set(item.key, entry);
    }
    entry.avatar = item.avatar;
    entry.mascot?.setOptions(mascotOpts(item.avatar));
    entry.view.setAvatar(item.avatar);
    entry.view.setExpression(exprs[item.avatar.id]);
    entry.view.setSinging(singing);
    if (entry.cell?.querySelector('.name')) entry.cell.querySelector('.name').textContent = item.name;
    // Mantener el orden
    if (entry.cell) container.appendChild(entry.cell);
  }
  applyStates();
}

function applyStates() {
  if (sceneView) { sceneView.setStates(states); return; }
  for (const { view, avatar, cell, mascot } of views.values()) {
    const st = stateFor(sourceKey(avatar));
    view.setState(st);
    mascot?.setSpeaking(!!st.speaking);
    if (cell) {
      cell.classList.toggle('speaking', st.speaking);
      if (q.get('onlySpeaking') === '1') cell.style.display = st.speaking ? '' : 'none';
    }
  }
}

// Lanzamientos: cualquier overlay que muestre el avatar elegido los dibuja.
const throwFx = q.get('throws') === '0' ? null : new ThrowFx({
  targets: avatarId => {
    const list = [...views.values()].filter(v => v.avatar?.id === avatarId).map(v => v.view);
    if (sceneView) for (const e of sceneView.entries.values()) if (e.avatar?.id === avatarId) list.push(e.view);
    return list;
  }
});

if (mode === 'group' && q.get('onlySpeaking') !== '1') hint('Esperando a Discord…');

// Lanzamientos en «Automático»: esta fuente avisa al servidor de qué avatares muestra (el principal
// primero: el más grande de la escena, o tu avatar en el grupo de Discord) y de si está al aire en OBS.
let obsActive = null; // null = no se sabe (fuera de OBS o OBS aún no avisó)
addEventListener('obsSourceActiveChanged', e => { obsActive = !!e.detail?.active; sendPresence(); });
document.addEventListener('visibilitychange', () => sendPresence());
function shownAvatars() {
  if (!config) return [];
  const real = a => a && a.source?.type !== 'tts';
  if (mode === 'scene') {
    const scene = config.scenes?.find(s => s.id === q.get('scene'));
    return (scene?.items || []).slice().sort((a, b) => b.w * b.h - a.w * a.h)
      .map(i => config.avatars.find(a => a.id === i.avatarId)).filter(real).map(a => a.id);
  }
  const list = [...views.values()].map(v => v.avatar).filter(real).map(a => a.id);
  const me = q.get('me');
  return me && list.includes(me) ? [me, ...list.filter(x => x !== me)] : list;
}
let lastPresence = '';
function sendPresence(force) {
  if (!sock || q.get('throws') === '0') return;
  const active = obsActive ?? (window.obsstudio ? null : document.visibilityState === 'visible');
  const p = JSON.stringify({ avatars: shownAvatars(), active });
  if (p === lastPresence && !force) return;
  lastPresence = p;
  sock.send({ type: 'presence', ...JSON.parse(p) });
}

let sock = null;
sock = connect(msg => {
  switch (msg.type) {
    case 'snapshot':
      config = msg.config;
      members = msg.discordMembers || [];
      Object.assign(states, msg.states);
      Object.assign(exprs, msg.expressions);
      singing = isPlaying(msg.music);
      pinned = msg.pinned || null;
      streamState = msg.streamStatus || null;
      render();
      applyBubbles();
      applyAway();
      break;
    case 'streamStatus': streamState = msg.status; applyAway(); break;
    case 'pinned': pinned = msg.pinned; applyBubbles(); break;
    case 'music':
      if (singing !== isPlaying(msg.state)) { singing = isPlaying(msg.state); applySinging(); }
      break;
    case 'config': config = msg.config; render(); applyBubbles(); applyAway(); break;
    case 'throw': throwFx?.play(msg.throw); break;
    // Mascota: gestos pedidos (panel o comando del chat) y reacciones a lo que pasa en el stream.
    case 'mascot': forMascots(m => m.gesture(msg.gesture)); break;
    case 'chatMessage': forMascots(m => m.onChat((msg.message?.parts || []).map(p => (p.t === 'emote' ? p.name : p.v)).join(''))); break;
    case 'chatOverlay': if (msg.item?.kind === 'streakEnd' && msg.item.count >= 6) forMascots(m => m.gesture('dance')); break;
    case 'alert': forMascots(m => m.gesture(Math.random() < 0.5 ? 'jump' : 'love')); break;
    case 'discordMembers': members = msg.members; render(); break;
    case 'state':
      states[msg.source] = { speaking: msg.speaking, shouting: !!msg.shouting, level: msg.level, muted: msg.muted };
      applyStates();
      break;
    case 'expression':
      exprs[msg.avatarId] = msg.expressionId;
      sceneView?.setExpression(msg.avatarId, msg.expressionId);
      for (const { view, avatar } of views.values()) if (avatar.id === msg.avatarId) view.setExpression(msg.expressionId);
      break;
  }
  if (msg.type === 'snapshot' || msg.type === 'config' || msg.type === 'discordMembers') setTimeout(() => sendPresence(msg.type === 'snapshot'));
}, (open, code) => {
  if (!open && code === 4001) {
    for (const v of views.values()) { v.view.destroy(); v.cell?.remove(); v.mascot?.destroy(); }
    views.clear();
    sceneView?.destroy();
    sceneView = null;
    stage.querySelector('.group')?.remove();
    hint('La clave de este overlay no es válida o fue cambiada. Copia la URL nueva desde el panel.');
  }
}, q.get('key') ? `?key=${encodeURIComponent(q.get('key'))}` : '');
