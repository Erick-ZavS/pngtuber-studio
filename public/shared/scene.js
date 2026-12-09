// Escena: varios avatares en un mismo lienzo (p. ej. 1920×1080), cada uno con posición,
// tamaño, giro y opacidad. La usa el overlay de OBS y el editor del panel (modo editable).
import { AvatarView } from './renderer.js';
import { sourceKey } from './defaults.js';

const SNAP_PX = 10; // distancia de ajuste en píxeles de pantalla

export class SceneView {
  constructor(parent, { editable = false, onSelect = () => {}, onChange = () => {} } = {}) {
    this.editable = editable;
    this.onSelect = onSelect;
    this.onChange = onChange;
    this.root = document.createElement('div');
    this.root.className = 'pt-scene' + (editable ? ' editable' : '');
    this.stage = document.createElement('div');
    this.stage.className = 'pt-scene-stage';
    this.root.appendChild(this.stage);
    parent.appendChild(this.root);

    this.entries = new Map(); // itemId -> { el, inner, label, view, item, avatar }
    this.scene = null;
    this.selected = null;
    this.states = {};
    this.members = null; // null = sin información de Discord
    this.exprs = {};
    this.singing = false; // suena una canción del bot de música
    this.pinned = null;   // comentario fijado (globo de la mascota)
    this.bubbleOpts = {};
    this.scale = 1;
    this.guides = { v: mkGuide('v'), h: mkGuide('h') };
    this.stage.append(this.guides.v, this.guides.h);

    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(this.root);
    if (editable) {
      this.root.addEventListener('pointerdown', e => {
        if (e.target === this.root || e.target === this.stage) this.select(null);
      });
    }
  }

  destroy() {
    this.ro.disconnect();
    for (const e of this.entries.values()) e.view.destroy();
    this.root.remove();
  }

  // Escala el lienzo para que quepa en el contenedor, centrado.
  fit() {
    if (!this.scene) return;
    const r = this.root.getBoundingClientRect();
    const { width: W, height: H } = this.scene;
    const s = Math.min(r.width / W, r.height / H) || 1;
    this.scale = s;
    Object.assign(this.stage.style, {
      width: `${W}px`, height: `${H}px`,
      transform: `translate(${(r.width - W * s) / 2}px, ${(r.height - H * s) / 2}px) scale(${s})`
    });
    this.stage.style.setProperty('--inv', String(1 / s));
  }

  setData(scene, avatars) {
    this.scene = scene;
    if (!scene) {
      for (const e of this.entries.values()) { e.view.destroy(); e.el.remove(); }
      this.entries.clear();
      return;
    }
    this.fit();
    const keep = new Set();
    scene.items.forEach((item, idx) => {
      const avatar = avatars.find(a => a.id === item.avatarId);
      if (!avatar) return;
      keep.add(item.id);
      let e = this.entries.get(item.id);
      if (!e) e = this.createEntry(item.id);
      e.item = item;
      e.avatar = avatar;
      e.view.setAvatar(avatar);
      e.view.setExpression(this.exprs[avatar.id]);
      e.view.setSinging(this.singing);
      e.view.setBubble(avatar.source?.type === 'tts' ? this.pinned : null, this.bubbleOpts);
      e.el.style.zIndex = String(idx + 1);
      if (e.label) e.label.textContent = avatar.name;
      this.layout(e);
    });
    for (const [id, e] of this.entries) {
      if (!keep.has(id)) { e.view.destroy(); e.el.remove(); this.entries.delete(id); }
    }
    if (this.selected && !this.entries.has(this.selected)) this.selected = null;
    this.markSelected();
    this.applyStates();
  }

  createEntry(id) {
    const el = document.createElement('div');
    el.className = 'pt-item';
    const inner = document.createElement('div');
    inner.className = 'pt-item-inner';
    el.appendChild(inner);
    const e = { el, inner, view: new AvatarView(inner) };
    if (this.editable) {
      e.label = document.createElement('div');
      e.label.className = 'pt-item-label';
      const handle = document.createElement('div');
      handle.className = 'pt-handle';
      handle.title = 'Arrastra para cambiar el tamaño (Mayús: libre)';
      el.append(e.label, handle);
      el.addEventListener('pointerdown', ev => this.startDrag(ev, id, ev.target === handle ? 'resize' : 'move'));
    }
    this.stage.appendChild(el);
    this.entries.set(id, e);
    return e;
  }

