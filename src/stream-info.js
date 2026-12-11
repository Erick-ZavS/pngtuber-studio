// Título, categoría, etiquetas e idioma del directo en Twitch y en Kick.
//  - Twitch: permiso «channel:manage:broadcast» de tu sesión de Twitch.
//  - Kick: permiso «channel:write» de tu sesión de Kick (src/kick-auth.js). Kick no tiene idioma
//    ni «contenido patrocinado», y sus categorías son otras (se buscan aparte).
//  - Perfiles guardados («Dota 2», «Charlando»…) que lo cambian todo de un clic o desde el Stream Deck.
//  - Comandos del chat para ti y tus mods: «!titulo Nuevo título» y «!juego Dota 2».
import { allowed } from './chat-features.js';
import { cleanTags } from '../public/shared/defaults.js';

const SCOPE = 'channel:manage:broadcast';
const TW_LOGIN = 'Inicia sesión con Twitch (Conexiones → Twitch).';
const TW_SCOPE = 'Falta el permiso para cambiar el título en Twitch: cierra sesión de Twitch y vuelve a entrar.';
const KK_LOGIN = 'Inicia sesión con Kick (Conexiones → Kick).';
const KK_SCOPE = 'Falta el permiso para cambiar el título en Kick: cierra la sesión de Kick y vuelve a entrar.';
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

export class StreamInfo {
  // deps: { twitch, kickAuth, cfg: () => config.stream, reply(platform, text), changed() }
  constructor(deps) {
    this.deps = deps;
    this.current = null; // último estado leído
  }

  twitchState(write) {
    const a = this.deps.twitch.auth;
    if (!a?.accessToken || !a.userId) return TW_LOGIN;
    if (write && !a.scopes?.includes(SCOPE)) return TW_SCOPE;
    return '';
  }
  kickState(write) {
    const k = this.deps.kickAuth;
    if (!k?.auth) return KK_LOGIN;
    if (write && !k.has('channel:write')) return KK_SCOPE;
    return '';
  }
  // Plataformas en las que se aplica: las marcadas en «Aplicar en» con sesión iniciada.
  targets() {
    const t = this.deps.cfg().targets || { twitch: true, kick: true };
    return { twitch: t.twitch !== false && !this.twitchState(false), kick: t.kick !== false && !this.kickState(false) };
  }

  problem() {
    const tw = this.twitchState(true), kk = this.kickState(true);
    if (tw && kk) return 'Inicia sesión con Twitch o con Kick (Conexiones).';
    return [tw === TW_LOGIN ? '' : tw, kk === KK_LOGIN ? '' : kk].filter(Boolean).join(' ');
  }

  async get() {
    const out = {
      title: '', categoryId: '', categoryName: '', categoryArt: '', tags: [], language: '', branded: false,
      kickCategoryId: '', kickCategoryName: '', kickCategoryArt: '',
      platforms: { twitch: !this.twitchState(false), kick: !this.kickState(false) }
    };
    if (!out.platforms.twitch && !out.platforms.kick) throw new Error('Inicia sesión con Twitch o con Kick (Conexiones).');
    if (out.platforms.kick) {
      try {
        const ch = await this.deps.kickAuth.channel();
        Object.assign(out, {
          title: ch.stream_title || '', tags: cleanTags(ch.stream?.custom_tags || []),
          kickCategoryId: ch.category?.id ? String(ch.category.id) : '', kickCategoryName: ch.category?.name || '', kickCategoryArt: ch.category?.thumbnail || ''
        });
      } catch (e) { if (!out.platforms.twitch) throw e; }
    }
    if (out.platforms.twitch) {
      const id = this.deps.twitch.auth.userId;
      const c = (await this.deps.twitch.helix('GET', `/channels?broadcaster_id=${id}`)).data?.[0] || {};
      let art = '';
      if (c.game_id) {
        try { art = (await this.deps.twitch.helix('GET', `/games?id=${c.game_id}`)).data?.[0]?.box_art_url || ''; } catch { /* sin carátula */ }
      }
      Object.assign(out, {
        title: c.title || out.title, categoryId: c.game_id || '', categoryName: c.game_name || '', categoryArt: art,
        tags: c.tags?.length ? c.tags : out.tags, language: c.broadcaster_language || '', branded: !!c.is_branded_content
      });
    }
    this.current = out;
    return out;
  }

  async search(query, platform = 'twitch') {
    const q = String(query || '').trim().slice(0, 80);
    if (!q) return [];
    if (platform === 'kick') {
      const p = this.kickState(false);
      if (p) throw new Error(p);
      return this.deps.kickAuth.searchCategories(q);
    }
    const p = this.twitchState(false);
    if (p) throw new Error(p);
    const j = await this.deps.twitch.helix('GET', `/search/categories?first=12&query=${encodeURIComponent(q)}`);
    return (j.data || []).map(g => ({ id: g.id, name: g.name, art: g.box_art_url || '' }));
  }

  // La categoría de Kick con el mismo nombre que una de Twitch (o la mejor coincidencia).
  async kickMatch(name) {
    if (!name || this.kickState(false)) return null;
    const list = await this.deps.kickAuth.searchCategories(name).catch(() => []);
    return list.find(c => fold(c.name) === fold(name)) || null;
  }

