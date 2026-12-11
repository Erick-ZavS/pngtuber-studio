// Recompensas de puntos de canal: al canjearse suenan, muestran una imagen/GIF/video, lanzan efectos y
// lluvia de emotes en /fx.html. En Twitch se pueden crear, editar y borrar desde el panel (API oficial,
// permiso «channel:manage:redemptions»; solo canales afiliados o partner). En Kick se crean a mano con el mismo nombre.
import { rewardForRedeem } from '../public/shared/defaults.js';

const SCOPE = 'channel:manage:redemptions';

export class ChannelRewards {
  // deps: { cfg, configChanged, broadcast, twitch, emotes(message) -> urls, uid }
  constructor(deps) {
    this.deps = deps;
    this.cooldown = new Map(); // id -> momento en que vuelve a funcionar
  }

  // Canje real: devuelve true si era una de estas recompensas (para no repetir la alerta normal).
  onRedeem(ev) {
    const item = rewardForRedeem(this.deps.cfg().rewards, ev);
    if (!item) return false;
    const now = Date.now();
    if ((this.cooldown.get(item.id) || 0) > now) return true;
    this.cooldown.set(item.id, now + item.cooldownSec * 1000);
    this.play(item, ev);
    return true;
  }

  play(item, { user = '', message = '', platform = '', test = false } = {}) {
    const r = this.deps.cfg().rewards;
    let emotes = [];
    if (item.emoteRain) {
      emotes = item.emoteSource === 'custom' && item.emoteImages.length ? item.emoteImages : this.deps.emotes(message);
      if (!emotes.length && item.emoteImages.length) emotes = item.emoteImages;
    }
    const fill = s => String(s || '').replace(/\{user\}/g, user || 'Alguien').replace(/\{reward\}/g, item.name).replace(/\{message\}/g, message || '').trim();
    this.deps.broadcast({
      type: 'rewardFx',
      fx: { id: this.deps.uid(), item, user: String(user).slice(0, 40), platform, test, text: fill(item.text), volume: r.volume, emotes }
    });
    return { ok: true };
  }

  test(id) {
    const item = this.find(id);
    return this.play(item, { user: 'Prueba', message: 'Kappa PogChamp LUL', test: true });
  }

  find(id) {
    const item = this.deps.cfg().rewards.items.find(i => i.id === id);
    if (!item) throw new Error('Esa recompensa no existe.');
    return item;
  }

  // ---------- Twitch ----------
  twitchReady() {
    const a = this.deps.twitch.auth;
    if (!a?.userId) throw new Error('Inicia sesión con Twitch en Conexiones → Twitch.');
    if (a.scopes && !a.scopes.includes(SCOPE)) throw new Error('Tu sesión de Twitch no tiene permiso para crear recompensas: en Conexiones → Twitch cierra sesión y vuelve a entrar.');
    return a;
  }
  body(item) {
    return {
      title: item.name, cost: item.cost, prompt: item.prompt, is_enabled: item.enabled,
      background_color: item.color.toUpperCase(),
      is_user_input_required: item.userInput,
      is_global_cooldown_enabled: item.cooldownSec > 0,
      global_cooldown_seconds: Math.max(1, item.cooldownSec),
      should_redemptions_skip_request_queue: true // se marcan como hechas solas (no quedan pendientes en Twitch)
    };
  }
  explain(e) {
    const m = String(e.message || '');
    if (e.status === 403 || /partner|affiliate/i.test(m)) return new Error('Twitch solo deja crear recompensas desde apps a canales afiliados o partner.');
    if (/DUPLICATE|duplicate|same title/i.test(m)) return new Error('Ya existe en Twitch una recompensa con ese nombre (creada a mano): bórrala allí o cambia el nombre. Si la dejas, también funciona: se reconoce por el nombre.');
    if (/maximum|limit/i.test(m)) return new Error('Tu canal ya tiene el máximo de recompensas de Twitch (50).');
    return new Error(`Twitch: ${m}`);
  }

  // Crea la recompensa en Twitch o la actualiza si ya se creó desde aquí.
  async syncTwitch(id) {
    const a = this.twitchReady();
    const item = this.find(id);
    const tw = this.deps.twitch;
    try {
      if (item.twitchId) {
        try {
          await tw.helix('PATCH', `/channel_points/custom_rewards?broadcaster_id=${a.userId}&id=${encodeURIComponent(item.twitchId)}`, this.body(item));
          return { ok: true, updated: true, item };
        } catch (e) { if (e.status !== 404) throw e; } // la borraron en Twitch: se vuelve a crear
      }
      const j = await tw.helix('POST', `/channel_points/custom_rewards?broadcaster_id=${a.userId}`, this.body(item));
      item.twitchId = j.data?.[0]?.id || '';
      this.deps.configChanged();
      return { ok: true, created: true, item };
    } catch (e) { throw this.explain(e); }
  }

  async removeTwitch(id) {
    const a = this.twitchReady();
    const item = this.find(id);
    if (!item.twitchId) return { ok: true };
    try { await this.deps.twitch.helix('DELETE', `/channel_points/custom_rewards?broadcaster_id=${a.userId}&id=${encodeURIComponent(item.twitchId)}`); }
    catch (e) { if (e.status !== 404) throw this.explain(e); }
    item.twitchId = '';
    this.deps.configChanged();
    return { ok: true };
  }

  // Las que se crearon desde la app y siguen en Twitch (para avisar si alguien las borró allí).
  async twitchStatus() {
    const a = this.deps.twitch.auth;
    if (!a?.userId) return { loggedIn: false, ready: false, rewards: [] };
    const ready = !a.scopes || a.scopes.includes(SCOPE);
    if (!ready) return { loggedIn: true, ready: false, rewards: [] };
    const j = await this.deps.twitch.helix('GET', `/channel_points/custom_rewards?broadcaster_id=${a.userId}&only_manageable_rewards=true`).catch(e => ({ error: this.explain(e).message }));
    return { loggedIn: true, ready: true, error: j.error || '', rewards: (j.data || []).map(r => ({ id: r.id, title: r.title, cost: r.cost, enabled: r.is_enabled })) };
  }
}
