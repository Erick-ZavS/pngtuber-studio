// Título, categoría, etiquetas e idioma del directo en Twitch.
//  - Leer y cambiar la información del canal (permiso «channel:manage:broadcast»).
//  - Perfiles guardados («Dota 2», «Charlando»…) que lo cambian todo de un clic o desde el Stream Deck.
//  - Comandos del chat para ti y tus mods: «!titulo Nuevo título» y «!juego Dota 2».
import { allowed } from './chat-features.js';
import { cleanTags } from '../public/shared/defaults.js';

const SCOPE = 'channel:manage:broadcast';

export class StreamInfo {
  // deps: { twitch, cfg: () => config.stream, reply(platform, text), changed() }
  constructor(deps) {
    this.deps = deps;
    this.current = null; // último estado leído de Twitch
  }

  problem() {
    const a = this.deps.twitch.auth;
    if (!a?.accessToken || !a.userId) return 'Inicia sesión con Twitch (Conexiones → Twitch).';
    if (!a.scopes?.includes(SCOPE)) return 'Falta el permiso para cambiar el título: cierra sesión de Twitch y vuelve a entrar.';
    return '';
  }
  ensure(write) {
    const a = this.deps.twitch.auth;
    if (!a?.accessToken || !a.userId) throw new Error('Inicia sesión con Twitch (Conexiones → Twitch).');
    if (write && !a.scopes?.includes(SCOPE)) throw new Error('Falta el permiso para cambiar el título: cierra sesión de Twitch y vuelve a entrar.');
    return a.userId;
  }

  async get() {
    const id = this.ensure(false);
    const c = (await this.deps.twitch.helix('GET', `/channels?broadcaster_id=${id}`)).data?.[0] || {};
    let art = '';
    if (c.game_id) {
      try { art = (await this.deps.twitch.helix('GET', `/games?id=${c.game_id}`)).data?.[0]?.box_art_url || ''; } catch { /* sin carátula */ }
    }
    this.current = {
      title: c.title || '', categoryId: c.game_id || '', categoryName: c.game_name || '', categoryArt: art,
      tags: c.tags || [], language: c.broadcaster_language || '', branded: !!c.is_branded_content
    };
    return this.current;
  }

  async search(query) {
    this.ensure(false);
    const q = String(query || '').trim().slice(0, 80);
    if (!q) return [];
    const j = await this.deps.twitch.helix('GET', `/search/categories?first=12&query=${encodeURIComponent(q)}`);
    return (j.data || []).map(g => ({ id: g.id, name: g.name, art: g.box_art_url || '' }));
  }

  // patch: { title?, categoryId?, tags?, language?, branded? } (solo se cambia lo que venga)
  async apply(patch = {}) {
    const id = this.ensure(true);
    const body = {};
    if (typeof patch.title === 'string') {
      const t = patch.title.trim().slice(0, 140);
      if (!t) throw new Error('El título no puede quedar vacío.');
      body.title = t;
    }
    if (patch.categoryId !== undefined) body.game_id = String(patch.categoryId || '0'); // '0' = sin categoría
    if (patch.tags !== undefined) body.tags = cleanTags(patch.tags);
    if (patch.language && patch.language !== 'other') body.broadcaster_language = patch.language;
    if (typeof patch.branded === 'boolean') body.is_branded_content = patch.branded;
    if (!Object.keys(body).length) throw new Error('No hay nada que cambiar.');
    try {
      await this.deps.twitch.helix('PATCH', `/channels?broadcaster_id=${id}`, body);
    } catch (e) {
      if (e.status === 400 && body.tags) throw new Error('Twitch rechazó alguna etiqueta (sin espacios ni símbolos, máximo 25 letras).');
      throw e;
    }
    const now = await this.get().catch(() => null);
    this.deps.changed?.(now);
    return now;
  }

  async applyPreset(presetId) {
    const p = this.deps.cfg().presets.find(x => x.id === presetId);
    if (!p) throw new Error('Ese perfil no existe.');
    const patch = { tags: p.tags };
    if (p.title.trim()) patch.title = p.title;
    if (p.categoryId) patch.categoryId = p.categoryId;
    if (p.language) patch.language = p.language;
    return this.apply(patch);
  }

  // «!titulo» (dice el actual) · «!titulo Texto nuevo» (tú y los mods) · igual con «!juego».
  onCommand(command, args, m) {
    const c = this.deps.cfg();
    if (!c.chatCommands || m.platform !== 'twitch') return false;
    const isTitle = command === c.titleCommand, isGame = command === c.gameCommand;
    if (!isTitle && !isGame) return false;
    const say = t => this.deps.reply('twitch', `@${m.user} ${t}`);
    const text = args.join(' ').trim();
    const run = async () => {
      if (!text) {
        const now = await this.get();
        say(isTitle ? `📺 ${now.title || '(sin título)'}` : `🎮 Categoría: ${now.categoryName || '(sin categoría)'}`);
        return;
      }
      if (!allowed('mods', m.roles || {})) return;
      if (isTitle) {
        await this.apply({ title: text });
        say(`✅ Título cambiado: ${text.slice(0, 140)}`);
      } else {
        const found = await this.search(text);
        const best = found.find(g => g.name.toLowerCase() === text.toLowerCase()) || found[0];
        if (!best) { say(`no encontré ninguna categoría llamada «${text}».`); return; }
        await this.apply({ categoryId: best.id });
        say(`✅ Categoría cambiada a ${best.name}.`);
      }
    };
    run().catch(e => say(`no se pudo: ${e.message}`));
    return true;
  }
}