  // patch: { title?, categoryId?, kickCategoryId?, tags?, language?, branded? } (solo se cambia lo que venga)
  // Se aplica en las plataformas marcadas; si una falla y otra no, se avisa en «warning».
  async apply(patch = {}) {
    const on = this.targets();
    if (!on.twitch && !on.kick) {
      const why = [this.twitchState(false), this.kickState(false)];
      throw new Error(why[0] && why[1] ? 'Inicia sesión con Twitch o con Kick (Conexiones).' : 'Marca al menos una plataforma en «Aplicar en».');
    }
    let title;
    if (typeof patch.title === 'string') {
      title = patch.title.trim().slice(0, 140);
      if (!title) throw new Error('El título no puede quedar vacío.');
    }
    const tags = patch.tags !== undefined ? cleanTags(patch.tags) : undefined;
    const done = [], failed = [];
    if (on.twitch) {
      try {
        const p = this.twitchState(true);
        if (p) throw new Error(p);
        const body = {};
        if (title) body.title = title;
        if (patch.categoryId !== undefined) body.game_id = String(patch.categoryId || '0'); // '0' = sin categoría
        if (tags !== undefined) body.tags = tags;
        if (patch.language && patch.language !== 'other') body.broadcaster_language = patch.language;
        if (typeof patch.branded === 'boolean') body.is_branded_content = patch.branded;
        if (Object.keys(body).length) {
          try {
            await this.deps.twitch.helix('PATCH', `/channels?broadcaster_id=${this.deps.twitch.auth.userId}`, body);
          } catch (e) {
            if (e.status === 400 && body.tags) throw new Error('Twitch rechazó alguna etiqueta (sin espacios ni símbolos, máximo 25 letras).');
            throw e;
          }
          done.push('Twitch');
        }
      } catch (e) { failed.push(`Twitch: ${e.message}`); }
    }
    if (on.kick) {
      try {
        const p = this.kickState(true);
        if (p) throw new Error(p);
        const body = { title, tags, categoryId: patch.kickCategoryId || undefined };
        if (title || tags || body.categoryId) {
          await this.deps.kickAuth.updateChannel(body);
          done.push('Kick');
        }
      } catch (e) { failed.push(`Kick: ${e.message}`); }
    }
    if (!done.length) throw new Error(failed.join(' · ') || 'No hay nada que cambiar.');
    const now = await this.get().catch(() => null);
    this.deps.changed?.(now);
    return { ...(now || {}), applied: done, warning: failed.join(' · ') };
  }

  async applyPreset(presetId) {
    const p = this.deps.cfg().presets.find(x => x.id === presetId);
    if (!p) throw new Error('Ese perfil no existe.');
    const patch = { tags: p.tags };
    if (p.title.trim()) patch.title = p.title;
    if (p.categoryId) patch.categoryId = p.categoryId;
    if (p.kickCategoryId) patch.kickCategoryId = p.kickCategoryId;
    else if (p.categoryName && this.targets().kick) patch.kickCategoryId = (await this.kickMatch(p.categoryName))?.id;
    if (p.language) patch.language = p.language;
    return this.apply(patch);
  }

  // «!titulo» (dice el actual) · «!titulo Texto nuevo» (tú y los mods) · igual con «!juego».
  // Funciona desde el chat de Twitch y desde el de Kick; el cambio se aplica en las plataformas marcadas.
  onCommand(command, args, m) {
    const c = this.deps.cfg();
    if (!c.chatCommands || (m.platform !== 'twitch' && m.platform !== 'kick')) return false;
    const isTitle = command === c.titleCommand, isGame = command === c.gameCommand;
    if (!isTitle && !isGame) return false;
    const say = t => this.deps.reply(m.platform, `@${m.user} ${t}`);
    const text = args.join(' ').trim();
    const run = async () => {
      if (!text) {
        const now = await this.get();
        const cat = m.platform === 'kick' ? (now.kickCategoryName || now.categoryName) : (now.categoryName || now.kickCategoryName);
        say(isTitle ? `📺 ${now.title || '(sin título)'}` : `🎮 Categoría: ${cat || '(sin categoría)'}`);
        return;
      }
      if (!allowed('mods', m.roles || {})) return;
      if (isTitle) {
        const r = await this.apply({ title: text });
        say(`✅ Título cambiado en ${r.applied.join(' y ')}: ${text.slice(0, 140)}${r.warning ? ` (⚠ ${r.warning})` : ''}`);
      } else {
        const on = this.targets();
        const patch = {};
        let name = '';
        if (on.twitch) {
          const found = await this.search(text, 'twitch').catch(() => []);
          const best = found.find(g => fold(g.name) === fold(text)) || found[0];
          if (best) { patch.categoryId = best.id; name = best.name; }
        }
        if (on.kick) {
          const found = await this.search(name || text, 'kick').catch(() => []);
          const best = found.find(g => fold(g.name) === fold(name || text)) || found[0];
          if (best) { patch.kickCategoryId = best.id; name = name || best.name; }
        }
        if (!name) { say(`no encontré ninguna categoría llamada «${text}».`); return; }
        const r = await this.apply(patch);
        say(`✅ Categoría cambiada a ${name} en ${r.applied.join(' y ')}.${r.warning ? ` (⚠ ${r.warning})` : ''}`);
      }
    };
    run().catch(e => say(`no se pudo: ${e.message}`));
    return true;
  }
}