  layout(e) {
    const it = e.item;
    Object.assign(e.el.style, {
      left: `${it.x}px`, top: `${it.y}px`, width: `${it.w}px`, height: `${it.h}px`,
      transform: it.rotation ? `rotate(${it.rotation}deg)` : '',
      opacity: String(it.opacity)
    });
    e.inner.style.transform = it.flip ? 'scaleX(-1)' : '';
  }

  relayout(itemId) {
    const e = this.entries.get(itemId);
    if (e) this.layout(e);
  }

  // ---- estado en vivo ----
  setStates(states) { this.states = states; this.applyStates(); }
  setMembers(members) { this.members = members; this.applyStates(); }
  setSinging(on) {
    this.singing = !!on;
    for (const e of this.entries.values()) e.view.setSinging(this.singing);
  }
  // Globo con el comentario fijado: solo en las mascotas (avatares con la fuente «Voz del chat»).
  setBubble(pinned, opts = {}) {
    this.pinned = pinned;
    this.bubbleOpts = opts || {};
    for (const e of this.entries.values()) e.view.setBubble(e.avatar?.source?.type === 'tts' ? pinned : null, this.bubbleOpts);
  }
  setExpression(avatarId, exprId) {
    this.exprs[avatarId] = exprId;
    for (const e of this.entries.values()) if (e.avatar.id === avatarId) e.view.setExpression(exprId);
  }

  applyStates() {
    for (const e of this.entries.values()) {
      const key = sourceKey(e.avatar);
      e.view.setState(this.states[key] || { speaking: false, level: 0, muted: false });
      const absent = e.item.hideWhenAbsent && e.avatar.source.type === 'discord' && this.members &&
        !this.members.some(m => m.id === e.avatar.source.userId);
      const hidden = !e.item.visible || absent;
      if (this.editable) e.el.classList.toggle('ghost', hidden);
      else e.el.style.display = hidden ? 'none' : '';
    }
  }

  // ---- edición ----
  select(id) {
    this.selected = id;
    this.markSelected();
    this.onSelect(id);
  }

  markSelected() {
    for (const [id, e] of this.entries) e.el.classList.toggle('selected', id === this.selected);
  }

  startDrag(ev, id, mode) {
    if (ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    const e = this.entries.get(id);
    if (this.selected !== id) this.select(id);
    const it = e.item;
    const start = { px: ev.clientX, py: ev.clientY, x: it.x, y: it.y, w: it.w, h: it.h };
    const el = ev.currentTarget;
    el.setPointerCapture(ev.pointerId);
    let moved = false;

    const move = m => {
      const dx = (m.clientX - start.px) / this.scale;
      const dy = (m.clientY - start.py) / this.scale;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 2 / this.scale) return;
      moved = true;
      if (mode === 'move') {
        let x = start.x + dx, y = start.y + dy;
        if (!m.altKey) [x, y] = this.snap(x, y, it.w, it.h);
        it.x = Math.round(x);
        it.y = Math.round(y);
      } else if (m.shiftKey) {
        it.w = Math.max(40, Math.round(start.w + dx));
        it.h = Math.max(40, Math.round(start.h + dy));
      } else {
        const ratio = start.h / start.w;
        const w = Math.max(40, start.w + (dx + dy / ratio) / 2);
        it.w = Math.round(w);
        it.h = Math.round(w * ratio);
      }
      this.layout(e);
      this.onChange(id, false);
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      this.showGuides(null, null);
      if (moved) this.onChange(id, true);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  // Ajusta a bordes y centro del lienzo (y muestra guías).
  snap(x, y, w, h) {
    const { width: W, height: H } = this.scene;
    const t = SNAP_PX / this.scale;
    let gv = null, gh = null;
    for (const [target, pos] of [[0, x], [W / 2 - w / 2, x], [W - w, x]]) {
      if (Math.abs(pos - target) < t) { x = target; gv = target === 0 ? 0 : target === W - w ? W : W / 2; break; }
    }
    for (const [target, pos] of [[0, y], [H / 2 - h / 2, y], [H - h, y]]) {
      if (Math.abs(pos - target) < t) { y = target; gh = target === 0 ? 0 : target === H - h ? H : H / 2; break; }
    }
    this.showGuides(gv, gh);
    return [x, y];
  }

  showGuides(v, h) {
    this.guides.v.style.display = v == null ? 'none' : '';
    this.guides.h.style.display = h == null ? 'none' : '';
    if (v != null) this.guides.v.style.left = `${v}px`;
    if (h != null) this.guides.h.style.top = `${h}px`;
  }
}

function mkGuide(dir) {
  const g = document.createElement('div');
  g.className = `pt-guide pt-guide-${dir}`;
  g.style.display = 'none';
  return g;
}
