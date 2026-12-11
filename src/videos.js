import { EventEmitter } from 'node:events';
import { parseVideoUrl } from '../public/shared/defaults.js';

// Videos en pantalla (/video.html) y shoutouts («!so canal»).
//  - Videos: pegas un enlace de YouTube, Twitch (clip, video o directo), Kick (clip o video), TikTok o un .mp4
//    y se pone en una cola. La fuente de OBS lo reproduce y avisa al terminar.
//  - Shoutout: busca un clip al azar del canal (Twitch con tu sesión, o Kick) y lo pone el primero de la cola
//    con una tarjeta «¡Sigan a…!». También al recibir una raid, si lo activas.
// Solo se usan las vías oficiales: API de Twitch (Helix) y reproductores embebidos de cada web.
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36',
  Accept: 'application/json'
};
const MAX_QUEUE = 30;
const uid = () => Math.random().toString(36).slice(2, 10);
const getJson = async (url, opts = {}) => {
  const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(8000), ...opts });
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
  return r.json();
};
const twitchSecs = d => { // «1h2m3s» → segundos
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(String(d || ''));
  return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
};
// Etiquetas de contenido de Twitch, en palabras (para explicar por qué un shoutout sale sin clip).
const LABEL_NAMES = { MatureGame: 'juego para adultos', ProfanityVulgarity: 'lenguaje fuerte', SexualThemes: 'temas sexuales', DrugsIntoxication: 'drogas o alcohol',
  Gambling: 'apuestas', ViolentGraphic: 'violencia explícita', DebatedSocialIssuesAndPolitics: 'política o temas polémicos' };
