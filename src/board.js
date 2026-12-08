import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Pizarra de la «pantalla de moderadores» (chat-overlay): textos y stickers que colocan el streamer
// y las personas con enlace de moderador. Todo pasa por aquí y se valida: posición dentro del lienzo,
// tamaños, imágenes solo de sitios conocidos, límites de cantidad y de ritmo.
export const W = 1920, H = 1080;
const clamp = (v, a, b, d) => (Number.isFinite(Number(v)) ? Math.min(b, Math.max(a, Number(v))) : d);
const COLOR = /^#[0-9a-f]{6}$/i;
const FONTS = ['Poppins', 'Bebas Neue', 'Baloo 2', 'Montserrat', 'Playfair Display'];
// Imágenes permitidas: las de la app y los emotes de Twitch/Kick.
const okUrl = u => typeof u === 'string' && u.length < 500 &&
  (/^\/uploads\/[\w-]+\.(png|gif|webp|jpe?g)$/i.test(u) || /^\/samples\/[\w-]+\/[\w-]+\.(svg|png|gif|webp)$/i.test(u) || /^https:\/\/(static-cdn\.jtvnw\.net|files\.kick\.com)\//.test(u));

const IMAGE_SIGS = [
  ['.png', b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  ['.gif', b => b.toString('ascii', 0, 4) === 'GIF8'],
  ['.webp', b => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP'],
  ['.jpg', b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff]
];
export const MAX_UPLOAD = 1024 * 1024; // 1 MB por imagen

export class Board extends EventEmitter {
  // deps: { cfg: () => config.chat, uploads: carpeta, emotes: () => Map(nombre -> url) }
  constructor(deps) {
    super();
    this.deps = deps;
    this.items = [];
    this.timers = new Map();
    this.rate = new Map(); // autor -> [horas]
    this.z = 1;
  }

  changed() { this.emit('change', this.items); }

  // Limita a 40 acciones cada 10 s por persona (evita que un enlace filtrado llene la pantalla).
  limited(by) {
    const now = Date.now();
    const list = (this.rate.get(by) || []).filter(t => now - t < 10000);
    list.push(now);
    this.rate.set(by, list);
    return list.length > 40;
  }

  // Texto con emotes: las palabras que coinciden con un emote reciente del chat o un sticker propio se ven como imagen.
  parts(text) {
    const emotes = this.deps.emotes();
    const stickers = new Map(this.deps.cfg().board.stickers.map(s => [s.name, s.url]));
    return text.split(/(\s+)/).filter(Boolean).map(w => {
      const url = emotes.get(w) || stickers.get(w.toLowerCase());
      return url ? { t: 'emote', name: w, url } : { t: 'text', v: w };
    });
  }

  add(raw, by) {
    const c = this.deps.cfg().board;
    const kind = raw?.kind;
    const item = {
      id: crypto.randomBytes(6).toString('hex'), kind, by,
      x: clamp(raw.x, 0, W, W / 2), y: clamp(raw.y, 0, H, H / 2),
      rot: clamp(raw.rot, -180, 180, 0), z: this.z++
    };
    if (kind === 'text') {
      const text = String(raw.text || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
      if (!text) throw new Error('Escribe algo.');
      Object.assign(item, {
        text, parts: this.parts(text),
        size: clamp(raw.size, 20, 200, 64),
        color: COLOR.test(raw.color) ? raw.color : '#ffffff',
        bg: COLOR.test(raw.bg) ? raw.bg : '',
        font: FONTS.includes(raw.font) ? raw.font : 'Poppins'
      });
    } else if (kind === 'sticker') {
      let url = raw.url;
      if (raw.sticker) url = c.stickers.find(s => s.name === String(raw.sticker).toLowerCase())?.url;
      if (!okUrl(url)) throw new Error('Imagen no permitida.');
      Object.assign(item, { url, size: clamp(raw.size, 40, 900, 220) });
    } else throw new Error('Tipo desconocido.');
    const dur = raw.duration === undefined ? c.duration : clamp(raw.duration, 0, 3600, c.duration);
    item.until = dur ? Date.now() + dur * 1000 : 0;
    this.items.push(item);
    // Si hay demasiados, se van los más viejos.
    while (this.items.length > c.maxItems) this.drop(this.items[0].id, false);
    if (item.until) this.timers.set(item.id, setTimeout(() => this.remove(item.id), dur * 1000));
    this.changed();
    return item;
  }

  drop(id, notify = true) {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    const n = this.items.length;
    this.items = this.items.filter(i => i.id !== id);
    if (notify && n !== this.items.length) this.changed();
  }
  remove(id) { this.drop(String(id)); }

  update(id, patch) {
    const it = this.items.find(i => i.id === String(id));
    if (!it) return;
    if (patch.x !== undefined) it.x = clamp(patch.x, 0, W, it.x);
    if (patch.y !== undefined) it.y = clamp(patch.y, 0, H, it.y);
    if (patch.rot !== undefined) it.rot = clamp(patch.rot, -180, 180, it.rot);
    if (patch.size !== undefined) it.size = it.kind === 'text' ? clamp(patch.size, 20, 200, it.size) : clamp(patch.size, 40, 900, it.size);
    if (patch.front) it.z = this.z++;
    this.changed();
  }

  clear() {
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
    this.items = [];
    this.changed();
  }

  // Guarda una imagen subida por un moderador (data URL). Solo PNG, GIF, WEBP o JPG de hasta 1 MB.
  saveImage(dataUrl) {
    const m = /^data:image\/[a-z+]+;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
    if (!m) throw new Error('Imagen inválida.');
    const buf = Buffer.from(m[1], 'base64');
    if (buf.length > MAX_UPLOAD) throw new Error('La imagen pesa más de 1 MB.');
    const ext = IMAGE_SIGS.find(([, test]) => buf.length > 12 && test(buf))?.[0];
    if (!ext) throw new Error('Solo PNG, GIF, WEBP o JPG.');
    const name = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}${ext}`;
    fs.writeFileSync(path.join(this.deps.uploads, name), buf);
    return `/uploads/${name}`;
  }

  // Una acción de la pantalla de moderadores. `by` es el nombre de quien la hace.
  act(msg, by) {
    if (this.limited(by)) throw new Error('Vas muy rápido; espera unos segundos.');
    switch (msg?.a) {
      case 'add': return this.add(msg.item || {}, by);
      case 'upload': {
        const url = this.saveImage(msg.data);
        return this.add({ ...msg.item, kind: 'sticker', url }, by);
      }
      case 'update': return this.update(msg.id, msg);
      case 'remove': return this.remove(msg.id);
      case 'clear': return this.clear();
      default: throw new Error('Acción desconocida.');
    }
  }
}
