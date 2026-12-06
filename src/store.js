import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_CONFIG, fillDefaults, normalizeAvatar, normalizeScene, normalizeAlerts } from '../public/shared/defaults.js';

// Guarda la configuración en data/config.json (escritura atómica y con retardo).
export class Store {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'config.json');
    this.timer = null;
    let raw = {};
    this.firstRun = false;
    try {
      raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch (err) {
      if (err.code === 'ENOENT') this.firstRun = true;
      else console.warn('[config] No se pudo leer config.json, se usan valores por defecto:', err.message);
    }
    this.config = fillDefaults(raw, structuredClone(DEFAULT_CONFIG));
    this.config.avatars = (this.config.avatars || []).map(normalizeAvatar);
    this.config.scenes = (this.config.scenes || []).map(normalizeScene);
    this.config.alerts = normalizeAlerts(this.config.alerts);
  }

  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 250);
  }

  flush() {
    clearTimeout(this.timer);
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.config, null, 2));
    fs.renameSync(tmp, this.file);
  }

  // Configuración sin secretos, apta para enviar a los navegadores.
  publicConfig() {
    const c = structuredClone(this.config);
    c.discord.hasToken = !!c.discord.token;
    delete c.discord.token;
    c.obs.hasPassword = !!c.obs.password;
    delete c.obs.password;
    const t = c.twitch.auth;
    c.twitch.login = t?.login || '';
    delete c.twitch.auth;
    c.kick.hasRelayKey = !!c.kick.relayKey;
    delete c.kick.relayKey;
    return c;
  }
}