const labelText = ids => [...new Set((ids || []).map(id => LABEL_NAMES[id] || id))].join(', ');
const kickSlug = s => String(s || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
const MAX_HISTORY = 50;
// Los canales de Twitch con etiquetas de contenido (juego para adultos, lenguaje, apuestas…) muestran en el
// reproductor embebido el aviso «Este contenido podría no ser apto para todo el público», que hay que pulsar
// a mano: en OBS el video se quedaría parado detrás del aviso.
const MATURE_MSG = 'Ese canal de Twitch está marcado como contenido para adultos: Twitch pide confirmar con un clic antes de verlo y en OBS se quedaría parado en el aviso.';
async function twitchLabels(tw, id) {
  if (!tw.auth || !id) return [];
  const ch = (await tw.helix('GET', `/channels?broadcaster_id=${encodeURIComponent(id)}`).catch(() => ({}))).data?.[0];
  return (ch?.content_classification_labels || []).filter(Boolean);
}
// Enlace para abrir el video en su web (historial).
export function videoLink(it) {
  if (it.url) return it.url;
  switch (it.kind) {
    case 'youtube': return `https://youtu.be/${it.ytId}`;
    case 'twitch-clip': return `https://clips.twitch.tv/${it.clip}`;
    case 'twitch-vod': return `https://www.twitch.tv/videos/${it.vod}`;
    case 'twitch-live': return `https://www.twitch.tv/${it.live}`;
    case 'tiktok': return `https://www.tiktok.com/@${it.channel || 'tiktok'}/video/${it.tiktok}`;
    default: return it.src || '';
  }
}

export class Videos extends EventEmitter {
  // deps: { cfg: () => config.videos, twitch }
  constructor(deps) {
    super();
    this.deps = deps;
    this.queue = [];
    this.current = null;
    this.timer = null;
    this.history = []; // los que ya salieron: { ...video, playedAt } (se borran solos pasados X minutos)
    this.pruner = setInterval(() => this.prune(), 15000);
    this.pruner.unref?.();
  }

  state() {
    return { current: this.current, queue: this.queue, history: this.history, historyMin: this.deps.cfg().historyMin, now: Date.now() };
  }
  changed() { this.emit('state', this.state()); }

  // Pide los datos del video a la web de origen. Devuelve el elemento listo para la cola.
  async resolve(raw) {
    let p = parseVideoUrl(raw);
    if (!p) throw new Error('Ese enlace no es de YouTube, Twitch, Kick, TikTok ni un video .mp4.');
    if (p.kind === 'tiktok-short') p = await this.expandTiktok(p.url);
    const it = { id: uid(), kind: p.kind, title: '', channel: p.channel || '', thumb: '', duration: 0, start: p.start || 0, vertical: !!p.vertical, platform: '' };
    switch (p.kind) {
      case 'youtube': {
        it.platform = 'youtube'; it.ytId = p.id;
        try {
          const j = await getJson(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${p.id}`)}`);
          it.title = j.title || ''; it.channel = j.author_name || ''; it.thumb = j.thumbnail_url || '';
        } catch (e) {
          if (e.status === 401 || e.status === 403) throw new Error('Ese video de YouTube no se puede poner fuera de YouTube (lo bloqueó su autor).');
          if (e.status === 404 || e.status === 400) throw new Error('Ese video de YouTube no existe o es privado.');
        }
        it.thumb ||= `https://i.ytimg.com/vi/${p.id}/hqdefault.jpg`;
        break;
      }
      case 'twitch-clip': {
        it.platform = 'twitch'; it.clip = p.id;
        const c = await this.twitchClip(p.id).catch(() => null);
        if (c) Object.assign(it, { title: c.title, channel: c.broadcaster_name, thumb: c.thumbnail_url, duration: Math.ceil(c.duration || 0) });
        if (c && (await twitchLabels(this.deps.twitch, c.broadcaster_id)).length) throw new Error(MATURE_MSG);
        break;
      }
      case 'twitch-vod': {
        it.platform = 'twitch'; it.vod = p.id;
        if (this.deps.twitch.auth) {
          const v = (await this.deps.twitch.helix('GET', `/videos?id=${p.id}`).catch(() => ({}))).data?.[0];
          if (v) Object.assign(it, { title: v.title, channel: v.user_name, thumb: String(v.thumbnail_url || '').replace('%{width}', '640').replace('%{height}', '360'), duration: twitchSecs(v.duration) });
          if (v && (await twitchLabels(this.deps.twitch, v.user_id)).length) throw new Error(MATURE_MSG);
        }
        break;
      }
      case 'twitch-live': {
        it.platform = 'twitch'; it.live = p.id; it.title = `Directo de ${p.id}`; it.channel = p.id;
        const u = this.deps.twitch.auth ? (await this.deps.twitch.helix('GET', `/users?login=${encodeURIComponent(p.id)}`).catch(() => ({}))).data?.[0] : null;
        if (u && (await twitchLabels(this.deps.twitch, u.id)).length) throw new Error(MATURE_MSG);
        break;
      }
      case 'kick-clip': {
        it.platform = 'kick';
        const j = await getJson(`https://kick.com/api/v2/clips/${encodeURIComponent(p.id)}`).catch(() => null);
        const c = j?.clip || j;
        const src = c?.video_url || c?.clip_url;
        if (!src) throw new Error('No se pudo leer ese clip de Kick (puede que Kick no deje verlo desde fuera ahora mismo).');
        Object.assign(it, { src, hls: /\.m3u8/i.test(src), title: c.title || 'Clip de Kick', channel: c.channel?.username || c.channel?.slug || p.channel, thumb: c.thumbnail_url || '', duration: Math.ceil(c.duration || 0) });
        break;
      }
      case 'kick-vod': {
        it.platform = 'kick';
        const v = await getJson(`https://kick.com/api/v1/video/${encodeURIComponent(p.id)}`).catch(() => null);
        if (!v?.source) throw new Error('No se pudo leer ese video de Kick.');
        const ls = v.livestream || {};
        Object.assign(it, { src: v.source, hls: /\.m3u8/i.test(v.source), title: ls.session_title || 'Video de Kick', channel: ls.channel?.user?.username || ls.channel?.slug || p.channel || '', thumb: ls.thumbnail || '', duration: Math.round((ls.duration || 0) / 1000) });
        break;
      }
      case 'tiktok': {
        it.platform = 'tiktok'; it.tiktok = p.id; it.vertical = true;
        try {
          const j = await getJson(`https://www.tiktok.com/oembed?url=${encodeURIComponent(`https://www.tiktok.com/@${p.channel || 'tiktok'}/video/${p.id}`)}`);
          it.title = j.title || ''; it.channel = j.author_name || p.channel || ''; it.thumb = j.thumbnail_url || '';
        } catch { /* sin datos: se reproduce igual */ }
        break;
      }
      case 'file':
        it.platform = 'file'; it.src = p.url; it.hls = p.hls;
        it.title = decodeURIComponent(new URL(p.url).pathname.split('/').pop() || 'Video');
        break;
    }
    if (!it.title) it.title = { 'twitch-vod': 'Video de Twitch', 'kick-clip': 'Clip de Kick' }[it.kind] || { youtube: 'Video de YouTube', twitch: 'Clip de Twitch', kick: 'Video de Kick', tiktok: 'Video de TikTok' }[it.platform] || 'Video';
    return it;
  }

  // vm.tiktok.com/XXXX y tiktok.com/t/XXXX redirigen al enlace largo.
  async expandTiktok(url) {
    let u = url;
    for (let i = 0; i < 4; i++) {
      const r = await fetch(u, { redirect: 'manual', headers: HEADERS, signal: AbortSignal.timeout(8000) }).catch(() => null);
      const loc = r?.headers.get('location');
      if (!loc) break;
      u = new URL(loc, u).href;
      const p = parseVideoUrl(u);
      if (p?.kind === 'tiktok') return p;
    }
    throw new Error('No se pudo abrir ese enlace corto de TikTok. Copia el enlace completo del video.');
  }

  async twitchClip(id) {
    if (!this.deps.twitch.auth) return null;
    return (await this.deps.twitch.helix('GET', `/clips?id=${encodeURIComponent(id)}`)).data?.[0] || null;
  }

  async add(raw, by = '') {
    if (!this.deps.cfg().enabled) throw new Error('Los videos en pantalla están desactivados.');
    if (this.queue.length >= MAX_QUEUE) throw new Error(`La cola ya tiene ${MAX_QUEUE} videos.`);
    const it = await this.resolve(String(raw || '').trim());
    it.by = String(by || '').slice(0, 40);
    it.url = /^https?:\/\//i.test(String(raw).trim()) ? String(raw).trim().slice(0, 500) : '';
    return this.push(it);
  }

  // first: se pone el siguiente (los shoutouts no esperan a toda la cola).
  push(it, first = false) {
    if (first) this.queue.unshift(it); else this.queue.push(it);
    if (!this.current) this.next(); else this.changed();
    return it;
  }

  next() {
    clearTimeout(this.timer);
    this.remember(this.current);
    this.current = this.queue.shift() || null;
    if (this.current) {
      this.current.startedAt = Date.now();
      this.arm();
    }
    this.changed();
  }

  // Por si no hay ninguna fuente abierta que avise del final: se pasa solo al siguiente.
  arm() {
    clearTimeout(this.timer);
    const c = this.current;
    if (!c) return;
    const max = c.maxSec || this.deps.cfg().maxSec;
    let sec = c.duration ? c.duration - (c.start || 0) : (max || 600);
    if (max) sec = Math.min(sec, max);
    if (c.kind === 'card') sec = c.duration;
    const left = Math.max(1, sec + 4) * 1000 - (Date.now() - c.startedAt);
    this.timer = setTimeout(() => { if (this.current === c) this.next(); }, Math.max(500, left));
  }

  // Historial: cada video que sale (terminado o saltado) se guarda y se borra solo pasados «historyMin» minutos.
  remember(it) {
    if (!it || it.kind === 'card') return;
    const { startedAt, ...rest } = it;
    this.history.unshift({ ...rest, link: videoLink(it), playedAt: Date.now() });
    this.history = this.history.slice(0, MAX_HISTORY);
  }
  prune() {
    const min = this.deps.cfg().historyMin;
    if (!min || !this.history.length) return;
    const cut = Date.now() - min * 60000;
    const keep = this.history.filter(h => h.playedAt > cut);
    if (keep.length !== this.history.length) { this.history = keep; this.changed(); }
  }
  clearHistory() { this.history = []; this.changed(); return { ok: true }; }
  // Volver a poner uno del historial (al final de la cola).
  replay(id) {
    const h = this.history.find(x => x.id === id);
    if (!h) throw new Error('Ese video ya no está en el historial.');
    if (this.queue.length >= MAX_QUEUE) throw new Error(`La cola ya tiene ${MAX_QUEUE} videos.`);
    const { playedAt, link, ...it } = h;
    return this.push({ ...it, id: uid(), so: undefined, maxSec: undefined, startedAt: 0 });
  }

  ended(id) { if (this.current?.id === id) this.next(); return { ok: true }; }
  failed(id, text) {
    if (this.current?.id !== id) return { ok: true };
    this.emit('notice', `No se pudo reproducir «${this.current.title}»${text ? `: ${String(text).slice(0, 120)}` : ''}.`);
    this.next();
    return { ok: true };
  }
  duration(id, sec) {
    const c = this.current;
    if (c?.id !== id || !(sec > 0) || c.duration) return { ok: true };
    c.duration = Math.round(sec);
    this.arm();
    this.changed();
    return { ok: true };
  }
  skip() { this.next(); return { ok: true }; }
  remove(id) { this.queue = this.queue.filter(x => x.id !== id); this.changed(); return { ok: true }; }
  clear() { this.queue = []; this.next(); return { ok: true }; }
  stop() { clearTimeout(this.timer); clearInterval(this.pruner); }
}

// ---------------- Shoutout ----------------
export class Shoutout {
  // deps: { cfg: () => config.shoutout, videosCfg: () => config.videos, twitch, videos, reply(platform, text), notice(text) }
  constructor(deps) {
    this.deps = deps;
    this.lastUse = 0;
    this.recentClips = new Map(); // canal -> ids de los últimos clips puestos (para no repetir)
  }

  onRaid(ev) {
    const c = this.deps.cfg();
    if (!c.enabled || !c.onRaid || ev.test || (Number(ev.amount) || 0) < c.raidMin || !ev.user) return;
    setTimeout(() => this.run({ name: ev.user, platform: ev.platform, raid: true }).catch(e => this.deps.notice(e.message)), c.raidDelaySec * 1000);
  }

  // «!so canal». Devuelve true si el comando era este.
  onCommand(command, args, m) {
    const c = this.deps.cfg();
    if (!c.enabled || command !== c.command) return false;
    const r = m.roles || {};
    if (!(r.broadcaster || (c.who === 'mods' && r.mod))) return true;
    const name = String(args[0] || '');
    if (!name) { this.deps.reply(m.platform, `@${m.user} usa: ${c.command} nombre_del_canal`); return true; }
    if (!r.broadcaster && Date.now() - this.lastUse < c.cooldownSec * 1000) return true;
    this.run({ name, platform: m.platform, by: m.user }).catch(e => this.deps.reply(m.platform, `@${m.user} ${e.message}`));
    return true;
  }

  async run({ name, platform = 'twitch', by = '', raid = false }) {
    const c = this.deps.cfg();
    const login = String(name || '').trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?(twitch\.tv|kick\.com)\//i, '').split(/[/?#\s]/)[0].toLowerCase();
    if (!/^[a-z0-9_-]{2,40}$/.test(login)) throw new Error('Ese nombre de canal no es válido.');
    this.lastUse = Date.now();
    // Primero en la plataforma de donde viene (el chat o la raid) y si no, en la otra.
    const order = platform === 'kick' ? ['kick', 'twitch'] : ['twitch', 'kick'];
    let info = null, why = '';
    for (const p of order) {
      try { info = p === 'twitch' ? await this.twitchInfo(login, c) : await this.kickInfo(login); } catch (e) { why ||= e.message; }
      if (info) break;
    }
    if (!info) throw new Error(why || `No encontré el canal «${login}» en Twitch ni en Kick.`);
    // Sin clips en esa plataforma (p. ej. una cuenta vieja de Twitch con el mismo nombre que un streamer de Kick):
    // si en la otra hay un canal con ese nombre y con clips, se usa ese.
    if (c.playClip && !info.clips?.length) {
      const other = info.platform === 'twitch' ? 'kick' : 'twitch';
      const alt = await (other === 'twitch' ? this.twitchInfo(login, c) : this.kickInfo(login)).catch(() => null);
      if (alt?.clips?.length) info = alt;
    }
    const text = c.message.replace(/\{name\}/g, info.name).replace(/\{game\}/g, info.game || 'algo genial').replace(/\{url\}/g, info.url).replace(/\{user\}/g, by || '').replace(/\{login\}/g, info.login);
    if (text.trim()) this.deps.reply(platform, text);
    if (!this.deps.videosCfg().enabled) {
      const reason = 'Videos en pantalla está apagado (Interacción → Videos y shoutouts): solo se anuncia en el chat.';
      this.deps.notice(`Shoutout a ${info.name} sin clip: ${reason}`);
      return { ok: true, name: info.name, clip: false, reason };
    }
    const card = { name: info.name, avatar: info.avatar, game: info.game, url: info.url.replace(/^https:\/\//, ''), platform: info.platform, raid };
    const clip = c.playClip ? this.pickClip(info) : null;
    let reason = '';
    if (!c.playClip) reason = 'Tienes desactivado poner un clip en los shoutouts.';
    else if (!clip && info.mature && c.mature !== 'clip') reason = `Twitch marca el canal de ${info.name} con «${labelText(info.labels)}», así que su clip pediría confirmar con un clic y en OBS se quedaría parado. Si quieres el clip igual, cambia «Canales de Twitch para adultos» a «Poner el clip igual».`;
    else if (!clip) reason = `${info.name} no tiene clips ni videos públicos en ${info.platform === 'kick' ? 'Kick' : 'Twitch'}.`;
    if (reason) this.deps.notice(`Shoutout a ${info.name} sin clip: ${reason}`);
    const base = { id: uid(), so: card, by, start: 0, channel: info.name, platform: info.platform, startedAt: 0, maxSec: c.clipMaxSec };
    if (clip) this.deps.videos.push({ ...base, ...clip }, true);
    else this.deps.videos.push({ ...base, kind: 'card', title: `¡Sigan a ${info.name}!`, duration: 8 }, true);
    return { ok: true, name: info.name, clip: !!clip, reason };
  }

  pickClip(info) {
    const list = info.clips || [];
    if (!list.length) return null;
    const seen = this.recentClips.get(info.key) || [];
    const fresh = list.filter(x => !seen.includes(x.ref));
    const pick = (fresh.length ? fresh : list)[Math.floor(Math.random() * (fresh.length ? fresh : list).length)];
    this.recentClips.set(info.key, [...seen, pick.ref].slice(-Math.min(10, Math.max(1, list.length - 1))));
    return pick.item;
  }

  async twitchInfo(login, c) {
    const tw = this.deps.twitch;
    if (!tw.auth) throw new Error('Para los shoutouts de Twitch inicia sesión en Conexiones → Twitch.');
    const u = (await tw.helix('GET', `/users?login=${login}`)).data?.[0];
    if (!u) return null;
    const ch = (await tw.helix('GET', `/channels?broadcaster_id=${u.id}`).catch(() => ({}))).data?.[0] || {};
    const labels = ch.content_classification_labels || [];
    const mature = labels.length > 0;
    let clips = [];
    // Canal para adultos: el reproductor de Twitch pediría confirmar; se pone solo la tarjeta (salvo que elijas lo contrario).
    if (c.playClip && !(mature && c.mature !== 'clip')) {
      const since = c.recentDays ? `&started_at=${new Date(Date.now() - c.recentDays * 86400000).toISOString()}` : '';
      const getClips = async q => ((await tw.helix('GET', `/clips?broadcaster_id=${u.id}&first=50${q}`).catch(() => ({}))).data || [])
        .map(x => ({ ref: x.id, item: { kind: 'twitch-clip', clip: x.id, title: x.title, thumb: x.thumbnail_url, duration: Math.ceil(x.duration || 0) } }));
      clips = await getClips(since);
      // Si no hay clips de los últimos días, se usan los de siempre antes que dejar solo la tarjeta.
      if (!clips.length && since) clips = await getClips('');
      // Sin ningún clip: un trozo de su último video (resumen o directo guardado), si lo hay.
      if (!clips.length) clips = await this.twitchVodClips(u.id, c);
    }
    return { platform: 'twitch', key: `t:${u.login}`, login: u.login, name: u.display_name || u.login, avatar: u.profile_image_url || '', game: ch.game_name || '', url: `https://twitch.tv/${u.login}`, clips, mature, labels };
  }

  // Trozos de los últimos videos del canal (primero resúmenes, luego directos guardados) para cuando no tiene clips.
  async twitchVodClips(userId, c) {
    const tw = this.deps.twitch, len = Math.min(c.clipMaxSec || 60, 45);
    for (const type of ['highlight', 'archive', 'upload']) {
      const vids = ((await tw.helix('GET', `/videos?user_id=${userId}&first=5&type=${type}`).catch(() => ({}))).data || [])
        .map(v => ({ v, sec: twitchSecs(v.duration) })).filter(x => x.sec >= 20 && x.v.viewable !== 'private');
      if (vids.length) return vids.map(({ v, sec }) => {
        const start = sec > len * 2 ? Math.floor(Math.random() * (sec - len - 10)) + 5 : 0;
        return { ref: `v${v.id}`, item: { kind: 'twitch-vod', vod: v.id, start, title: v.title || 'Video de Twitch', thumb: String(v.thumbnail_url || '').replace('%{width}', '640').replace('%{height}', '360'), duration: sec, maxSec: len } };
      });
    }
    return [];
  }

  async kickInfo(login) {
    const slug = kickSlug(login);
    const ch = await getJson(`https://kick.com/api/v2/channels/${slug}`).catch(e => { if (e.status === 404) return null; throw new Error('Kick no respondió.'); });
    if (!ch?.slug) return null;
    let clips = [];
    if (this.deps.cfg().playClip) {
      const j = await getJson(`https://kick.com/api/v2/channels/${slug}/clips?sort=view&time=all`).catch(() => null);
      clips = (j?.clips || []).filter(x => x.video_url || x.clip_url).slice(0, 50).map(x => {
        const src = x.video_url || x.clip_url;
        return { ref: x.id, item: { kind: 'kick-clip', src, hls: /\.m3u8/i.test(src), title: x.title || 'Clip de Kick', thumb: x.thumbnail_url || '', duration: Math.ceil(x.duration || 0) } };
      });
    }
    const game = ch.livestream?.categories?.[0]?.name || ch.recent_categories?.[0]?.name || ch.previous_livestreams?.[0]?.categories?.[0]?.name || '';
    return { platform: 'kick', key: `k:${ch.slug}`, login: ch.slug, name: ch.user?.username || ch.slug, avatar: ch.user?.profile_pic || '', game, url: `https://kick.com/${ch.slug}`, clips };
  }
}
