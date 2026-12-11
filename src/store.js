import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_CONFIG, fillDefaults, normalizeAvatar, normalizeScene, normalizeAlerts, normalizeChat, normalizeMusic, normalizeThrows, normalizeWheels, normalizeGames, normalizeGoals, normalizeStream, normalizeReplay, normalizeVideos, normalizeShoutout, normalizeRaids, normalizeRewards, normalizeDecor } from '../public/shared/defaults.js';

// Guarda la configuración en data/config.json (escritura atómica y con retardo).
export class Store {
  // sections: configuración que aportan las features (ver src/features.js): [{ key, normalize, toPublic? }]
  constructor(dataDir, sections = []) {
    this.sections = sections;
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
    this.config.chat = normalizeChat(this.config.chat);
    this.config.music = normalizeMusic(this.config.music);
    this.config.throws = normalizeThrows(this.config.throws);
    this.config.wheels = normalizeWheels(this.config.wheels);
    this.config.games = normalizeGames(this.config.games);
    this.config.goals = normalizeGoals(this.config.goals);
    this.config.stream = normalizeStream(this.config.stream);
    this.config.replay = normalizeReplay(this.config.replay);
    this.config.videos = normalizeVideos(this.config.videos);
    this.config.raids = normalizeRaids(this.config.raids);
    this.config.rewards = normalizeRewards(this.config.rewards);
    this.config.decor = normalizeDecor(this.config.decor);
    this.config.shoutout = normalizeShoutout(this.config.shoutout);
    for (const sec of sections) this.config[sec.key] = sec.normalize(this.config[sec.key]);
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
    c.twitch.canChat = !!t?.scopes?.includes('chat:edit');
    delete c.twitch.auth;
    c.kick.hasRelayKey = !!c.kick.relayKey;
    delete c.kick.relayKey;
    delete c.kick.auth;
    if (c.games?.dota2) delete c.games.dota2.token;
    for (const sec of this.sections) if (typeof sec.toPublic === 'function') c[sec.key] = sec.toPublic(c[sec.key]);
    return c;
  }
}
