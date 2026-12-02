import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DEFAULT_CONFIG, fillDefaults, normalizeAvatar, normalizeScene, newScene } from '../public/shared/defaults.js';
import { SAMPLES } from '../public/shared/samples.js';

// Un archivo JSON por usuario en data/users/<discordId>.json.
// Suficiente para un grupo pequeño; para un público grande se cambiaría por una base de datos.
export class UserStore {
  constructor(dataDir) {
    this.dir = path.join(dataDir, 'users');
    fs.mkdirSync(this.dir, { recursive: true });
    this.cache = new Map();
    this.byKey = new Map(); // overlayKey -> userId
    this.timers = new Map();
    for (const f of fs.readdirSync(this.dir)) {
      if (!f.endsWith('.json')) continue;
      try {
        const u = this.normalize(JSON.parse(fs.readFileSync(path.join(this.dir, f), 'utf8')));
        this.cache.set(u.id, u);
        this.byKey.set(u.overlayKey, u.id);
      } catch (e) {
        console.warn(`[usuarios] No se pudo leer ${f}:`, e.message);
      }
    }
  }

  normalize(u) {
    u.config = fillDefaults(u.config || {}, structuredClone(DEFAULT_CONFIG));
    u.config.avatars = (u.config.avatars || []).map(normalizeAvatar);
    u.config.scenes = (u.config.scenes || []).map(normalizeScene);
    delete u.config.discord.token;
    u.overlayKey ||= newKey();
    u.guildIds ||= [];
    return u;
  }

  get(id) { return this.cache.get(id) || null; }
  byOverlayKey(key) { return key ? this.get(this.byKey.get(key)) : null; }
  all() { return [...this.cache.values()]; }

  // Crea o actualiza al usuario tras iniciar sesión con Discord.
  upsertFromDiscord({ id, username, globalName, avatar, guildIds }) {
    let u = this.get(id);
    if (!u) {
      u = this.normalize({ id, createdAt: new Date().toISOString(), config: {} });
      for (const { key, ...t } of SAMPLES) u.config.avatars.push(normalizeAvatar(t));
      u.config.scenes.push(newScene('Escena principal', u.config.avatars));
      this.cache.set(id, u);
      this.byKey.set(u.overlayKey, id);
    }
    Object.assign(u, { username, name: globalName || username, avatar, guildIds, lastLogin: new Date().toISOString() });
    this.flush(u);
    return u;
  }

  rotateKey(u) {
    this.byKey.delete(u.overlayKey);
    u.overlayKey = newKey();
    this.byKey.set(u.overlayKey, u.id);
    this.flush(u);
  }

  save(u) {
    clearTimeout(this.timers.get(u.id));
    this.timers.set(u.id, setTimeout(() => this.flush(u), 300));
  }

  flush(u) {
    clearTimeout(this.timers.get(u.id));
    this.timers.delete(u.id);
    const file = path.join(this.dir, `${u.id}.json`);
    fs.writeFileSync(file + '.tmp', JSON.stringify(u, null, 2));
    fs.renameSync(file + '.tmp', file);
  }

  flushAll() { for (const u of this.cache.values()) if (this.timers.has(u.id)) this.flush(u); }
}

export function newKey() {
  return crypto.randomBytes(18).toString('base64url');
}
