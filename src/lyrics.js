// Letra de la canción que suena (LRCLIB: base de datos libre y gratuita, sin clave).
// Con tiempos (LRC) se puede mostrar línea a línea al ritmo de la canción; si solo hay texto, se muestra sin tiempos.
const API = 'https://lrclib.net/api';
const UA = 'Mozilla/5.0 (compatible; lyrics-client/1.0)';
const cache = new Map(); // videoId -> Promise<resultado>

// «Artista - Canción (Official Video) [4K]» -> { artist, track }
export function parseTitle(title = '', author = '') {
  let t = String(title)
    .replace(/[([【](?:[^)\]】]*?)(official|oficial|video|vídeo|audio|lyrics?|letra|visuali[sz]er|hd|4k|remaster(?:ed)?|mv|m\/v|live|en vivo|videoclip|clip)[^)\]】]*[)\]】]/gi, ' ')
    .replace(/\s*[|｜•].*$/, '')
    .replace(/#\S+/g, ' ')
    .replace(/\s+/g, ' ').trim();
  let artist = String(author).replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').replace(/\s*(official|oficial)$/i, '').trim();
  const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(t);
  if (m) { artist = m[1].trim(); t = m[2].trim(); }
  const track = t.replace(/\s+(ft\.?|feat\.?|featuring|con)\s+.*$/i, '').replace(/["“”]/g, '').trim();
  return { artist: artist.replace(/\s+(ft\.?|feat\.?|x|&)\s+.*$/i, '').trim(), track };
}

// «[01:23.45] texto» -> [{ t: 83.45, text }]
export function parseLrc(lrc = '') {
  const out = [];
  for (const line of String(lrc).split(/\r?\n/)) {
    const times = [...line.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!times.length) continue;
    const text = line.replace(/\[[^\]]*\]/g, '').trim();
    for (const [, mm, ss, frac = '0'] of times) out.push({ t: Number(mm) * 60 + Number(ss) + Number(`0.${frac}`), text });
  }
  return out.sort((a, b) => a.t - b.t);
}

async function search(params) {
  const r = await fetch(`${API}/search?${new URLSearchParams(params)}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`LRCLIB ${r.status}`);
  const j = await r.json();
  return Array.isArray(j) ? j : [];
}

// La mejor coincidencia: con tiempos, y con la duración más parecida a la del video.
function pick(list, duration) {
  const usable = list.filter(x => !x.instrumental && (x.syncedLyrics || x.plainLyrics));
  const score = x => (x.syncedLyrics ? 0 : 1000) + (duration && x.duration ? Math.abs(x.duration - duration) : 30);
  return usable.sort((a, b) => score(a) - score(b))[0] || null;
}

async function find({ title, author, duration }) {
  const { artist, track } = parseTitle(title, author);
  if (!track) return { found: false };
  let list = [];
  if (artist) list = await search({ track_name: track, artist_name: artist });
  if (!list.length) list = await search({ q: `${artist} ${track}`.trim() });
  if (!list.length && artist) list = await search({ q: track });
  const best = pick(list, duration);
  if (!best) return { found: false, artist, track };
  const lines = parseLrc(best.syncedLyrics || '');
  return {
    found: true, artist: best.artistName, track: best.trackName, duration: best.duration || 0,
    synced: lines.length > 0, lines,
    plain: lines.length ? '' : String(best.plainLyrics || '').slice(0, 6000)
  };
}

// { videoId, title, author, duration } -> { found, synced, lines, plain, artist, track }
export function lyricsFor(song) {
  const key = song.videoId;
  if (!cache.has(key)) {
    const p = find(song).catch(err => { cache.delete(key); return { found: false, error: err.message }; });
    cache.set(key, p);
    if (cache.size > 200) cache.delete(cache.keys().next().value);
  }
  return cache.get(key);
}
