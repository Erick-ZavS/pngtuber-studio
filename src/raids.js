// Raids de Twitch desde el panel: buscar un canal, lanzar la raid (o cancelarla) y guardar los canales
// para la próxima vez. Usa la API oficial (Helix /raids) con el permiso «channel:manage:raids».
// Kick no tiene API para raids: allí se sigue haciendo con /host en su chat.
import { normalizeRaidTarget, MAX_SAVED_RAIDS } from '../public/shared/defaults.js';

const SCOPE = 'channel:manage:raids';
const login = s => String(s || '').trim().replace(/^@+/, '').replace(/^https?:\/\/(www\.)?twitch\.tv\//i, '').split(/[/?#]/)[0].toLowerCase();

export class Raids {
  // deps: { twitch, cfg, configChanged, broadcast, reply, shoutout(login) }
  constructor(deps) {
    this.deps = deps;
    this.pending = null; // { id, login, name, avatar, at } mientras corre la cuenta atrás de Twitch
    this.live = new Map(); // id -> { live, game, viewers, title } (estado de los guardados)
    this.liveAt = 0;
  }

  get tw() { return this.deps.twitch; }
  ready() {
    const a = this.tw.auth;
    if (!a?.userId) throw new Error('Inicia sesión con Twitch en Conexiones → Twitch.');
    if (a.scopes && !a.scopes.includes(SCOPE)) throw new Error('Tu sesión de Twitch es anterior a las raids: en Conexiones → Twitch cierra sesión y vuelve a entrar para dar el permiso nuevo.');
    return a;
  }

  publicStatus() {
    const a = this.tw.auth;
    return {
      pending: this.pending,
      ready: !!a?.userId && (!a.scopes || a.scopes.includes(SCOPE)),
      loggedIn: !!a?.userId,
      live: Object.fromEntries(this.live)
    };
  }
  emit() { this.deps.broadcast({ type: 'raids', raids: this.publicStatus() }); }

  // Busca canales por nombre (los que están en directo primero).
  async search(q) {
    this.ready();
    const query = String(q || '').trim().slice(0, 60);
    if (!query) return [];
    const j = await this.tw.helix('GET', `/search/channels?first=20&query=${encodeURIComponent(query)}`);
    const me = this.tw.auth.userId;
    return (j.data || []).filter(c => c.id !== me).map(c => ({
      id: c.id, login: c.broadcaster_login, name: c.display_name, avatar: c.thumbnail_url || '',
      live: !!c.is_live, game: c.game_name || '', title: c.title || ''
    })).sort((a, b) => b.live - a.live);
  }

  async user(who) {
    const l = login(who);
    if (!/^[a-z0-9_]{2,25}$/.test(l)) throw new Error('Escribe el nombre del canal de Twitch.');
    const u = (await this.tw.helix('GET', `/users?login=${l}`)).data?.[0];
    if (!u) throw new Error(`No existe el canal «${l}» en Twitch.`);
    return { id: u.id, login: u.login, name: u.display_name || u.login, avatar: u.profile_image_url || '' };
  }

  // Estado en vivo de los guardados (cada 60 s como mucho, salvo que se pida).
  async refreshLive(force = false) {
    const saved = this.deps.cfg().raids.saved;
    if (!this.tw.auth?.userId || !saved.length) { this.live.clear(); return this.publicStatus(); }
    if (!force && Date.now() - this.liveAt < 60000) return this.publicStatus();
    this.liveAt = Date.now();
    const live = new Map();
    for (let i = 0; i < saved.length; i += 100) {
      const ids = saved.slice(i, i + 100).map(s => `user_id=${s.id}`).join('&');
      const j = await this.tw.helix('GET', `/streams?first=100&${ids}`).catch(() => ({ data: [] }));
      for (const s of j.data || []) live.set(s.user_id, { live: true, game: s.game_name || '', viewers: s.viewer_count || 0, title: s.title || '' });
    }
    this.live = live;
    // de paso, nombres y fotos al día
    const ids = saved.slice(0, 100).map(s => `id=${s.id}`).join('&');
    const users = (await this.tw.helix('GET', `/users?${ids}`).catch(() => ({ data: [] }))).data || [];
    let changed = false;
    for (const u of users) {
      const s = saved.find(x => x.id === u.id);
      if (s && (s.avatar !== u.profile_image_url || s.name !== u.display_name || s.login !== u.login)) {
        Object.assign(s, { avatar: u.profile_image_url || s.avatar, name: u.display_name || s.name, login: u.login || s.login });
        changed = true;
      }
    }
    if (changed) this.deps.configChanged();
    this.emit();
    return this.publicStatus();
  }

  save(target, patch = {}) {
    const list = this.deps.cfg().raids.saved;
    let s = list.find(x => x.id === target.id);
    if (!s) {
      if (list.length >= MAX_SAVED_RAIDS) throw new Error(`Máximo ${MAX_SAVED_RAIDS} canales guardados: quita alguno.`);
      s = normalizeRaidTarget({ ...target, added: Date.now() });
      list.push(s);
    }
    Object.assign(s, normalizeRaidTarget({ ...s, ...target, ...patch }));
    this.deps.configChanged();
    return s;
  }
  async add(who) {
    this.ready();
    const u = typeof who === 'object' && who?.id ? who : await this.user(who);
    const s = this.save(u);
    this.liveAt = 0;
    this.refreshLive(true).catch(() => {});
    return s;
  }
  remove(id) {
    const r = this.deps.cfg().raids;
    r.saved = r.saved.filter(x => x.id !== String(id));
    this.live.delete(String(id));
    this.deps.configChanged();
    this.emit();
  }
  note(id, note) {
    const s = this.deps.cfg().raids.saved.find(x => x.id === String(id));
    if (!s) throw new Error('Ese canal ya no está guardado.');
    s.note = String(note || '').slice(0, 80);
    this.deps.configChanged();
    return s;
  }

  // Lanza la raid: Twitch empieza una cuenta atrás de 90 s (puedes pulsar «Raid ahora» en Twitch para ir antes).
  async start(who) {
    const a = this.ready();
    const t = typeof who === 'object' && who?.id ? who : await this.user(who);
    if (t.id === a.userId) throw new Error('No puedes hacerte una raid a ti mismo.');
    try {
      await this.tw.helix('POST', `/raids?from_broadcaster_id=${a.userId}&to_broadcaster_id=${t.id}`);
    } catch (e) {
      const m = String(e.message || '');
      if (e.status === 429) throw new Error('Twitch solo deja lanzar 10 raids cada 10 minutos. Espera un poco.');
      if (e.status === 409) throw new Error('Ya hay una raid en marcha: cancélala primero.');
      if (/not.*live|offline/i.test(m)) throw new Error('Tienes que estar en directo para hacer una raid.');
      if (/does not allow|settings|cannot be raided|block/i.test(m)) throw new Error(`${t.name} no acepta raids de tu canal (lo tiene desactivado en su configuración).`);
      throw new Error(`Twitch no dejó lanzar la raid: ${m}`);
    }
    const s = this.save(t, { count: (this.deps.cfg().raids.saved.find(x => x.id === t.id)?.count || 0) + 1, lastRaid: Date.now() });
    this.pending = { id: s.id, login: s.login, name: s.name, avatar: s.avatar, at: Date.now() };
    clearTimeout(this.pendingTimer);
    this.pendingTimer = setTimeout(() => { this.pending = null; this.emit(); }, 100000);
    const r = this.deps.cfg().raids;
    if (r.message) this.deps.reply('twitch', r.message.replace(/\{name\}/g, s.name).replace(/\{login\}/g, s.login));
    if (r.shoutout) this.deps.shoutout?.(s.login);
    this.emit();
    return { ok: true, target: s };
  }

  async cancel() {
    const a = this.ready();
    try { await this.tw.helix('DELETE', `/raids?broadcaster_id=${a.userId}`); }
    catch (e) { if (e.status === 404) { this.pending = null; this.emit(); throw new Error('No hay ninguna raid en marcha (o ya salió).'); } throw e; }
    this.pending = null;
    clearTimeout(this.pendingTimer);
    this.emit();
    return { ok: true };
  }
}
