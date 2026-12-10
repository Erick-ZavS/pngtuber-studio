import { EventEmitter } from 'node:events';
import { allowed } from './chat-features.js';

// Bot de música: el chat pide canciones de YouTube, se forma una cola y la página /music.html
// (fuente de navegador en OBS) las reproduce con el reproductor oficial de YouTube.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';

export function videoIdFrom(text) {
  const s = String(text || '').trim();
  const m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/|music\.youtube\.com\/watch\?(?:.*&)?v=)([\w-]{11})/i.exec(s);
  if (m) return m[1];
  return /^[\w-]{11}$/.test(s) && /\d|[A-Z]/.test(s) && /[a-z]/.test(s) ? s : null;
}

const toSeconds = t => String(t || '').split(':').reduce((a, x) => a * 60 + (Number(x) || 0), 0);

// Busca en YouTube sin clave de API (lee los resultados de la página de búsqueda).
// Devuelve hasta 5 resultados (sin directos), el mejor primero.
export async function searchYouTube(query) {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIQAQ%253D%253D`;
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8' }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`YouTube respondió ${r.status}`);
  const html = await r.text();
  const start = html.indexOf('var ytInitialData = ');
  if (start < 0) throw new Error('No se pudo leer la búsqueda de YouTube.');
  const end = html.indexOf(';</script>', start);
  const data = JSON.parse(html.slice(start + 20, end));
  const found = [];
  const walk = o => {
    if (!o || typeof o !== 'object' || found.length >= 8) return;
    if (o.videoRenderer?.videoId) { found.push(o.videoRenderer); return; }
    for (const v of Object.values(o)) walk(v);
  };
  walk(data);
  const list = found.filter(v => v.lengthText).slice(0, 5).map(v => ({ // sin directos
    videoId: v.videoId,
    title: v.title?.runs?.map(x => x.text).join('') || 'Sin título',
    author: v.ownerText?.runs?.[0]?.text || '',
    duration: toSeconds(v.lengthText.simpleText)
  }));
  if (!list.length) throw new Error('No encontré esa canción en YouTube.');
  return list;
}

// ¿Permite el autor reproducirlo fuera de YouTube? oEmbed responde 401/403 cuando no.
// (Algunas discográficas bloquean solo ciertos sitios; eso solo se sabe al reproducir.)
async function embeddable(videoId) {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(5000) });
    return !(r.status === 401 || r.status === 403);
  } catch { return true; } // si no se puede comprobar, se intenta igual
}

const BLOCK_CODES = new Set([100, 101, 150, 153]);

// Quita de una lista los videos que no se pueden reproducir fuera de YouTube (se comprueban a la vez).
async function onlyEmbeddable(list) {
  const checks = await Promise.all(list.map(v => embeddable(v.videoId)));
  return list.filter((v, i) => checks[i]);
}

async function videoInfo(videoId) {
  const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
  if (r.status === 401 || r.status === 403) throw new Error('Ese video no se puede reproducir fuera de YouTube.');
  if (!r.ok) throw new Error('Ese video no existe o es privado.');
  const j = await r.json();
  return { videoId, title: j.title || 'Sin título', author: j.author_name || '', duration: 0 };
}

const fmt = s => (s ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '');

export class MusicBot extends EventEmitter {
  // deps: { cfg: () => config.music, reply(platform, text) }
  constructor(deps) {
    super();
    this.deps = deps;
    this.queue = [];
    this.current = null;
    this.paused = false;
    this.votes = new Set();
    this.players = 0; // páginas /music.html abiertas
    this.seq = 0;
    this.blocked = new Set(); // videos que YouTube no dejó reproducir aquí
  }

  state() {
    return { current: this.current, queue: this.queue, paused: this.paused, volume: this.deps.cfg().volume, widget: this.deps.cfg().widget, lyrics: this.deps.cfg().lyrics, players: this.players, votes: this.votes.size };
  }

  changed() { this.emit('state', this.state()); }

  reply(m, text) { if (m && this.deps.cfg().replies) this.deps.reply(m.platform, text); }

  // Añade una canción (desde el chat o desde el panel).
  async add(query, by = { user: 'Panel', platform: 'panel', roles: { broadcaster: true } }) {
    const c = this.deps.cfg();
    query = String(query || '').trim().slice(0, 200);
    if (!query) throw new Error('Escribe el nombre de la canción o un enlace de YouTube.');
    const privileged = by.roles?.broadcaster || by.roles?.mod;
    if (!privileged) {
      const mine = this.queue.filter(s => s.user.toLowerCase() === by.user.toLowerCase()).length;
      if (mine >= c.maxPerUser) throw new Error(`ya tienes ${mine} canciones en la cola (máximo ${c.maxPerUser}).`);
    }
    const id = videoIdFrom(query);
    let info, alts = [];
    if (id) info = await videoInfo(id);
    else {
      // Se descartan los videos que ya fallaron o cuyo autor no permite reproducirlos fuera de YouTube;
      // los demás resultados quedan de reserva por si el elegido falla al reproducirse.
      const ok = (await searchYouTube(query)).filter(v => !this.blocked.has(v.videoId) && (privileged || !v.duration || v.duration <= c.maxMinutes * 60));
      const good = await onlyEmbeddable(ok);
      if (!good.length) throw new Error(ok.length ? 'el autor de esa canción no permite reproducirla fuera de YouTube; prueba con otra versión (por ejemplo «letra» o «audio»).' : 'No encontré esa canción en YouTube.');
      [info, ...alts] = good;
    }
    if (!privileged && info.duration && info.duration > c.maxMinutes * 60) throw new Error(`«${info.title}» dura ${fmt(info.duration)}; el máximo es ${c.maxMinutes} min.`);
    const song = { id: `s${++this.seq}`, ...info, user: by.user, platform: by.platform, addedAt: Date.now() };
    Object.defineProperty(song, 'alts', { value: alts, writable: true }); // no se envía a las páginas
    this.queue.push(song);
    if (!this.current) this.next();
    else this.changed();
    return song;
  }

  next() {
    this.current = this.queue.shift() || null;
    this.votes.clear();
    this.paused = false;
    this.changed();
  }

  skip() { this.next(); }
  remove(id) { this.queue = this.queue.filter(s => s.id !== id); this.changed(); }
  clear() { this.queue = []; this.changed(); }
  setPaused(p) { this.paused = !!p; this.changed(); }
  move(id, dir) {
    const i = this.queue.findIndex(s => s.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= this.queue.length) return;
    [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
    this.changed();
  }

  // El reproductor avisa cuando termina, falla o sabe la duración real.
  ended(id) { if (this.current?.id === id) this.next(); }
  async failed(id, code) {
    if (this.current?.id !== id) return;
    const s = this.current;
    const blocked = BLOCK_CODES.has(code);
    if (blocked) this.blocked.add(s.videoId);
    // Si el autor no deja reproducirlo fuera de YouTube, se prueba otra versión de la misma canción
    // (otro resultado de la búsqueda, o se busca por el título si se pidió con enlace).
    if (blocked && (s.tries || 0) < 3) {
      s.tries = (s.tries || 0) + 1;
      let alts = (s.alts || []).filter(v => !this.blocked.has(v.videoId));
      if (!alts.length && !s.searched) {
        s.searched = true;
        try { alts = await onlyEmbeddable((await searchYouTube(s.title)).filter(v => !this.blocked.has(v.videoId))); } catch { alts = []; }
        if (this.current !== s) return; // cambió mientras buscaba
      }
      const alt = alts.shift();
      s.alts = alts;
      if (alt) {
        const before = s.title;
        // id nuevo: así el reproductor carga el otro video (y se ignoran avisos tardíos del anterior)
        Object.assign(s, { id: `s${++this.seq}`, videoId: alt.videoId, title: alt.title, author: alt.author, duration: alt.duration || 0 });
        this.emit('notice', `«${before}» no se puede reproducir fuera de YouTube; pruebo con otra versión: «${alt.title}».`);
        this.changed();
        return;
      }
    }
    this.emit('notice', `No se pudo reproducir «${s.title}» (${blocked ? 'el autor no permite reproducirlo fuera de YouTube' : `error ${code}`}). Paso a la siguiente.`);
    if (s.platform !== 'panel') this.deps.reply(s.platform, `@${s.user} no se pudo reproducir «${s.title}»; paso a la siguiente.`);
    this.next();
  }
  duration(id, seconds) {
    const c = this.deps.cfg();
    if (this.current?.id !== id || !seconds) return;
    this.current.duration = Math.round(seconds);
    if (seconds > c.maxMinutes * 60 + 5 && this.current.platform !== 'panel') {
      this.deps.reply(this.current.platform, `«${this.current.title}» es demasiado larga (${fmt(seconds)}); el máximo es ${c.maxMinutes} min.`);
      this.next();
    } else this.changed();
  }

  // Comandos del chat. Devuelve true si el mensaje era un comando de música.
  onCommand(command, args, m) {
    const c = this.deps.cfg();
    if (!c.enabled) return false;
    const can = allowed(c.who, m.roles);
    if (command === c.request) {
      if (!can) return true;
      if (!args) { this.reply(m, `@${m.user} escribe ${c.request} y el nombre de la canción o un enlace de YouTube.`); return true; }
      this.add(args, m).then(
        s => this.reply(m, `@${m.user} añadida: «${s.title}»${s.duration ? ` (${fmt(s.duration)})` : ''} · posición ${this.current?.id === s.id ? 'sonando ahora' : this.queue.indexOf(s) + 1}`),
        e => this.reply(m, `@${m.user} ${e.message}`)
      );
      return true;
    }
    if (command === c.skip) {
      if (!this.current) return true;
      const own = this.current.user.toLowerCase() === m.user.toLowerCase() && this.current.platform === m.platform;
      if (m.roles.broadcaster || m.roles.mod || own) { this.reply(m, `Saltando «${this.current.title}».`); this.skip(); return true; }
      if (!can) return true;
      this.votes.add(`${m.platform}:${m.user.toLowerCase()}`);
      if (this.votes.size >= c.voteSkip) { this.reply(m, `Votación completa: saltando «${this.current.title}».`); this.skip(); } else {
        this.reply(m, `@${m.user} voto para saltar: ${this.votes.size}/${c.voteSkip}.`);
        this.changed();
      }
      return true;
    }
    if (command === c.queue) {
      const list = this.queue.slice(0, 4).map((s, i) => `${i + 1}. ${s.title} (${s.user})`).join(' · ');
      this.reply(m, this.queue.length ? `Cola (${this.queue.length}): ${list}` : 'La cola está vacía.');
      return true;
    }
    if (command === c.song) {
      this.reply(m, this.current ? `Sonando: «${this.current.title}» pedida por ${this.current.user} · https://youtu.be/${this.current.videoId}` : 'No hay ninguna canción sonando.');
      return true;
    }
    if (command === c.pause || command === c.resume) {
      // Mismo comando para alternar: «!pausa» pausa (o reanuda si ya estaba en pausa) y «!seguir» reanuda.
      if (!(m.roles.broadcaster || allowed(c.pauseWho, m.roles))) return true;
      if (!this.current) { this.reply(m, 'No hay ninguna canción sonando.'); return true; }
      const pause = command === c.pause ? !this.paused : false;
      if (pause === this.paused) return true;
      this.setPaused(pause);
      this.reply(m, pause ? `⏸ Música en pausa (${c.resume} para seguir).` : `▶ Sigue sonando «${this.current.title}».`);
      return true;
    }
    if (command === c.remove) {
      const mine = this.queue.filter(s => s.user.toLowerCase() === m.user.toLowerCase());
      const last = mine.at(-1);
      if (last) { this.remove(last.id); this.reply(m, `@${m.user} quité «${last.title}» de la cola.`); }
      return true;
    }
    return false;
  }
}
