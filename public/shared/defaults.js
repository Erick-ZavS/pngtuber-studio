// Valores por defecto compartidos entre el servidor (Node) y el navegador.

export const DEFAULT_EFFECTS = {
  transitionMs: 80,           // fundido entre imagen de reposo y de hablar
  glow: { enabled: true, color: '#7cf7ff', size: 5, strength: 0.85, brightness: 0.12 },
  dim: { enabled: true, amount: 0.22 },          // oscurece al estar en silencio
  bounce: { enabled: true, height: 5, stiffness: 260, damping: 14, syllables: true },
  squash: { enabled: true, amount: 0.5 },        // estirar / aplastar con el rebote
  sway: { enabled: true, degrees: 2, speed: 1.6 },   // balanceo suave al hablar
  breathe: { enabled: true, amount: 1, speed: 0.9 }, // respiración en reposo
  scaleTalk: { enabled: false, amount: 4 },      // % de zoom al hablar
  shake: { enabled: false, amount: 0.6 },        // temblor (% de la altura)
  blink: { enabled: true, minMs: 2500, maxMs: 6000, durationMs: 130 },
  shout: { enabled: true, zoom: 6, shake: 1.2, glow: 0.6 }, // gesto «Gritando» al hablar muy fuerte
  sing: { enabled: true, bpm: 100, sway: 4, bob: 2, notes: true }, // gesto «Cantando» mientras suena una canción del bot de música
  muted: { style: 'gray' }                       // gray | hide | none
};

export const DEFAULT_LAYOUT = { scale: 1, flip: false, offsetY: 0 };
// Mascota viva (avatares con la fuente «Voz del chat»): pasear, volar, dormirse y reaccionar al chat.
// roam: pasea por abajo (la fuente de OBS debe ocupar toda la pantalla) · size: % del alto de la pantalla
// faces: hacia dónde mira la imagen (front = de frente; se inclina al caminar en vez de girarse)
export const DEFAULT_MASCOT = { roam: false, size: 28, speed: 1, fly: true, wings: true, wingColor: '#c9bfff', faces: 'front', sleep: true, react: true, hideInGames: true };
// Gestos de la mascota (no dependen de sus imágenes). words: palabras del chat que lo provocan;
// names: cómo se pide con el comando (!mascota baila).
export const MASCOT_GESTURES = [
  { id: 'wave', icon: '👋', label: 'Saludar', names: ['saluda', 'hola', 'saludo'], words: ['hola', 'holi', 'buenas', 'hello', 'hi ', 'adios', 'adiós', 'chao', 'bye'] },
  { id: 'jump', icon: '🦘', label: 'Saltar', names: ['salta', 'salto', 'brinca'], words: ['gg', 'vamos', 'pog', 'wow', 'increíble', 'increible'] },
  { id: 'love', icon: '❤️', label: 'Amor', names: ['amor', 'love', 'corazon', 'corazón', 'besito'], words: ['<3', '❤', 'te quiero', 'te amo', 'lindo', 'linda', 'cute'] },
  { id: 'laugh', icon: '😂', label: 'Reír', names: ['rie', 'ríe', 'risa', 'jaja'], words: ['jaja', 'jsjs', 'xd', 'lol', 'lmao', '😂', '🤣', 'kekw'] },
  { id: 'surprise', icon: '😮', label: 'Sorpresa', names: ['sorpresa', 'asusta', 'susto'], words: ['qué?!', 'que?!', 'omg', 'wtf', 'noo', 'nooo', '😱', '😮'] },
  { id: 'confused', icon: '❓', label: 'Duda', names: ['duda', 'piensa', 'confundido'], words: ['???', '¿qué', 'que dice', 'no entiendo', '🤔'] },
  { id: 'angry', icon: '😠', label: 'Enfado', names: ['enfado', 'enojo', 'grr', 'furia'], words: ['grr', '😠', '😡', 'enojado', 'enfadado'] },
  { id: 'dance', icon: '💃', label: 'Bailar', names: ['baila', 'baile', 'dance'], words: ['baila', 'fiesta', 'party', '🎉', '💃', 'catjam'] },
  { id: 'spin', icon: '💫', label: 'Girar', names: ['gira', 'vuelta', 'giro'], words: ['vuelta', 'gira'] },
  { id: 'flip', icon: '🤸', label: 'Voltereta', names: ['voltereta', 'mortal', 'flip'], words: ['voltereta', 'mortal'] },
  { id: 'shy', icon: '😳', label: 'Vergüenza', names: ['verguenza', 'vergüenza', 'timido', 'tímido'], words: ['😳', 'uwu', 'owo', '>///<'] },
  { id: 'fly', icon: '🪽', label: 'Volar', names: ['vuela', 'volar', 'vuelo'], words: ['vuela', 'vuelo'] },
  { id: 'sleep', icon: '💤', label: 'Dormir', names: ['duerme', 'dormir', 'siesta'], words: ['buenas noches', 'a dormir', 'zzz', '😴'] }
];

export const DEFAULT_CONFIG = {
  avatars: [],
  scenes: [],
  mic: { deviceId: '', threshold: 0.4, holdMs: 220, shoutThreshold: 0.85, shoutHoldMs: 400, gain: 1, noiseSuppression: true, autoStart: true },
  discord: { token: '', guildId: '', channelId: '', autoConnect: false, autoJoin: true, shout: true, shoutThreshold: 0.8, shoutHoldMs: 400 },
  obs: { host: '127.0.0.1', port: 4455, password: '', autoConnect: false, width: 800, height: 800 },
  twitch: { clientId: '', auth: null, autoConnect: true },
  kick: { channel: '', autoConnect: true, relayUrl: '', relayKey: '', auth: null },
  alerts: null, // se rellena con normalizeAlerts()
  chat: null,   // normalizeChat()
  music: null,  // normalizeMusic()
  throws: null, // normalizeThrows()
  wheels: null, // normalizeWheels()
  games: null,  // normalizeGames()
  replay: null, // normalizeReplay()
  goals: null,  // normalizeGoals()
  stream: null, // normalizeStream()
  videos: null,  // normalizeVideos()
  shoutout: null, // normalizeShoutout()
  raids: null,   // normalizeRaids()
  rewards: null, // normalizeRewards()
  decor: null    // normalizeDecor()
};

// ---------------- Chat y pantalla de moderadores ----------------
// El chat se lee para el bot de música, las rachas de emotes y la lluvia de emotes de las alertas.
// En la «pantalla de moderadores» (chat-overlay) solo escriben y ponen stickers las personas
// a las que el streamer da un enlace privado; el chat normal no puede.
const WHO = ['all', 'subs', 'mods'];
export const DEFAULT_CHAT = {
  enabled: true,
  twitchChannel: '',  // vacío = el canal con el que iniciaste sesión en Twitch
  board: { stickers: [], duration: 15, maxItems: 20 },
  mods: { room: '', users: [], wheels: true, music: true }, // users: [{ id, name, token }] · wheels: ruletas · music: controlar la música
  streak: { enabled: true, min: 3, gapSec: 25, strict: false, perMessage: 5, emojis: true, position: 'mr', scale: 1 },
  // Voz del chat (TTS): lee los mensajes de Twitch y Kick (la mascota «habla» con ella).
  tts: {
    enabled: false, readNames: true, template: '{user} dice: {message}',
    skipCommands: true, skipLinks: true, readEmotes: false, readEmojis: false,
    who: 'all', platforms: { twitch: true, kick: true },
    ignore: 'nightbot, streamelements, streamlabs, moobot, fossabot, wizebot, botrix, kickbot',
    voice: '', rate: 0, volume: 0.8, maxChars: 200, maxQueue: 6
  },
  // Globo de texto de la mascota: solo muestra el comentario que fijes a mano.
  bubble: { position: 'auto', scale: 1, showUser: true, style: 'classic', bg: '#ffffff', fg: '#1b1530', border: '#1b1530', opacity: 1, borderWidth: 1, radius: 1, font: 'Poppins', maxWidth: 92, shadow: true, tail: true },
  // Chat en pantalla (/chat.html): los mensajes del chat con varios diseños.
  box: null, // normalizeChatBox()
  // Comando para que el chat pida gestos a la mascota: «!mascota baila».
  mascot: { enabled: true, command: '!mascota', cooldownSec: 4 },
  // «!comandos»: responde con la lista de comandos que puede usar todo el mundo.
  help: { enabled: true, command: '!comandos', cooldownSec: 30, extra: '' },
  // Comandos propios: «!redes» → «Sígueme en…». Ver normalizeCommands().
  commands: null
};
// Comandos propios del chat con respuesta (variables: {user} {target} {args} {count} {random} {random:1-6} {pick:a|b|c}).
export const COMMAND_EXAMPLES = [
  { command: '!redes', response: '📱 Sígueme también en Instagram y TikTok: @tu_usuario', cooldownSec: 30 },
  { command: '!dado', response: '🎲 {user} tira el dado y saca un {random:1-6}', cooldownSec: 5 },
  { command: '!abrazo', response: '🤗 {user} le da un abrazo enorme a {target}', cooldownSec: 10 },
  { command: '!amor', response: '💘 El amor entre {user} y {target} es del {random} %', cooldownSec: 10 },
  { command: '!8ball', response: '🎱 {pick:Sí, sin duda|Ni lo sueñes|Pregúntame luego|Probablemente|Mis fuentes dicen que no}', cooldownSec: 5 },
  { command: '!muertes', response: '💀 El streamer ya ha muerto {count} veces hoy', cooldownSec: 5 }
];
export function normalizeCommands(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).slice(0, 100).map(c => {
    const o = isObj(c) ? c : {};
    return {
      id: /^[\w-]{1,40}$/.test(String(o.id || '')) ? String(o.id) : uid(),
      enabled: o.enabled !== false,
      command: cleanCommand(o.command, ''),
      aliases: String(o.aliases ?? '').split(/[\s,]+/).map(a => cleanCommand(a, '')).filter(Boolean).slice(0, 5).join(' '),
      response: String(o.response ?? '').replace(/\s*\n\s*/g, ' ').slice(0, 450),
      who: WHO.includes(o.who) ? o.who : 'all',
      cooldownSec: Math.round(num(o.cooldownSec, 10, 0, 3600)),
      userCooldownSec: Math.round(num(o.userCooldownSec, 0, 0, 3600)),
      count: Math.round(num(o.count, 0, 0, 1e9))
    };
  }).filter(c => c.command && !seen.has(c.command) && seen.add(c.command));
}
// Rellena la respuesta de un comando. ctx: { user, args: [], count }
export function fillCommandText(response, ctx = {}) {
  const user = String(ctx.user || 'alguien');
  const args = (ctx.args || []).map(String);
  const target = String(args[0] || '').replace(/^@+/, '').replace(/[^\p{L}\p{N}_.-]/gu, '').slice(0, 25) || user;
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  return String(response || '')
    .replace(/\{random:(-?\d+)-(-?\d+)\}/g, (_, a, b) => { const x = Number(a), y = Number(b); return String(rnd(Math.min(x, y), Math.max(x, y))); })
    .replace(/\{random\}/g, () => String(rnd(1, 100)))
    .replace(/\{pick:([^}]*)\}/g, (_, list) => { const o = list.split('|').map(t => t.trim()).filter(Boolean); return o.length ? o[rnd(0, o.length - 1)] : ''; })
    .replace(/\{user\}/g, user)
    .replace(/\{target\}/g, target)
    .replace(/\{args\}/g, args.join(' ').slice(0, 200))
    .replace(/\{count\}/g, String(ctx.count ?? 0))
    .slice(0, 480);
}
// «!Mascota» -> «!mascota» (una palabra, empieza por !)
export function cleanCommand(v, def) {
  const s = String(v ?? '').trim().toLowerCase().split(/\s+/)[0].replace(/^!*/, '!').slice(0, 30);
  return s.length > 1 ? s : def;
}
export const CHATBOX_STYLES = ['glass', 'bubbles', 'neon', 'minimal', 'retro', 'sticker'];
export function normalizeChatBox(b = {}) {
  const o = isObj(b) ? b : {};
  return {
    style: CHATBOX_STYLES.includes(o.style) ? o.style : 'glass',
    position: STREAK_POSITIONS.includes(o.position) ? o.position : 'bl',
    offsetX: Math.round(num(o.offsetX, 0, -900, 900)),   // ajuste fino desde la esquina elegida (px en 1920×1080)
    offsetY: Math.round(num(o.offsetY, 0, -500, 500)),
    margin: Math.round(num(o.margin, 40, 0, 200)),       // separación de los bordes de la pantalla
    height: Math.round(num(o.height, 0, 0, 1000)),       // 0 = automático
    align: CHAT_ALIGNS.includes(o.align) ? o.align : (String(o.position || 'bl').endsWith('r') ? 'right' : String(o.position || '').endsWith('c') ? 'center' : 'left'),
    newestTop: !!o.newestTop,                             // el mensaje nuevo arriba (en vez de abajo)
    width: Math.round(num(o.width, 520, 240, 1400)),
    fontSize: Math.round(num(o.fontSize, 24, 12, 64)),
    maxMessages: Math.round(num(o.maxMessages, 7, 1, 30)),
    hideAfterSec: Math.round(num(o.hideAfterSec, 40, 0, 3600)), // 0 = no se van
    showPlatform: o.showPlatform !== false,
    showBadges: o.showBadges !== false,
    hideCommands: o.hideCommands !== false,
    ignore: String(o.ignore ?? 'nightbot, streamelements, streamlabs, moobot, fossabot, wizebot, botrix, kickbot').slice(0, 500)
  };
}
// auto = sale hacia el centro de la pantalla (mascota a la derecha -> globo a la izquierda)
export const STREAK_POSITIONS = ['tl', 'tc', 'tr', 'ml', 'mr', 'bl', 'bc', 'br'];
export const BUBBLE_POSITIONS = ['auto', 'top', 'left', 'right'];
// classic = blanco de cómic · el resto son puntos de partida que rellenan colores (luego se pueden cambiar)
export const BUBBLE_STYLES = ['classic', 'soft', 'dark', 'glass', 'neon', 'comic'];
export const BUBBLE_PRESETS = {
  classic: { bg: '#ffffff', fg: '#1b1530', border: '#1b1530', opacity: 1, borderWidth: 1, radius: 1, shadow: true, font: 'Poppins' },
  soft: { bg: '#ffffff', fg: '#3a3357', border: '#e3ddff', opacity: 0.92, borderWidth: 0.5, radius: 1.6, shadow: true, font: 'Poppins' },
  dark: { bg: '#16122b', fg: '#ffffff', border: '#7c6cff', opacity: 0.88, borderWidth: 0.75, radius: 1, shadow: true, font: 'Poppins' },
  glass: { bg: '#ffffff', fg: '#ffffff', border: '#ffffff', opacity: 0.2, borderWidth: 0.5, radius: 1.2, shadow: true, font: 'Poppins' },
  neon: { bg: '#0b0618', fg: '#ffffff', border: '#ff4fd8', opacity: 0.85, borderWidth: 0.8, radius: 0.6, shadow: true, font: 'Montserrat' },
  comic: { bg: '#ffe14d', fg: '#1b1530', border: '#1b1530', opacity: 1, borderWidth: 1.4, radius: 0.4, shadow: true, font: 'Comic Neue' }
};
export const FONTS = ['Poppins', 'Baloo 2', 'Bebas Neue', 'Montserrat', 'Playfair Display', 'Comic Neue', 'Press Start 2P'];
export const CHAT_ALIGNS = ['left', 'center', 'right'];

const cleanStickers = list => (Array.isArray(list) ? list : []).slice(0, 200)
  .map(x => ({ name: String(x?.name || '').trim().toLowerCase().replace(/\s+/g, '').slice(0, 30), url: String(x?.url || '').slice(0, 500) }))
  .filter(x => x.name && x.url);

export function normalizeChat(c = {}) {
  const o = fillDefaults(structuredClone(isObj(c) ? c : {}), structuredClone(DEFAULT_CHAT));
  // Versión 2.3: los stickers propios estaban en chat.stickers.custom
  const old = isObj(c?.stickers) ? c.stickers.custom : null;
  return {
    enabled: o.enabled !== false,
    twitchChannel: String(o.twitchChannel || '').trim().toLowerCase().replace(/^#/, '').replace(/[^a-z0-9_]/g, '').slice(0, 25),
    board: {
      stickers: cleanStickers(o.board.stickers.length ? o.board.stickers : old),
      duration: num(o.board.duration, 15, 0, 3600), // 0 = hasta que se borre
      maxItems: num(o.board.maxItems, 20, 1, 60)
    },
    mods: {
      room: /^[a-f0-9]{32}$/.test(o.mods.room) ? o.mods.room : '',
      users: (Array.isArray(o.mods.users) ? o.mods.users : []).slice(0, 50)
        .map(u => ({ id: String(u?.id || '').slice(0, 20), name: String(u?.name || '').trim().slice(0, 40), token: String(u?.token || '') }))
        .filter(u => u.id && u.name && /^[a-f0-9]{32}$/.test(u.token)),
      wheels: o.mods.wheels !== false,
      music: o.mods.music !== false
    },
    streak: {
      enabled: o.streak.enabled !== false,
      min: num(o.streak.min, 3, 2, 50),
      gapSec: num(o.streak.gapSec, 25, 5, 300),
      strict: !!o.streak.strict,
      perMessage: Math.round(num(o.streak.perMessage, 5, 1, 20)), // cuántas veces cuenta el mismo emote en un mensaje
      emojis: o.streak.emojis !== false,                           // los emojis (😂🔥) también hacen racha
      position: STREAK_POSITIONS.includes(o.streak.position) ? o.streak.position : 'mr', // dónde sale en la pantalla
      scale: num(o.streak.scale, 1, 0.4, 2)
    },
    tts: {
      enabled: !!o.tts.enabled,
      readNames: o.tts.readNames !== false,
      template: String(o.tts.template || '').slice(0, 80).includes('{message}') ? String(o.tts.template).slice(0, 80) : '{user} dice: {message}',
      skipCommands: o.tts.skipCommands !== false,
      skipLinks: o.tts.skipLinks !== false,
      readEmotes: !!o.tts.readEmotes,
      readEmojis: !!o.tts.readEmojis,
      who: WHO.includes(o.tts.who) ? o.tts.who : 'all',
      platforms: { twitch: o.tts.platforms.twitch !== false, kick: o.tts.platforms.kick !== false },
      ignore: String(o.tts.ignore ?? '').slice(0, 1000),
      voice: String(o.tts.voice || '').slice(0, 120),
      rate: Math.round(num(o.tts.rate, 0, -10, 10)),
      volume: num(o.tts.volume, 0.8, 0, 1),
      maxChars: Math.round(num(o.tts.maxChars, 200, 20, 500)),
      maxQueue: Math.round(num(o.tts.maxQueue, 6, 1, 30))
    },
    bubble: {
      position: BUBBLE_POSITIONS.includes(o.bubble.position) ? o.bubble.position : 'auto',
      scale: num(o.bubble.scale, 1, 0.5, 2.5),
      showUser: o.bubble.showUser !== false,
      style: BUBBLE_STYLES.includes(o.bubble.style) ? o.bubble.style : 'classic',
      bg: color(o.bubble.bg, '#ffffff'), fg: color(o.bubble.fg, '#1b1530'), border: color(o.bubble.border, '#1b1530'),
      opacity: num(o.bubble.opacity, 1, 0.1, 1),
      borderWidth: num(o.bubble.borderWidth, 1, 0, 3),
      radius: num(o.bubble.radius, 1, 0, 2),
      font: FONTS.includes(o.bubble.font) ? o.bubble.font : 'Poppins',
      maxWidth: Math.round(num(o.bubble.maxWidth, 92, 30, 100)),
      shadow: o.bubble.shadow !== false,
      tail: o.bubble.tail !== false
    },
    box: normalizeChatBox(c?.box),
    mascot: {
      enabled: o.mascot.enabled !== false,
      command: cleanCommand(o.mascot.command, '!mascota'),
      cooldownSec: Math.round(num(o.mascot.cooldownSec, 4, 0, 120))
    },
    help: {
      enabled: o.help.enabled !== false,
      command: cleanCommand(o.help.command, '!comandos'),
      cooldownSec: Math.round(num(o.help.cooldownSec, 30, 0, 600)),
      extra: String(o.help.extra ?? '').slice(0, 150) // texto al final («Más info en !discord»)
    },
    commands: normalizeCommands(c?.commands)
  };
}

const cmd = (v, def) => (/^![a-z0-9áéíóúñ_]{1,20}$/i.test(String(v || '').trim()) ? String(v).trim().toLowerCase() : def);

// ---------------- Bot de música (YouTube) ----------------
export const MUSIC_POSITIONS = ['tl', 'tc', 'tr', 'ml', 'mr', 'bl', 'bc', 'br'];
export const LYRICS_STYLES = ['karaoke', 'subtitle', 'glass', 'neon'];

export const DEFAULT_MUSIC = {
  enabled: true, who: 'all',
  request: '!sr', skip: '!skip', queue: '!cola', song: '!cancion', remove: '!quitar',
  pause: '!pausa', resume: '!seguir', pauseWho: 'mods', // pausar y reanudar desde el chat (por defecto tú y los mods)
  maxPerUser: 3, maxMinutes: 10, voteSkip: 3, volume: 0.4, replies: true,
  widget: { show: true, position: 'bl', scale: 1 }, // tarjeta «sonando ahora» en el lienzo de 1920x1080
  // Letra de la canción (de LRCLIB) sincronizada línea a línea en la fuente de música.
  lyrics: { show: false, position: 'bc', scale: 1, style: 'karaoke', offsetMs: 0, color: '#ffffff', highlight: '#ffd34d', plain: false }
};

export function normalizeMusic(m = {}) {
  const o = fillDefaults(structuredClone(isObj(m) ? m : {}), structuredClone(DEFAULT_MUSIC));
  const d = DEFAULT_MUSIC;
  return {
    enabled: o.enabled !== false,
    who: WHO.includes(o.who) ? o.who : 'all',
    request: cmd(o.request, d.request), skip: cmd(o.skip, d.skip), queue: cmd(o.queue, d.queue),
    song: cmd(o.song, d.song), remove: cmd(o.remove, d.remove),
    pause: cmd(o.pause, d.pause), resume: cmd(o.resume, d.resume),
    pauseWho: WHO.includes(o.pauseWho) ? o.pauseWho : 'mods',
    maxPerUser: num(o.maxPerUser, 3, 1, 50),
    maxMinutes: num(o.maxMinutes, 10, 1, 180),
    voteSkip: num(o.voteSkip, 3, 1, 100),
    volume: num(o.volume, 0.4, 0, 1),
    replies: o.replies !== false,
    lyrics: {
      show: !!o.lyrics.show,
      position: MUSIC_POSITIONS.includes(o.lyrics.position) ? o.lyrics.position : 'bc',
      scale: num(o.lyrics.scale, 1, 0.4, 2.5),
      style: LYRICS_STYLES.includes(o.lyrics.style) ? o.lyrics.style : 'karaoke',
      offsetMs: Math.round(num(o.lyrics.offsetMs, 0, -10000, 10000)), // adelantar o retrasar la letra
      color: color(o.lyrics.color, '#ffffff'),
      highlight: color(o.lyrics.highlight, '#ffd34d'),
      plain: !!o.lyrics.plain // si no hay letra con tiempos, mostrar la letra sin tiempos pasando sola
    },
    widget: {
      show: o.widget.show !== false,
      position: MUSIC_POSITIONS.includes(o.widget.position) ? o.widget.position : 'bl',
      scale: num(o.widget.scale, 1, 0.5, 2)
    }
  };
}

// ---------------- Lanzamientos al avatar ----------------
// Los espectadores canjean puntos de canal (Twitch o Kick) y le lanzan cosas al avatar.
export const THROW_IMAGES = ['pastel', 'tomate', 'huevo', 'corazon', 'estrella', 'pelota', 'zapato', 'flor', 'chancla', 'pescado', 'almohada', 'globo', 'moneda', 'bola-nieve', 'pizza', 'pollo', 'rosa', 'slime'];
export const THROW_SPLATS = ['crema', 'tomate', 'huevo', 'estrellas', 'corazones', 'mano', 'agua', 'nieve', 'slime'];
export const THROW_IMPACTS = ['splat', 'stick', 'bounce'];      // se aplasta (mancha) | se queda pegado | rebota y cae
export const THROW_REACTIONS = ['knock', 'shake', 'squash', 'spin', 'pet', 'none'];
// Además de lanzar cosas, una mano puede aparecer y acariciar, golpear o dar una cachetada al avatar.
export const THROW_KINDS = ['throw', 'hand'];
export const HAND_ACTIONS = ['pet', 'punch', 'slap'];
export const THROW_FROM = ['sides', 'left', 'right', 'bottom', 'top', 'any'];
export const THROW_SOUNDS = ['swish', 'whoosh', 'splat', 'squish', 'bonk', 'boing', 'thud', 'smack', 'punch', 'pat', 'crack', 'pop', 'sparkle', 'coin', 'none'];
export const MAX_THROWS = 30;

const THROW_BASE = {
  name: 'Lanzamiento', enabled: true, reward: '', platforms: { twitch: true, kick: true }, kind: 'throw', hand: 'pet',
  image: 'pastel', impact: 'splat', splat: 'crema', stickSec: 4,
  count: 1, gapMs: 180, from: 'sides', size: 30, spin: true,
  reaction: 'knock', strength: 1, expression: '', expressionMs: 1500,
  launchSound: 'swish', hitSound: 'splat', volume: 0.8, showName: true, cooldownSec: 0
};
export const DEFAULT_THROW_ITEMS = [
  { id: 'pastel', name: 'Pastelazo', reward: 'Lanzar un pastel', image: 'pastel', impact: 'splat', splat: 'crema', size: 34, hitSound: 'splat', strength: 1.2 },
  { id: 'tomates', name: 'Lluvia de tomates', reward: 'Lluvia de tomates', image: 'tomate', impact: 'splat', splat: 'tomate', count: 10, gapMs: 160, size: 18, hitSound: 'squish', reaction: 'shake', stickSec: 3 },
  { id: 'huevo', name: 'Huevazo', reward: 'Lanzar un huevo', image: 'huevo', impact: 'splat', splat: 'huevo', size: 18, hitSound: 'crack', reaction: 'knock', strength: 0.8 },
  { id: 'pelota', name: 'Pelotazo', reward: 'Pelotazo', image: 'pelota', impact: 'bounce', splat: '', size: 24, hitSound: 'bonk', reaction: 'knock', strength: 1.6 },
  { id: 'corazones', name: 'Lluvia de corazones', reward: 'Lluvia de corazones', image: 'corazon', impact: 'stick', splat: '', count: 15, gapMs: 120, size: 14, from: 'any', launchSound: 'none', hitSound: 'pop', reaction: 'squash', strength: 0.5, stickSec: 2 }
];
// Las acciones de mano tienen id fijo: se añaden una vez a quien ya tenía lanzamientos guardados.
export const DEFAULT_HAND_ITEMS = [
  { id: 'caricia', name: 'Caricia', reward: 'Acariciar al streamer', kind: 'hand', hand: 'pet', count: 3, gapMs: 420, size: 42, from: 'top', reaction: 'pet', strength: 1, launchSound: 'none', hitSound: 'pat', impact: 'stick', splat: '', stickSec: 2 },
  { id: 'golpe', name: 'Golpe', reward: 'Dar un golpe', kind: 'hand', hand: 'punch', count: 1, gapMs: 600, size: 40, from: 'sides', reaction: 'knock', strength: 1.4, launchSound: 'swish', hitSound: 'punch', impact: 'stick', splat: '', stickSec: 2 },
  { id: 'cachetada', name: 'Cachetada', reward: 'Dar una cachetada', kind: 'hand', hand: 'slap', count: 1, gapMs: 600, size: 48, from: 'sides', reaction: 'knock', strength: 1.8, launchSound: 'whoosh', hitSound: 'smack', impact: 'splat', splat: 'mano', stickSec: 4 }
];
// Versión 2.15: más variantes (se añaden una vez a quien ya tenía lanzamientos, si caben).
export const DEFAULT_MORE_ITEMS = [
  { id: 'chancla', name: 'Chanclazo', reward: 'Chanclazo', image: 'chancla', impact: 'bounce', splat: '', size: 28, launchSound: 'whoosh', hitSound: 'smack', reaction: 'knock', strength: 1.6 },
  { id: 'pescado', name: 'Pescadazo', reward: 'Pescadazo', image: 'pescado', impact: 'bounce', splat: '', size: 34, hitSound: 'squish', reaction: 'shake', strength: 1.2 },
  { id: 'almohada', name: 'Guerra de almohadas', reward: 'Guerra de almohadas', image: 'almohada', impact: 'bounce', splat: '', count: 4, gapMs: 350, size: 32, hitSound: 'thud', reaction: 'squash', strength: 0.8 },
  { id: 'globo', name: 'Globo de agua', reward: 'Globo de agua', image: 'globo', impact: 'splat', splat: 'agua', size: 26, hitSound: 'splat', reaction: 'shake', strength: 1, stickSec: 3 },
  { id: 'dinero', name: 'Lluvia de dinero', reward: 'Lluvia de dinero', image: 'moneda', impact: 'bounce', splat: '', count: 20, gapMs: 90, size: 12, from: 'top', launchSound: 'none', hitSound: 'coin', reaction: 'none', strength: 0.4 },
  { id: 'nieve', name: 'Bola de nieve', reward: 'Bola de nieve', image: 'bola-nieve', impact: 'splat', splat: 'nieve', size: 24, hitSound: 'thud', reaction: 'knock', strength: 1.1, stickSec: 4 },
  { id: 'pizza', name: 'Pizzazo', reward: 'Lanzar una pizza', image: 'pizza', impact: 'splat', splat: 'tomate', size: 30, hitSound: 'squish', reaction: 'knock', strength: 1 },
  { id: 'pollo', name: 'Pollo de goma', reward: 'Pollo de goma', image: 'pollo', impact: 'bounce', splat: '', size: 30, hitSound: 'boing', reaction: 'spin', strength: 1 },
  { id: 'rosas', name: 'Lluvia de rosas', reward: 'Lluvia de rosas', image: 'rosa', impact: 'stick', splat: '', count: 8, gapMs: 200, size: 16, from: 'any', launchSound: 'none', hitSound: 'sparkle', reaction: 'squash', strength: 0.4, stickSec: 3 },
  { id: 'slime', name: 'Slimazo', reward: 'Lanzar slime', image: 'slime', impact: 'splat', splat: 'slime', size: 28, hitSound: 'squish', reaction: 'squash', strength: 1.3, stickSec: 5 }
];
DEFAULT_THROW_ITEMS.push(...DEFAULT_HAND_ITEMS, ...DEFAULT_MORE_ITEMS);
// avatarId: 'auto' = el avatar que está en pantalla en OBS (el más grande de la escena al aire)
export const DEFAULT_THROWS = { enabled: true, avatarId: 'auto', hideAlert: true, volume: 0.8, items: null };

const okMedia = v => (/^\/uploads\/[\w.-]+$/.test(String(v || '')) ? String(v) : '');

export function normalizeThrowItem(it = {}) {
  const o = fillDefaults(structuredClone(isObj(it) ? it : {}), structuredClone(THROW_BASE));
  const sound = (v, def) => (THROW_SOUNDS.includes(v) ? v : okMedia(v) || def);
  return {
    id: /^[\w-]{1,20}$/.test(String(o.id || '')) ? String(o.id) : uid(),
    name: String(o.name || '').trim().slice(0, 40) || 'Lanzamiento',
    enabled: o.enabled !== false,
    reward: String(o.reward || '').trim().slice(0, 45),
    platforms: { twitch: o.platforms.twitch !== false, kick: o.platforms.kick !== false },
    kind: pick(o.kind, THROW_KINDS, 'throw'),
    hand: pick(o.hand, HAND_ACTIONS, 'pet'),
    image: THROW_IMAGES.includes(o.image) ? o.image : okMedia(o.image) || 'pastel',
    impact: pick(o.impact, THROW_IMPACTS, 'splat'),
    splat: THROW_SPLATS.includes(o.splat) ? o.splat : okMedia(o.splat),
    stickSec: num(o.stickSec, 4, 0.5, 30),
    count: Math.round(num(o.count, 1, 1, 50)),
    gapMs: Math.round(num(o.gapMs, 180, 40, 2000)),
    from: pick(o.from, THROW_FROM, 'sides'),
    size: num(o.size, 30, 5, 100),
    spin: o.spin !== false,
    reaction: pick(o.reaction, THROW_REACTIONS, 'knock'),
    strength: num(o.strength, 1, 0.1, 3),
    expression: String(o.expression || '').slice(0, 40),
    expressionMs: Math.round(num(o.expressionMs, 1500, 200, 10000)),
    launchSound: sound(o.launchSound, 'swish'),
    hitSound: sound(o.hitSound, 'splat'),
    volume: num(o.volume, 0.8, 0, 1),
    showName: o.showName !== false,
    cooldownSec: num(o.cooldownSec, 0, 0, 3600)
  };
}

export function normalizeThrows(t = {}) {
  const o = isObj(t) ? t : {};
  let items = Array.isArray(o.items) ? o.items : DEFAULT_THROW_ITEMS;
  // Versión 2.9: se añaden una vez la caricia, el golpe y la cachetada (si caben y no existen ya).
  if (Array.isArray(o.items) && (o.v || 1) < 2) items = [...items, ...DEFAULT_HAND_ITEMS.filter(h => !items.some(i => i?.id === h.id))];
  if (Array.isArray(o.items) && (o.v || 1) < 4) items = [...items, ...DEFAULT_MORE_ITEMS.filter(h => !items.some(i => i?.id === h.id))].slice(0, MAX_THROWS);
  // Versión 2.14: los lanzamientos pasan a ir solos al avatar que está en pantalla.
  const avatarId = (o.v || 1) < 3 ? 'auto' : String(o.avatarId || 'auto');
  return {
    v: 4,
    enabled: o.enabled !== false,
    avatarId: /^[\w-]{1,40}$/.test(avatarId) ? avatarId : 'auto',
    hideAlert: o.hideAlert !== false,
    volume: num(o.volume, 0.8, 0, 1),
    items: items.slice(0, MAX_THROWS).map(normalizeThrowItem)
  };
}

// Busca el lanzamiento que corresponde a un canje de puntos (por el nombre de la recompensa).
const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
export function throwForReward(throws, reward, platform) {
  const r = fold(reward);
  if (!r) return null;
  return throws.items.find(i => i.enabled && i.reward && fold(i.reward) === r && i.platforms[platform] !== false) || null;
}

// ---------------- Ruleta ----------------
// Ruletas guardadas que se muestran en el lienzo de 1920x1080 (cae desde arriba, gira y muestra el resultado).
export const WHEEL_POSITIONS = ['tl', 'tc', 'tr', 'ml', 'cc', 'mr', 'bl', 'bc', 'br'];
export const WHEEL_COLORS = ['#ff5f7e', '#ffb020', '#ffe14d', '#4fd67a', '#2ec5d3', '#4b8bff', '#8f6bff', '#e86bff', '#ff8a4c', '#2fbf9b', '#6d7bff', '#ff6bb0'];
export const MAX_WHEELS = 20, MAX_WHEEL_OPTIONS = 24;
export const DEFAULT_WHEELS = {
  position: 'cc', scale: 1,
  items: [
    { id: 'juegos', name: '¿Qué jugamos?', options: ['Minecraft', 'Fortnite', 'Valorant', 'Among Us', 'Fall Guys', 'Elige el chat'] },
    { id: 'retos', name: 'Reto del stream', options: ['Hablar con acento', 'Sin usar las manos 1 min', 'Canta una canción', 'Imitar al chat', 'Pase libre', '10 sentadillas'] },
    { id: 'tiempo', name: '¿Cuánto tiempo?', kind: 'time', options: ['1 min', '3 min', '5 min', '10 min', '15 min', '30 min'] }
  ]
};

// Ruleta de tiempo: cada opción es una duración que pone en marcha un contador HH:MM:SS.
// Entiende «1:30:00», «5:00», «90s», «10 min», «1h 30m», «2 horas»… y un número solo son minutos.
// Con «+» o «-» delante suma o resta (útil en el modo «Sumar al contador»).
export const WHEEL_KINDS = ['normal', 'time'];
export const MAX_TIMER_SEC = 99 * 3600 + 59 * 60 + 59;
export function parseDuration(text) {
  let s = String(text ?? '').trim().toLowerCase().replace(',', '.');
  let sign = 1;
  if (/^[+-]/.test(s)) { sign = s[0] === '-' ? -1 : 1; s = s.slice(1).trim(); }
  if (!s) return null;
  let sec = null;
  const clock = /^(\d{1,3}):(\d{1,2})(?::(\d{1,2}))?$/.exec(s);
  if (clock) sec = clock[3] != null ? +clock[1] * 3600 + +clock[2] * 60 + +clock[3] : +clock[1] * 60 + +clock[2];
  else if (/^\d+(\.\d+)?$/.test(s)) sec = Number(s) * 60;
  else {
    // «1h 30m», «10 min», «2 horas y 15 minutos»: todo el texto tiene que ser cantidades con unidad.
    const re = /(\d+(?:\.\d+)?)\s*(horas?|hrs?|h|minutos?|mins?|m|segundos?|segs?|s)(?![a-z])/g;
    const rest = s.replace(re, '').replace(/\s+|\by\b|\band\b/g, '');
    let m, total = 0, any = false;
    while ((m = re.exec(s))) { any = true; total += Number(m[1]) * (m[2].startsWith('h') ? 3600 : m[2].startsWith('m') ? 60 : 1); }
    if (any && !rest) sec = total;
  }
  if (sec == null || !Number.isFinite(sec)) return null;
  return sign * Math.min(MAX_TIMER_SEC, Math.round(sec));
}
// 3725 -> «01:02:05»
export function formatHMS(sec) {
  const t = Math.max(0, Math.round(sec));
  return [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60].map(n => String(n).padStart(2, '0')).join(':');
}
export const TIMER_POSITIONS = WHEEL_POSITIONS;
export const DEFAULT_TIMER = { position: 'tc', scale: 1, endText: '¡Se acabó el tiempo!', hideAfterSec: 8, sound: true, autoStart: true };

export function normalizeWheel(w = {}) {
  const o = isObj(w) ? w : {};
  const kind = WHEEL_KINDS.includes(o.kind) ? o.kind : 'normal';
  const opts = (Array.isArray(o.options) ? o.options : []).slice(0, MAX_WHEEL_OPTIONS)
    .map((x, i) => (isObj(x) ? x : { label: x }))
    .map((x, i) => ({
      label: String(x.label ?? '').trim().slice(0, 40),
      color: color(x.color, WHEEL_COLORS[i % WHEEL_COLORS.length]),
      weight: Math.round(num(x.weight, 1, 1, 10)),
      // imagen opcional (p. ej. el retrato de un héroe de Dota 2)
      ...(/^(https:\/\/[\w.-]+\/[\w./%-]+|\/(uploads|games)\/[\w./-]+)$/.test(String(x.image || '')) ? { image: String(x.image).slice(0, 300) } : {})
    }))
    .filter(x => x.label);
  if (kind === 'time') for (const x of opts) x.seconds = parseDuration(x.label) ?? 0;
  while (opts.length < 2) opts.push({ label: `Opción ${opts.length + 1}`, color: WHEEL_COLORS[opts.length], weight: 1 });
  return {
    id: /^[\w-]{1,20}$/.test(String(o.id || '')) ? String(o.id) : uid(),
    name: String(o.name || '').trim().slice(0, 40) || 'Ruleta',
    options: opts,
    spinSec: num(o.spinSec, 7, 2, 20),
    autoHideSec: num(o.autoHideSec, 0, 0, 300), // 0 = se queda hasta que la ocultes
    kind, // las ruletas de tiempo siempre suman al contador (el tiempo se acumula)
    by: String(o.by || '').trim().slice(0, 40) // moderador que la creó (vacío = el streamer)
  };
}

function normalizeTimer(t = {}) {
  const o = isObj(t) ? t : {};
  return {
    position: TIMER_POSITIONS.includes(o.position) ? o.position : DEFAULT_TIMER.position,
    scale: num(o.scale, 1, 0.4, 2.5),
    endText: String(o.endText ?? DEFAULT_TIMER.endText).trim().slice(0, 40),
    hideAfterSec: num(o.hideAfterSec, 8, 0, 300), // 0 = el contador en cero se queda en pantalla
    sound: o.sound !== false,
    autoStart: o.autoStart !== false // el contador corre en cuanto recibe su primer tiempo (si no, espera a «Empezar»)
  };
}

export function normalizeWheels(t = {}) {
  const o = isObj(t) ? t : {};
  return {
    position: WHEEL_POSITIONS.includes(o.position) ? o.position : 'cc',
    scale: num(o.scale, 1, 0.4, 2),
    timer: normalizeTimer(o.timer),
    items: (Array.isArray(o.items) ? o.items : DEFAULT_WHEELS.items).slice(0, MAX_WHEELS).map(normalizeWheel)
  };
}

export function uid() {
  return (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 8);
}

export function newAvatar(name = 'Nuevo avatar') {
  return {
    id: uid(),
    name,
    source: { type: 'mic', userId: '' },
    invisible: false, // no se ve en el stream (el globo y las reacciones siguen)
    mascot: structuredClone(DEFAULT_MASCOT), // solo para la mascota (fuente «Voz del chat»)
    images: { idle: '', talking: '', idleBlink: '', talkingBlink: '', shouting: '', muted: '', singing: '', singingTalking: '' },
    expressions: [],
    effects: structuredClone(DEFAULT_EFFECTS),
    layout: structuredClone(DEFAULT_LAYOUT)
  };
}

export function isObj(v) {
  return v && typeof v === 'object' && !Array.isArray(v);
}

// Rellena las claves que falten en `target` con las de `defaults` (no pisa valores existentes).
export function fillDefaults(target, defaults) {
  const out = isObj(target) ? target : {};
  for (const [k, v] of Object.entries(defaults)) {
    if (isObj(v)) out[k] = fillDefaults(out[k], v);
    else if (out[k] === undefined) out[k] = Array.isArray(v) ? [...v] : v;
  }
  return out;
}

export function normalizeAvatar(a) {
  const base = newAvatar(a?.name || 'Avatar');
  const out = fillDefaults(structuredClone(a || {}), base);
  if (!out.id) out.id = uid();
  if (!Array.isArray(out.expressions)) out.expressions = [];
  out.expressions = out.expressions.map(e => ({ id: e.id || uid(), name: e.name || 'Expresión', key: e.key || '', idle: e.idle || '', talking: e.talking || '' }));
  return out;
}

// ---------------- Escenas ----------------
// Una escena junta varios avatares (el tuyo y los de Discord) en un mismo lienzo para OBS.
export const SCENE_SIZES = [[1920, 1080], [1280, 720], [1080, 1920], [1080, 1080]];

export const num = (v, def, min, max) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

export function normalizeItem(it = {}) {
  return {
    id: it.id || uid(),
    avatarId: String(it.avatarId || ''),
    x: num(it.x, 0, -5000, 10000),
    y: num(it.y, 0, -5000, 10000),
    w: num(it.w, 500, 20, 8000),
    h: num(it.h, 500, 20, 8000),
    rotation: num(it.rotation, 0, -180, 180),
    opacity: num(it.opacity, 1, 0.05, 1),
    flip: !!it.flip,
    visible: it.visible !== false,
    hideWhenAbsent: !!it.hideWhenAbsent
  };
}

export function normalizeScene(s = {}) {
  return {
    id: s.id || uid(),
    name: String(s.name || 'Escena').slice(0, 60),
    width: num(s.width, 1920, 100, 7680),
    height: num(s.height, 1080, 100, 7680),
    items: (Array.isArray(s.items) ? s.items : []).slice(0, 40).map(normalizeItem)
  };
}

// Crea una escena con los avatares colocados abajo: los de micrófono más grandes a la izquierda
// y los de Discord más pequeños a la derecha.
export function newScene(name = 'Escena', avatars = [], width = 1920, height = 1080) {
  const mine = avatars.filter(a => a.source?.type !== 'discord');
  const others = avatars.filter(a => a.source?.type === 'discord');
  const items = [];
  const big = Math.round(height * 0.55), small = Math.round(height * 0.36);
  let x = Math.round(width * 0.04);
  for (const a of mine) {
    items.push(normalizeItem({ avatarId: a.id, x, y: height - big, w: big, h: big }));
    x += big;
  }
  for (const a of others) {
    if (x + small > width) break;
    items.push(normalizeItem({ avatarId: a.id, x, y: height - small, w: small, h: small }));
    x += small + Math.round(width * 0.01);
  }
  return normalizeScene({ name, width, height, items });
}

export function sourceKey(avatar) {
  // 'tts' = la mascota: se mueve con la voz del chat.
  return avatar?.source?.type === 'discord' ? `discord:${avatar.source.userId}` : avatar?.source?.type === 'tts' ? 'tts' : 'mic';
}

// ---------------- Alertas (Twitch / Kick) ----------------
// Lienzo fijo de 1920x1080. Cada tipo de alerta tiene una o varias «variantes» según la cantidad
// (p. ej. 1 KICK → aviso pequeño a la derecha; 1000 KICKs → explosión en el centro). Cada variante
// tiene su propia caja (x, y, w, h), diseño, animación, efecto, imagen/GIF y sonido.
export const ALERT_CANVAS = { width: 1920, height: 1080 };

// [tipo, nombre, plataformas, variable de cantidad]
export const ALERT_TYPES = [
  { key: 'follow', label: 'Seguidor', platforms: ['twitch', 'kick'], amount: '' },
  { key: 'sub', label: 'Suscripción', platforms: ['twitch', 'kick'], amount: 'meses' },
  { key: 'gift', label: 'Subs regaladas', platforms: ['twitch', 'kick'], amount: 'subs' },
  { key: 'cheer', label: 'Bits / KICKs', platforms: ['twitch', 'kick'], amount: 'bits o KICKs' },
  { key: 'raid', label: 'Raid / Host', platforms: ['twitch', 'kick'], amount: 'espectadores' },
  { key: 'redeem', label: 'Puntos de canal', platforms: ['twitch', 'kick'], amount: 'puntos' },
  // Dota 2 (Juegos → Dota 2). {user} = tu héroe.
  { key: 'dota_kill', label: 'Dota 2 · Multi-kill', platforms: ['dota2'], amount: 'asesinatos seguidos', game: true },
  { key: 'dota_firstblood', label: 'Dota 2 · First Blood', platforms: ['dota2'], amount: '', game: true },
  { key: 'dota_roshan', label: 'Dota 2 · Roshan', platforms: ['dota2'], amount: '', game: true },
  { key: 'dota_match', label: 'Dota 2 · Fin de partida', platforms: ['dota2'], amount: '1 = victoria', game: true }
];

export const ALERT_ANIMS = ['from-right', 'from-left', 'rise', 'drop', 'soft', 'blur', 'pop', 'zoom', 'slam', 'flip', 'bounce', 'none'];
// Nombres antiguos (v2.1) → nuevos
const OLD_ANIMS = { fade: 'soft', 'slide-up': 'rise', 'slide-down': 'drop', 'slide-left': 'from-left', 'slide-right': 'from-right' };
export const ALERT_SOUNDS = ['legendary', 'supernova', 'epic', 'tada', 'cash', 'coins', 'levelup', 'magic', 'bell', 'airhorn', 'boom', 'rocket', 'chime', 'pop', 'coin', 'fanfare', 'whoosh', 'sparkle', 'none'];
export const ALERT_THEMES = ['glass', 'banner', 'neon', 'minimal', 'classic'];
export const ALERT_EFFECTS = ['none', 'sparkles', 'confetti', 'coins', 'hearts', 'fireworks', 'explosion', 'mega', 'supernova', 'legendary'];
export const ALERT_TEXT_ANIMS = ['rise', 'letters', 'wave', 'none'];
export const ALERT_ICONS = ['auto', 'heart', 'star', 'gift', 'coin', 'gem', 'rocket', 'crown', 'sparkle', 'trophy', 'sword', 'skull'];
// Fuentes de Google Fonts (se cargan por internet; si no hay, se usa una del sistema) y del sistema.
export const ALERT_FONTS = ['Poppins', 'Montserrat', 'Outfit', 'Bebas Neue', 'Playfair Display', 'Baloo 2', 'Segoe UI', 'Arial Black', 'Impact', 'Trebuchet MS', 'Georgia', 'Courier New'];
export const MAX_VARIANTS = 6;

// Variante: [x, y, w, h], diseño, tema, animación entrada/salida, icono, efecto, sonido, color, duración, textos
const V = (box, o) => ({
  name: '', from: 0,
  x: box[0], y: box[1], w: box[2], h: box[3],
  duration: 6000, animIn: 'soft', animOut: 'soft',
  layout: 'left', image: '', icon: 'auto',
  title: '', message: '',
  effect: 'none', intensity: 1, textAnim: 'rise',
  sound: 'chime', volume: 0.7,
  music: '', musicVolume: 0.5,
  tts: false, emoteRain: false,
  ...o,
  style: {
    theme: 'glass', font: 'Poppins', titleSize: 40, messageSize: 24,
    color: '#ffffff', accent: '#7cf7ff', accent2: '#b98bff',
    bg: '#10121a', bgOpacity: 0.78, radius: 22, shadow: true, align: 'left', progress: true, halo: false,
    ...o.style
  }
});

const ALERT_PRESETS = {
  follow: [
    V([40, 40, 560, 130], { animIn: 'from-left', animOut: 'from-left', duration: 5000, title: '{user}', message: 'te acaba de seguir', icon: 'heart', effect: 'sparkles', intensity: 0.6, sound: 'magic',
      style: { theme: 'banner', titleSize: 38, messageSize: 22, accent: '#ff7aa8', accent2: '#ffb36b' } })
  ],
  sub: [
    V([610, 40, 700, 300], { tts: true, layout: 'top', animIn: 'drop', animOut: 'soft', duration: 7000, title: '¡{user} se suscribió!', message: 'Mes {amount} · {message}', icon: 'star', effect: 'sparkles', sound: 'tada',
      style: { theme: 'minimal', titleSize: 44, messageSize: 26, accent: '#ffd27a', accent2: '#ff9f5a', align: 'center' } }),
    V([460, 220, 1000, 480], { tts: true, emoteRain: true, name: 'Aniversario', from: 12, layout: 'top', animIn: 'pop', animOut: 'blur', duration: 9000, title: '¡{user} cumple {amount} meses!', message: '{message}', icon: 'crown', effect: 'confetti', intensity: 1.2, sound: 'epic', textAnim: 'letters',
      style: { theme: 'minimal', titleSize: 60, messageSize: 30, accent: '#ffd27a', accent2: '#ff7ab6', align: 'center', font: 'Montserrat' } })
  ],
  gift: [
    V([1340, 220, 540, 140], { animIn: 'from-right', animOut: 'from-right', duration: 6000, title: '{user}', message: 'regaló {amount} subs', icon: 'gift', effect: 'sparkles', intensity: 0.7, sound: 'levelup',
      style: { theme: 'banner', titleSize: 36, messageSize: 22, accent: '#ff9fdc', accent2: '#b98bff' } }),
    V([560, 60, 800, 330], { emoteRain: true, name: 'Lluvia de subs', from: 5, layout: 'top', animIn: 'pop', animOut: 'soft', duration: 8000, title: '¡{user} regaló {amount} subs!', message: '¡Gracias por tanto cariño!', icon: 'gift', effect: 'confetti', sound: 'tada',
      style: { titleSize: 46, messageSize: 26, accent: '#ff9fdc', accent2: '#ffd27a', align: 'center' } }),
    V([410, 240, 1100, 520], { emoteRain: true, name: 'Mega regalo', from: 20, layout: 'top', animIn: 'zoom', animOut: 'blur', duration: 10000, title: '¡{user} regaló {amount} subs!', message: '¡Esto es una locura!', icon: 'gift', effect: 'explosion', intensity: 1.3, sound: 'epic', textAnim: 'letters',
      style: { titleSize: 66, messageSize: 32, accent: '#ff9fdc', accent2: '#ffd27a', align: 'center', font: 'Montserrat' } })
  ],
  cheer: [
    V([1400, 300, 480, 124], { tts: true, animIn: 'from-right', animOut: 'from-right', duration: 5000, title: '{user}', message: 'envió {amount} {currency}', icon: 'auto', effect: 'sparkles', intensity: 0.5, sound: 'cash',
      style: { theme: 'banner', titleSize: 34, messageSize: 22, accent: '#ffd23f', accent2: '#53fc18' } }),
    V([1240, 260, 640, 210], { tts: true, emoteRain: true, name: 'Buen apoyo', from: 100, animIn: 'from-right', animOut: 'from-right', duration: 7000, title: '¡{user} envió {amount} {currency}!', message: '{message}', icon: 'auto', effect: 'coins', intensity: 0.7, sound: 'coins',
      style: { titleSize: 38, messageSize: 24, accent: '#ffd23f', accent2: '#53fc18' } }),
    V([410, 250, 1100, 500], { tts: true, emoteRain: true, name: 'Lluvia de oro', from: 1000, layout: 'top', animIn: 'zoom', animOut: 'blur', duration: 11000, title: '¡{user} envió {amount} {currency}!', message: '{message}', icon: 'auto', effect: 'explosion', intensity: 1.5, sound: 'epic', textAnim: 'letters',
      style: { theme: 'minimal', titleSize: 72, messageSize: 30, accent: '#ffd23f', accent2: '#ff7ab6', align: 'center', font: 'Montserrat' } }),
    V([360, 200, 1200, 600], { tts: true, emoteRain: true, name: 'Tormenta dorada', from: 2000, layout: 'top', animIn: 'zoom', animOut: 'blur', duration: 12000, title: '¡{user} envió {amount} {currency}!', message: '{message}', icon: 'auto', effect: 'mega', intensity: 1.5, sound: 'epic', textAnim: 'wave',
      style: { theme: 'minimal', titleSize: 80, messageSize: 32, accent: '#ffd23f', accent2: '#ff9f1c', align: 'center', font: 'Montserrat' } }),
    V([310, 170, 1300, 660], { tts: true, emoteRain: true, name: 'Supernova', from: 5000, layout: 'top', animIn: 'slam', animOut: 'blur', duration: 14000, title: '¡{user} envió {amount} {currency}!', message: '{message}', icon: 'auto', effect: 'supernova', intensity: 1.5, sound: 'supernova', textAnim: 'wave',
      style: { theme: 'minimal', titleSize: 88, messageSize: 34, accent: '#ffd23f', accent2: '#ff4fd8', align: 'center', font: 'Montserrat' } }),
    V([260, 140, 1400, 720], { tts: true, emoteRain: true, name: 'Legendario', from: 10000, layout: 'top', animIn: 'slam', animOut: 'blur', duration: 16000, title: '¡{user} envió {amount} {currency}!', message: '¡LEGENDARIO! {message}', icon: 'auto', effect: 'legendary', intensity: 1.6, sound: 'legendary', textAnim: 'wave',
      style: { theme: 'minimal', titleSize: 96, messageSize: 36, accent: '#ffe066', accent2: '#7cf7ff', align: 'center', font: 'Montserrat' } })
  ],
  raid: [
    V([510, 300, 900, 380], { emoteRain: true, layout: 'top', animIn: 'rise', animOut: 'blur', duration: 8000, title: '¡Raid de {user}!', message: 'Llegan {amount} espectadores', icon: 'rocket', effect: 'fireworks', intensity: 0.8, sound: 'airhorn',
      style: { titleSize: 54, messageSize: 28, accent: '#ff7b6b', accent2: '#ffd27a', align: 'center', font: 'Montserrat' } }),
    V([410, 250, 1100, 500], { emoteRain: true, name: 'Gran raid', from: 50, layout: 'top', animIn: 'zoom', animOut: 'blur', duration: 10000, title: '¡Raid de {user}!', message: '¡Llegan {amount} espectadores!', icon: 'rocket', effect: 'explosion', intensity: 1.2, sound: 'epic', textAnim: 'letters',
      style: { titleSize: 70, messageSize: 32, accent: '#ff7b6b', accent2: '#ffd27a', align: 'center', font: 'Montserrat' } })
  ],
  dota_kill: [
    V([610, 70, 700, 220], { layout: 'top', animIn: 'slam', animOut: 'blur', duration: 4500, title: '¡Double Kill!', message: '{user}', icon: 'sword', effect: 'sparkles', intensity: 0.8, sound: 'boom', textAnim: 'letters',
      style: { theme: 'minimal', titleSize: 64, messageSize: 26, accent: '#ff5a3c', accent2: '#ffd27a', align: 'center', font: 'Bebas Neue' } }),
    V([560, 60, 800, 250], { name: 'Triple Kill', from: 3, layout: 'top', animIn: 'slam', animOut: 'blur', duration: 5000, title: '¡Triple Kill!', message: '{user}', icon: 'sword', effect: 'fireworks', intensity: 1, sound: 'boom', textAnim: 'letters',
      style: { theme: 'minimal', titleSize: 76, messageSize: 28, accent: '#ff3c5a', accent2: '#ffb347', align: 'center', font: 'Bebas Neue' } }),
    V([510, 50, 900, 280], { name: 'Ultra Kill', from: 4, layout: 'top', animIn: 'slam', animOut: 'blur', duration: 6000, title: '¡ULTRA KILL!', message: '{user}', icon: 'sword', effect: 'explosion', intensity: 1.2, sound: 'epic', textAnim: 'wave',
      style: { theme: 'minimal', titleSize: 88, messageSize: 30, accent: '#d23cff', accent2: '#ff5a3c', align: 'center', font: 'Bebas Neue' } }),
    V([410, 40, 1100, 330], { name: 'Rampage', from: 5, layout: 'top', animIn: 'slam', animOut: 'blur', duration: 7500, title: '¡¡RAMPAGE!!', message: '{user} está imparable', icon: 'skull', effect: 'supernova', intensity: 1.5, sound: 'legendary', textAnim: 'wave',
      style: { theme: 'minimal', titleSize: 110, messageSize: 34, accent: '#ff2a2a', accent2: '#ffd23f', align: 'center', font: 'Bebas Neue' } })
  ],
  dota_firstblood: [
    V([1340, 420, 540, 140], { animIn: 'from-right', animOut: 'from-right', duration: 5000, title: '¡First Blood!', message: '{user} se estrena', icon: 'sword', effect: 'sparkles', intensity: 0.6, sound: 'boom',
      style: { theme: 'banner', titleSize: 40, messageSize: 22, accent: '#ff3c3c', accent2: '#ff9f5a', font: 'Bebas Neue' } })
  ],
  dota_roshan: [
    V([40, 420, 560, 140], { animIn: 'from-left', animOut: 'from-left', duration: 5500, title: '¡Roshan cae!', message: '{message}', icon: 'skull', effect: 'coins', intensity: 0.6, sound: 'levelup',
      style: { theme: 'banner', titleSize: 38, messageSize: 22, accent: '#ffb347', accent2: '#ffe066', font: 'Bebas Neue' } })
  ],
  dota_match: [
    V([510, 300, 900, 360], { layout: 'top', animIn: 'drop', animOut: 'blur', duration: 7000, title: 'Derrota', message: '{user} · {message}', icon: 'skull', effect: 'none', sound: 'whoosh',
      style: { theme: 'minimal', titleSize: 90, messageSize: 30, accent: '#8a93a8', accent2: '#5a6378', align: 'center', font: 'Bebas Neue' } }),
    V([410, 250, 1100, 460], { name: 'Victoria', from: 1, layout: 'top', animIn: 'zoom', animOut: 'blur', duration: 9000, title: '¡VICTORIA!', message: '{user} · {message}', icon: 'trophy', effect: 'confetti', intensity: 1.3, sound: 'fanfare', textAnim: 'letters',
      style: { theme: 'minimal', titleSize: 110, messageSize: 32, accent: '#ffd23f', accent2: '#5ee08f', align: 'center', font: 'Bebas Neue' } })
  ],
  redeem: [
    V([40, 900, 600, 130], { tts: true, animIn: 'from-left', animOut: 'from-left', duration: 5000, title: '{user} canjeó {reward}', message: '{message}', icon: 'sparkle', effect: 'none', sound: 'bell',
      style: { theme: 'banner', titleSize: 32, messageSize: 22, accent: '#7dffa8', accent2: '#7cf7ff' } })
  ]
};

export function defaultAlertVariants(key) {
  return structuredClone(ALERT_PRESETS[key] || ALERT_PRESETS.follow);
}

export function defaultAlertType(key) {
  const def = ALERT_TYPES.find(t => t.key === key) || ALERT_TYPES[0];
  return {
    enabled: true,
    platforms: Object.fromEntries(def.platforms.map(pl => [pl, true])),
    minAmount: 0,
    variants: defaultAlertVariants(def.key)
  };
}

export const DEFAULT_ALERTS = {
  enabled: true,
  volume: 0.8,
  gapMs: 700,
  types: Object.fromEntries(ALERT_TYPES.map(t => [t.key, defaultAlertType(t.key)]))
};

const pick = (v, list, def) => (list.includes(v) ? v : def);
export const color = (v, def) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : def);

export function normalizeAlertVariant(v, d, isBase) {
  const o = fillDefaults(structuredClone(isObj(v) ? v : {}), d);
  const W = ALERT_CANVAS.width, H = ALERT_CANVAS.height;
  const w = num(o.w, d.w, 80, W), h = num(o.h, d.h, 60, H);
  const anim = a => OLD_ANIMS[a] || a;
  return {
    name: String(o.name || '').slice(0, 40),
    from: isBase ? 0 : num(o.from, 1, 1, 1e7),
    x: num(o.x, d.x, -w + 40, W - 40), y: num(o.y, d.y, -h + 40, H - 40), w, h,
    duration: num(o.duration, d.duration, 1500, 60000),
    animIn: pick(anim(o.animIn), ALERT_ANIMS, d.animIn), animOut: pick(anim(o.animOut), ALERT_ANIMS, d.animOut),
    layout: pick(o.layout, ['top', 'left', 'image', 'text'], d.layout),
    image: String(o.image || '').slice(0, 500),
    icon: pick(o.icon, ALERT_ICONS, 'auto'),
    title: String(o.title ?? '').slice(0, 200),
    message: String(o.message ?? '').slice(0, 300),
    effect: pick(o.effect, ALERT_EFFECTS, 'none'),
    intensity: num(o.intensity, 1, 0.2, 2),
    textAnim: pick(o.textAnim, ALERT_TEXT_ANIMS, 'rise'),
    sound: String(o.sound || 'none').slice(0, 500),
    volume: num(o.volume, 0.7, 0, 1),
    music: String(o.music || '').slice(0, 500),
    musicVolume: num(o.musicVolume, 0.5, 0, 1),
    tts: !!o.tts,
    emoteRain: !!o.emoteRain,
    style: {
      theme: pick(o.style.theme, ALERT_THEMES, d.style.theme),
      font: pick(o.style.font, ALERT_FONTS, d.style.font),
      titleSize: num(o.style.titleSize, 40, 10, 160), messageSize: num(o.style.messageSize, 24, 8, 120),
      color: color(o.style.color, '#ffffff'), accent: color(o.style.accent, d.style.accent), accent2: color(o.style.accent2, d.style.accent2),
      bg: color(o.style.bg, '#10121a'), bgOpacity: num(o.style.bgOpacity, 0.78, 0, 1),
      radius: num(o.style.radius, 22, 0, 200), shadow: o.style.shadow !== false,
      align: pick(o.style.align, ['left', 'center', 'right'], d.style.align),
      progress: o.style.progress !== false,
      halo: o.style.halo === true
    }
  };
}

// Valores iniciales de la versión 2.1 (para reconocer alertas que nunca se tocaron).
const OLD_BOXES = { follow: '60,60,620,200', sub: '610,40,700,370', gift: '1260,60,600,260', cheer: '1260,800,600,240', raid: '560,440,800,340', redeem: '60,840,640,200' };

// Convierte una alerta de la v2.1 (un solo diseño) al formato de variantes.
function migrateOld(key, t) {
  const untouched = !t.image && `${t.x},${t.y},${t.w},${t.h}` === OLD_BOXES[key] && (!t.style?.font || t.style.font === 'Segoe UI');
  if (untouched) return { ...t, variants: defaultAlertVariants(key) };
  const { enabled, platforms, minAmount, ...rest } = t;
  return { enabled, platforms, minAmount, variants: [{ ...rest, icon: 'auto', effect: 'none', textAnim: 'rise', style: { ...rest.style, theme: 'classic', progress: false } }] };
}

export function normalizeAlertType(key, t = {}) {
  const d = defaultAlertType(key);
  let src = isObj(t) ? t : {};
  if (!Array.isArray(src.variants) && 'x' in src) src = migrateOld(key, src);
  const o = { ...d, ...src, platforms: { ...d.platforms, ...(isObj(src.platforms) ? src.platforms : {}) } };
  const list = Array.isArray(o.variants) && o.variants.length ? o.variants.slice(0, MAX_VARIANTS) : d.variants;
  const base = d.variants[0];
  const variants = list.map((v, i) => normalizeAlertVariant(v, d.variants[i] || base, i === 0));
  // Ordenar por cantidad (la base siempre primero) y quitar umbrales repetidos.
  const rest = variants.slice(1).sort((a, b) => a.from - b.from).filter((v, i, arr) => i === 0 || v.from !== arr[i - 1].from);
  return {
    enabled: o.enabled !== false,
    platforms: Object.fromEntries(Object.keys(d.platforms).map(p => [p, o.platforms[p] !== false])),
    minAmount: num(o.minAmount, 0, 0, 1e7),
    variants: [variants[0], ...rest]
  };
}

export const DEFAULT_TTS = { voice: '', rate: 0, volume: 0.9, template: '{user} dice: {message}', maxChars: 200 };

export function normalizeAlerts(a = {}) {
  const o = isObj(a) ? a : {};
  const t = { ...DEFAULT_TTS, ...(isObj(o.tts) ? o.tts : {}) };
  return {
    enabled: o.enabled !== false,
    volume: num(o.volume, 0.8, 0, 1),
    gapMs: num(o.gapMs, 700, 0, 10000),
    omitInGame: !!o.omitInGame,      // omitir alertas mientras juegas a Dota 2 o Left 4 Dead 2
    controlCommand: o.controlCommand !== false, // !alertas pausa|sigue|saltar|omitir|vaciar (tú y los mods)
    tts: {
      voice: String(t.voice || '').slice(0, 120),
      rate: num(t.rate, 0, -5, 5),
      volume: num(t.volume, 0.9, 0, 1),
      template: String(t.template ?? DEFAULT_TTS.template).slice(0, 200),
      maxChars: num(t.maxChars, 200, 20, 500)
    },
    types: Object.fromEntries(ALERT_TYPES.map(t => [t.key, normalizeAlertType(t.key, o.types?.[t.key])]))
  };
}

// Variante que corresponde a una cantidad: la de umbral más alto que no la supere.
export function pickVariant(t, amount) {
  const n = Number(amount) || 0;
  let v = t.variants[0];
  for (const x of t.variants) if (x.from <= n) v = x;
  return v;
}

const SAMPLE_AMOUNTS = { follow: 0, sub: 6, gift: 5, cheer: 500, raid: 42, redeem: 1000, dota_kill: 2, dota_firstblood: 0, dota_roshan: 0, dota_match: 1 };
const SAMPLE_MESSAGES = { dota_kill: '', dota_firstblood: '', dota_roshan: 'Tu equipo se lleva el Aegis', dota_match: '12/3/9 en 38:20' };

// Una cantidad de ejemplo que cae dentro de la variante «index».
export function sampleAmount(type, t, index = 0) {
  const base = SAMPLE_AMOUNTS[type] ?? 1;
  const v = t?.variants?.[index];
  if (!v || type === 'follow' || type === 'dota_firstblood' || type === 'dota_roshan') return base;
  if (type === 'dota_match') return index > 0 ? v.from : 0;
  if (index > 0) return v.from;
  const next = t.variants[1]?.from;
  return next ? Math.max(1, Math.min(base, next - 1)) : base;
}

// Evento de ejemplo para el botón «Probar».
export function sampleAlert(type, platform, amount) {
  const t = ALERT_TYPES.find(x => x.key === type) || ALERT_TYPES[0];
  return {
    type: t.key, platform: platform || t.platforms[0], user: t.game ? 'Anti Mage' : 'Espectador_Prueba',
    amount: Number.isFinite(Number(amount)) && amount !== undefined && amount !== '' ? Number(amount) : SAMPLE_AMOUNTS[t.key], tier: '1',
    message: t.key in SAMPLE_MESSAGES ? SAMPLE_MESSAGES[t.key] : t.key === 'raid' ? '' : '¡Hola! Esto es una alerta de prueba',
    reward: 'Hidratarse', test: true
  };
}

// ---------------- Juegos ----------------
// Peleas: muñequitos con la foto de perfil de dos espectadores pelean en /games.html; el ganador es al azar.
export const FIGHT_POSITIONS = ['bl', 'bc', 'br'];
export const DEFAULT_GAMES = {
  fight: {
    enabled: true,
    position: 'bc',            // dónde pelean (abajo a la izquierda, al centro o a la derecha)
    scale: 1,
    command: '!pelea',         // «!pelea» contra alguien al azar · «!pelea @nombre» contra esa persona
    chatChallenge: true,       // el chat puede empezar peleas con el comando
    statsCommand: '!victorias', // «!victorias» o «!victorias @nombre»
    reward: 'Forzar pelea',    // canje de puntos: quien canjea pelea contra un espectador al azar
    cooldownSec: 60,           // espera por persona entre peleas pedidas con el comando
    autoEveryMin: 0,           // peleas automáticas entre gente del chat cada X minutos (0 = no)
    autoMaxMin: 0,             // hasta Y minutos (al azar entre X e Y; 0 = siempre X)
    onlyLive: true, liveDelayMin: 5,
    rankingSec: 8,             // cuánto se ve el ranking al terminar (0 = no se muestra)
    rankingSize: 5,
    announce: true,            // anunciar en el chat de Twitch quién ganó
    sound: true,
    theme: 'random',           // modo de pelea: random, brawl, armory, food, chaos, kungfu, wrestling, wizard, office, gamer, drama
    darkHumor: false,          // chistes y remates de humor negro (tumbas, fantasmas…)
    blood: false               // salpicaduras de sangre de dibujo animado
  },
  // Dota 2 (Game State Integration): el avatar reacciona a lo que pasa en tu partida.
  // Las expresiones son ids de expresiones del avatar elegido ('' = no cambiar).
  dota2: {
    enabled: false,
    token: '',                 // lo genera el servidor; Dota lo manda en cada envío
    avatarId: '',
    death: '', kill: '', multikill: '', win: '', lose: '',
    reactSec: 4,               // cuánto dura la reacción a un asesinato
    endSec: 15,                // y la de ganar o perder
    alerts: true,              // alertas «Dota 2 · …» (se diseñan en el Editor de alertas)
    chat: true,                // comandos en el chat
    kdaCommand: '!kda', heroCommand: '!heroe', scoreCommand: '!marcador',
    announce: false,           // anunciar en el chat de Twitch al ganar o perder
    deathThrow: '',            // lanzamiento al avatar al morir ('' = ninguno)
    loseWheel: '',             // ruleta que se gira al perder ('' = ninguna)
    pauseFights: true,         // sin peleas automáticas durante la partida
    hud: { position: 'tl', scale: 1, gpm: true, lastHits: true, clock: true },
    predictions: false,        // predicción de Twitch automática por partida
    predictionTitle: '¿Gano esta partida?',
    predictionWindowSec: 180,
    // Pantalla de victoria o derrota (en la fuente «Onda - Dota 2»): animación o tu propio vídeo.
    endScreen: { enabled: true, sec: 7, winVideo: '', loseVideo: '', volume: 0.8, sound: true, stats: true },
    // Ruleta de héroes (se ve en la fuente de la Ruleta). pool vacío = todos los héroes.
    heroWheel: { pool: [], count: 12, command: '!ruletaheroe', who: 'mods', noRepeat: true },
    // Estadísticas de tus partidas (se guardan solas al acabar cada partida).
    stats: true, statsCommand: '!semana'
  },
  // Left 4 Dead 2: un script del juego (VScript) avisa de lo que pasa; la app pone sonidos,
  // música y expresiones del avatar. Cada evento: { sound, volume, music, expr }.
  l4d2: {
    enabled: false,
    avatarId: '',
    reactSec: 5,
    volume: 0.8,
    musicVolume: 0.5,
    events: null // normalizeL4d2Events()
  }
};
// Eventos de Left 4 Dead 2. music: la canción suena en bucle hasta el evento que la para (stop).
export const L4D2_EVENTS = [
  { key: 'death', label: 'Mueres', icon: '💀', sticky: true },
  { key: 'incap', label: 'Te derriban', icon: '🩸', sticky: true },
  { key: 'revived', label: 'Te levantan', icon: '🙏' },
  { key: 'pinned', label: 'Te atrapa un infectado especial', icon: '🦎' },
  { key: 'vomit', label: 'Te vomita un Boomer', icon: '🤢' },
  { key: 'healed', label: 'Te curan o te curas', icon: '🩹' },
  { key: 'tank', label: 'Aparece un Tank', icon: '🦍', music: true, stop: ['tankDead', 'win', 'lost', 'round'] },
  { key: 'tankDead', label: 'Muere el Tank', icon: '🎉' },
  { key: 'witch', label: 'Despiertas a la Witch', icon: '👩‍🦳' },
  { key: 'finale', label: 'Empieza el final del mapa', icon: '🚁', music: true, stop: ['win', 'lost', 'round'] },
  { key: 'safe', label: 'Llegáis al refugio', icon: '🚪' },
  { key: 'win', label: 'Campaña superada', icon: '🏆' },
  { key: 'lost', label: 'Todos muertos (misión fallida)', icon: '☠️' },
  { key: 'round', label: 'Empieza una ronda', icon: '▶️' }
];
const L4D2_DEFAULT_SOUND = { death: 'sad', incap: 'heartbeat', revived: 'chime', tank: 'alarm', tankDead: 'fanfare', witch: 'alarm', win: 'epic', lost: 'sad' };
export function normalizeL4d2Events(ev = {}) {
  const o = isObj(ev) ? ev : {};
  const id = v => (/^[\w-]{1,40}$/.test(String(v ?? '')) ? String(v) : '');
  return Object.fromEntries(L4D2_EVENTS.map(e => {
    const x = isObj(o[e.key]) ? o[e.key] : {};
    const sound = x.sound === '' ? '' : okMedia(x.sound) || (GAME_SFX.includes(x.sound) ? x.sound : (x.sound === undefined ? L4D2_DEFAULT_SOUND[e.key] || '' : ''));
    return [e.key, {
      enabled: x.enabled !== false,
      sound,                                   // efecto incluido o /uploads/... ('' = ninguno)
      music: e.music ? okMedia(x.music) : '',  // canción en bucle (solo Tank y final)
      expr: id(x.expr)                         // expresión del avatar ('' = no cambiar)
    }];
  }));
}
// Efectos de sonido incluidos (se sintetizan, no son archivos).
export const GAME_SFX = ['sad', 'alarm', 'heartbeat', 'tada', 'fanfare', 'epic', 'airhorn', 'boom', 'boing', 'bonk', 'chime', 'bell', 'whoosh', 'splat', 'levelup'];
export function normalizeGames(g = {}) {
  const o = fillDefaults(structuredClone(isObj(g) ? g : {}), structuredClone(DEFAULT_GAMES));
  const f = o.fight;
  return {
    fight: {
      enabled: f.enabled !== false,
      position: FIGHT_POSITIONS.includes(f.position) ? f.position : 'bc',
      scale: num(f.scale, 1, 0.5, 2),
      command: cleanCommand(f.command, '!pelea'),
      chatChallenge: f.chatChallenge !== false,
      statsCommand: cleanCommand(f.statsCommand, '!victorias'),
      reward: String(f.reward ?? '').trim().slice(0, 45),
      cooldownSec: Math.round(num(f.cooldownSec, 60, 0, 3600)),
      autoEveryMin: Math.round(num(f.autoEveryMin, 0, 0, 240)),
      autoMaxMin: Math.round(num(f.autoMaxMin, 0, 0, 240)), // si es mayor, cada vez se elige un tiempo al azar entre los dos
      onlyLive: f.onlyLive !== false,                       // las automáticas solo con el directo en marcha
      liveDelayMin: Math.round(num(f.liveDelayMin, 5, 0, 120)), // y pasados X minutos desde que empezó
      rankingSec: Math.round(num(f.rankingSec, 8, 0, 60)),
      rankingSize: Math.round(num(f.rankingSize, 5, 3, 10)),
      announce: f.announce !== false,
      sound: f.sound !== false,
      theme: ['random', 'brawl', 'armory', 'food', 'chaos', 'kungfu', 'wrestling', 'wizard', 'office', 'gamer', 'drama'].includes(f.theme) ? f.theme : 'random',
      darkHumor: !!f.darkHumor,
      blood: !!f.blood
    },
    dota2: normalizeDota2(o.dota2),
    l4d2: normalizeL4d2(o.l4d2)
  };
}
function normalizeDota2(d) {
  const id = v => (/^[\w-]{1,40}$/.test(String(v ?? '')) ? String(v) : '');
  return {
    enabled: !!d.enabled,
    token: /^[a-f0-9]{16,64}$/.test(String(d.token || '')) ? d.token : '',
    avatarId: id(d.avatarId),
    death: id(d.death), kill: id(d.kill), multikill: id(d.multikill), win: id(d.win), lose: id(d.lose),
    reactSec: Math.round(num(d.reactSec, 4, 1, 30)),
    endSec: Math.round(num(d.endSec, 15, 1, 120)),
    alerts: d.alerts !== false,
    chat: d.chat !== false,
    kdaCommand: cleanCommand(d.kdaCommand, '!kda'),
    heroCommand: cleanCommand(d.heroCommand, '!heroe'),
    scoreCommand: cleanCommand(d.scoreCommand, '!marcador'),
    announce: !!d.announce,
    deathThrow: id(d.deathThrow), loseWheel: id(d.loseWheel),
    pauseFights: d.pauseFights !== false,
    hud: {
      position: GOAL_POSITIONS.includes(d.hud?.position) ? d.hud.position : 'tl',
      scale: num(d.hud?.scale, 1, 0.5, 2),
      gpm: d.hud?.gpm !== false, lastHits: d.hud?.lastHits !== false, clock: d.hud?.clock !== false
    },
    predictions: !!d.predictions,
    predictionTitle: String(d.predictionTitle ?? '').trim().slice(0, 45) || '¿Gano esta partida?',
    predictionWindowSec: Math.round(num(d.predictionWindowSec, 180, 30, 1800)),
    endScreen: {
      enabled: d.endScreen?.enabled !== false,
      sec: Math.round(num(d.endScreen?.sec, 7, 3, 30)),
      winVideo: okMedia(d.endScreen?.winVideo), loseVideo: okMedia(d.endScreen?.loseVideo),
      volume: num(d.endScreen?.volume, 0.8, 0, 1),
      sound: d.endScreen?.sound !== false,
      stats: d.endScreen?.stats !== false
    },
    heroWheel: {
      pool: [...new Set((Array.isArray(d.heroWheel?.pool) ? d.heroWheel.pool : []).map(String).filter(x => /^[a-z_]{2,40}$/.test(x)))].slice(0, 200),
      count: Math.round(num(d.heroWheel?.count, 12, 4, MAX_WHEEL_OPTIONS)),
      command: cleanCommand(d.heroWheel?.command, '!ruletaheroe'),
      who: WHO.includes(d.heroWheel?.who) ? d.heroWheel.who : 'mods',
      noRepeat: d.heroWheel?.noRepeat !== false
    },
    stats: d.stats !== false,
    statsCommand: cleanCommand(d.statsCommand, '!semana')
  };
}
function normalizeL4d2(l) {
  const o = isObj(l) ? l : {};
  return {
    enabled: !!o.enabled,
    avatarId: /^[\w-]{1,40}$/.test(String(o.avatarId ?? '')) ? String(o.avatarId) : '',
    reactSec: Math.round(num(o.reactSec, 5, 1, 60)),
    volume: num(o.volume, 0.8, 0, 1),
    musicVolume: num(o.musicVolume, 0.5, 0, 1),
    events: normalizeL4d2Events(o.events)
  };
}
export const sameReward = (a, b) => !!fold(a) && fold(a) === fold(b);

// ---------------- Metas (barra de donaciones) ----------------
// source: qué suma solo · donations = bits de Twitch + KICKs de Kick · manual = solo a mano.
export const GOAL_SOURCES = ['donations', 'bits', 'kicks', 'subs', 'follows', 'dota_kills', 'manual'];
export const GOAL_STYLES = ['candy', 'glass', 'neon', 'minimal', 'retro', 'pill'];
export const GOAL_POSITIONS = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'];
export function newGoal(o = {}) {
  return normalizeGoal({ id: o.id || `g${Math.random().toString(36).slice(2, 9)}`, ...o });
}
export function normalizeGoal(g = {}) {
  const o = isObj(g) ? g : {};
  const source = GOAL_SOURCES.includes(o.source) ? o.source : 'donations';
  const unitDef = { donations: 'bits', bits: 'bits', kicks: 'KICKs', subs: 'subs', follows: 'seguidores', dota_kills: 'asesinatos', manual: '' }[source];
  return {
    id: /^[a-z0-9_-]{2,30}$/i.test(o.id || '') ? o.id : `g${Math.random().toString(36).slice(2, 9)}`,
    name: String(o.name ?? 'Meta del stream').slice(0, 60),
    source,
    unit: String(o.unit ?? unitDef).slice(0, 20),
    prefix: String(o.prefix ?? '').slice(0, 6),     // por ejemplo «$» en una meta a mano
    target: num(o.target, 1000, 1, 1e9),
    current: num(o.current, 0, -1e9, 1e9),
    start: num(o.start, 0, 0, 1e9),                  // punto de partida (no cuenta para la barra)
    visible: o.visible !== false,
    style: GOAL_STYLES.includes(o.style) ? o.style : 'candy',
    color: color(o.color, '#7c6cff'),
    color2: color(o.color2, '#ff5fa2'),
    position: GOAL_POSITIONS.includes(o.position) ? o.position : 'tc',
    width: Math.round(num(o.width, 760, 240, 1800)),
    scale: num(o.scale, 1, 0.4, 2.5),
    offsetY: Math.round(num(o.offsetY, 0, -500, 500)),
    showNumbers: o.showNumbers !== false,
    showPercent: o.showPercent !== false,
    showLast: o.showLast !== false,                 // «+500 de Ana» al sumar
    sound: o.sound !== false,
    celebrateSec: Math.round(num(o.celebrateSec, 8, 2, 60)),
    whenReached: ['keep', 'hide', 'reset'].includes(o.whenReached) ? o.whenReached : 'keep', // seguir sumando, ocultarse o empezar de nuevo
    reachedAt: num(o.reachedAt, 0, 0, 1e15),
    last: isObj(o.last) ? { user: String(o.last.user || '').slice(0, 40), amount: num(o.last.amount, 0, -1e9, 1e9), at: num(o.last.at, 0, 0, 1e15) } : null
  };
}
export function normalizeGoals(g = {}) {
  const o = isObj(g) ? g : {};
  const items = (Array.isArray(o.items) ? o.items : [{ id: 'bits', name: 'Meta de bits y KICKs', source: 'donations', target: 5000 }]).slice(0, 12).map(normalizeGoal);
  const seen = new Set();
  return { items: items.filter(x => !seen.has(x.id) && seen.add(x.id)) };
}

// ---------------- Estado del directo ----------------
// Categorías que NO son juegos (en ellas la mascota sigue paseando). Una por línea o separadas por comas.
export const NON_GAME_CATEGORIES = ['Just Chatting', 'Charlando', 'IRL', 'Music', 'Música', 'Art', 'Arte', 'ASMR', 'Talk Shows & Podcasts', 'Pools, Hot Tubs, and Beaches',
  'Science & Technology', 'Software and Game Development', 'Makers & Crafting', 'Food & Drink', 'Travel & Outdoors', 'Sports', 'Fitness & Health', 'Special Events',
  "I'm Only Sleeping", 'Beauty & Body Art', 'Animals, Aquariums, and Zoos', 'Politics', 'Writing & Reading', 'Co-working & Studying', 'DJs', 'Pools, Hot Tubs & Bikinis',
  'Slots & Casino', 'Podcasts', 'Chess'];
// Título y categoría del directo (Twitch): perfiles guardados para cambiarlo todo de un clic.
export const STREAM_LANGUAGES = [['es', 'Español'], ['en', 'Inglés'], ['pt', 'Portugués'], ['fr', 'Francés'], ['de', 'Alemán'], ['it', 'Italiano'], ['ja', 'Japonés'], ['ko', 'Coreano'], ['zh', 'Chino'], ['ru', 'Ruso'], ['other', 'Otro']];
export function cleanTags(list) {
  const out = [];
  for (const t of Array.isArray(list) ? list : String(list || '').split(/[,\s]+/)) {
    // Twitch: hasta 10 etiquetas, de hasta 25 letras o números (sin espacios ni símbolos)
    const tag = String(t || '').normalize('NFC').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 25);
    if (tag && !out.some(x => x.toLowerCase() === tag.toLowerCase())) out.push(tag);
  }
  return out.slice(0, 10);
}
export function normalizeStreamPreset(p = {}) {
  const o = isObj(p) ? p : {};
  return {
    id: /^[\w-]{1,20}$/.test(String(o.id || '')) ? String(o.id) : uid(),
    name: String(o.name || '').trim().slice(0, 40) || 'Perfil',
    title: String(o.title ?? '').slice(0, 140),
    categoryId: /^\d{0,20}$/.test(String(o.categoryId ?? '')) ? String(o.categoryId ?? '') : '',
    categoryName: String(o.categoryName ?? '').slice(0, 100),
    categoryArt: /^https:\/\/[\w./%{}x-]+$/i.test(String(o.categoryArt || '')) ? String(o.categoryArt) : '',
    kickCategoryId: /^\d{0,20}$/.test(String(o.kickCategoryId ?? '')) ? String(o.kickCategoryId ?? '') : '',
    kickCategoryName: String(o.kickCategoryName ?? '').slice(0, 100),
    kickCategoryArt: /^https:\/\/[^\s"'<>]{1,400}$/i.test(String(o.kickCategoryArt || '')) ? String(o.kickCategoryArt) : '',
    tags: cleanTags(o.tags),
    language: STREAM_LANGUAGES.some(([k]) => k === o.language) ? o.language : ''
  };
}
export function normalizeStream(s = {}) {
  const o = isObj(s) ? s : {};
  return {
    nonGameCategories: String(o.nonGameCategories ?? NON_GAME_CATEGORIES.join(', ')).slice(0, 3000),
    forceGame: ['auto', 'game', 'chat'].includes(o.forceGame) ? o.forceGame : 'auto', // a mano: «estoy jugando» o «estoy charlando»
    presets: (Array.isArray(o.presets) ? o.presets : []).slice(0, 30).map(normalizeStreamPreset),
    targets: { twitch: o.targets?.twitch !== false, kick: o.targets?.kick !== false }, // «Aplicar en»
    chatCommands: o.chatCommands !== false,               // !titulo y !juego para tus mods
    titleCommand: cleanCommand(o.titleCommand, '!titulo'),
    gameCommand: cleanCommand(o.gameCommand, '!juego')
  };
}

// ---- Raids (Twitch) ----
// saved: canales a los que haces raid, para encontrarlos rápido la próxima vez.
export const MAX_SAVED_RAIDS = 60;
export const DEFAULT_RAIDS = { message: '🚀 ¡Nos vamos de raid con {name}! Pasen a saludar → twitch.tv/{login}', shoutout: false, saved: [] };
export function normalizeRaidTarget(r = {}) {
  const o = isObj(r) ? r : {};
  return {
    id: String(o.id || '').replace(/\D/g, '').slice(0, 20),
    login: String(o.login || '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 25),
    name: String(o.name || o.login || '').slice(0, 40),
    avatar: /^https:\/\//.test(String(o.avatar || '')) ? String(o.avatar).slice(0, 400) : '',
    note: String(o.note || '').slice(0, 80),
    count: Math.round(num(o.count, 0, 0, 100000)),
    lastRaid: Math.round(num(o.lastRaid, 0, 0, 1e14)),
    added: Math.round(num(o.added, 0, 0, 1e14))
  };
}
export function normalizeRaids(r = {}) {
  const o = fillDefaults(structuredClone(isObj(r) ? r : {}), structuredClone(DEFAULT_RAIDS));
  const seen = new Set();
  return {
    message: String(o.message ?? '').slice(0, 300),
    shoutout: !!o.shoutout,
    saved: (Array.isArray(o.saved) ? o.saved : []).map(normalizeRaidTarget)
      .filter(x => x.id && x.login && !seen.has(x.id) && seen.add(x.id)).slice(0, MAX_SAVED_RAIDS)
  };
}

export const isGameCategory = (category, list) => {
  const c = fold(category);
  if (!c) return false;
  return !String(list || '').split(/[,\n]/).map(fold).filter(Boolean).includes(c);
};

// ---------------- Repeticiones ----------------
// Usa el búfer de repetición de OBS: guarda los últimos segundos, los reproduce a pantalla completa
// y encoge el juego en directo a una esquina con una transición suave (ver src/replay.js).
export const REPLAY_CORNERS = ['tl', 'tr', 'bl', 'br'];
export const DEFAULT_REPLAY = {
  sceneName: '',           // escena donde está el juego ('' = la que está en directo)
  gameSource: '',          // la fuente del juego (captura de juego, de pantalla…)
  corner: 'br',            // dónde queda el directo en pequeño
  size: 0.3,               // ancho del directo en pequeño (fracción del lienzo)
  margin: 40,
  transitionMs: 800,
  speed: 100,              // velocidad de la repetición en % (50 = cámara lenta)
  maxSec: 12,              // cortar la repetición a los X segundos (0 = entera)
  muteReplay: true,        // sin el audio de la repetición (el del juego sigue sonando)
  label: 'REPETICIÓN',
  saveDelaySec: 2,         // esperar tras la jugada antes de guardar (para que entre entera)
  dota: { multikill: true, minMulti: 3, firstBlood: false, roshan: false }
};
export function normalizeReplay(r = {}) {
  const o = fillDefaults(structuredClone(isObj(r) ? r : {}), structuredClone(DEFAULT_REPLAY));
  return {
    sceneName: String(o.sceneName || '').slice(0, 200),
    gameSource: String(o.gameSource || '').slice(0, 200),
    corner: REPLAY_CORNERS.includes(o.corner) ? o.corner : 'br',
    size: num(o.size, 0.3, 0.15, 0.5),
    margin: Math.round(num(o.margin, 40, 0, 200)),
    transitionMs: Math.round(num(o.transitionMs, 800, 200, 3000)),
    speed: Math.round(num(o.speed, 100, 25, 100)),
    maxSec: Math.round(num(o.maxSec, 12, 0, 120)),
    muteReplay: o.muteReplay !== false,
    label: String(o.label ?? '').trim().slice(0, 30) || 'REPETICIÓN',
    saveDelaySec: num(o.saveDelaySec, 2, 0, 10),
    dota: {
      multikill: o.dota.multikill !== false,
      minMulti: Math.round(num(o.dota.minMulti, 3, 2, 5)),
      firstBlood: !!o.dota.firstBlood,
      roshan: !!o.dota.roshan
    }
  };
}

// ---------------- Videos en pantalla y shoutouts (!so) ----------------
// Videos: pegas un enlace (YouTube, Twitch, Kick, TikTok o un .mp4) y sale en /video.html.
// Shoutout: «!so canal» (o al recibir una raid) pone un clip al azar de ese canal con su tarjeta.
export const VIDEO_POSITIONS = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'];
export const VIDEO_FRAMES = ['rounded', 'glass', 'neon', 'tv', 'none'];
export const SHOUTOUT_WHO = ['mods', 'broadcaster'];
export const DEFAULT_VIDEOS = {
  enabled: true,
  position: 'mc', width: 1100, offsetX: 0, offsetY: 0,
  frame: 'rounded', showInfo: true,
  volume: 0.8,
  maxSec: 180,  // corta los videos largos (0 = enteros)
  historyMin: 5, // el historial de videos se borra solo pasados X minutos (0 = no se borra solo)
  mods: true    // tus moderadores pueden poner videos desde su pantalla
};
export const DEFAULT_SHOUTOUT = {
  enabled: true,
  command: '!so',
  who: 'mods',          // mods = tú y tus moderadores · broadcaster = solo tú
  onRaid: true,         // al recibir una raid se hace solo
  raidMin: 1,           // con al menos N espectadores
  raidDelaySec: 8,      // espera a que termine la alerta de la raid
  playClip: true,       // pone un clip al azar del canal (si no, solo la tarjeta)
  clipMaxSec: 60,
  recentDays: 0,        // 0 = clips de siempre · N = solo de los últimos N días
  cooldownSec: 10,
  mature: 'card',       // canal de Twitch para adultos: card = solo la tarjeta (el clip pediría confirmar) · clip = poner el clip igual
  message: '📣 ¡Pasen a seguir a {name}! La última vez estaba jugando {game} → {url}'
};
export function normalizeVideos(v = {}) {
  const o = fillDefaults(structuredClone(isObj(v) ? v : {}), structuredClone(DEFAULT_VIDEOS));
  return {
    enabled: o.enabled !== false,
    position: VIDEO_POSITIONS.includes(o.position) ? o.position : 'mc',
    width: Math.round(num(o.width, 1100, 320, 1920)),
    offsetX: Math.round(num(o.offsetX, 0, -900, 900)),
    offsetY: Math.round(num(o.offsetY, 0, -500, 500)),
    frame: VIDEO_FRAMES.includes(o.frame) ? o.frame : 'rounded',
    showInfo: o.showInfo !== false,
    volume: num(o.volume, 0.8, 0, 1),
    maxSec: Math.round(num(o.maxSec, 180, 0, 3600)),
    historyMin: Math.round(num(o.historyMin, 5, 0, 1440)),
    mods: o.mods !== false
  };
}
export function normalizeShoutout(s = {}) {
  const o = fillDefaults(structuredClone(isObj(s) ? s : {}), structuredClone(DEFAULT_SHOUTOUT));
  return {
    enabled: o.enabled !== false,
    command: cleanCommand(o.command, '!so'),
    who: SHOUTOUT_WHO.includes(o.who) ? o.who : 'mods',
    onRaid: o.onRaid !== false,
    raidMin: Math.round(num(o.raidMin, 1, 0, 100000)),
    raidDelaySec: Math.round(num(o.raidDelaySec, 8, 0, 120)),
    playClip: o.playClip !== false,
    clipMaxSec: Math.round(num(o.clipMaxSec, 60, 5, 300)),
    recentDays: Math.round(num(o.recentDays, 0, 0, 3650)),
    cooldownSec: Math.round(num(o.cooldownSec, 10, 0, 600)),
    mature: o.mature === 'clip' ? 'clip' : 'card',
    message: String(o.message ?? '').slice(0, 300)
  };
}
// Enlace de video → { kind, ... } (sin pedir nada a internet). null si no se reconoce.
export function parseVideoUrl(raw) {
  let u;
  try { u = new URL(/^https?:\/\//i.test(String(raw).trim()) ? String(raw).trim() : `https://${String(raw).trim()}`); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');
  const seg = u.pathname.split('/').filter(Boolean);
  const secs = t => { // 90 · 1m30s · 1h2m3s
    if (!t) return 0;
    if (/^\d+$/.test(t)) return Number(t);
    const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
    return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
  };
  const ytId = s => (/^[\w-]{11}$/.test(s || '') ? s : '');
  if (host === 'youtu.be') { const id = ytId(seg[0]); return id ? { kind: 'youtube', id, start: secs(u.searchParams.get('t')) } : null; }
  if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
    const id = ytId(u.searchParams.get('v')) || (['shorts', 'live', 'embed', 'v'].includes(seg[0]) ? ytId(seg[1]) : '');
    return id ? { kind: 'youtube', id, start: secs(u.searchParams.get('t') || u.searchParams.get('start')), vertical: seg[0] === 'shorts' } : null;
  }
  if (host === 'clips.twitch.tv') return /^[\w-]{3,120}$/.test(seg[0] || '') && seg[0] !== 'embed' ? { kind: 'twitch-clip', id: seg[0] } : (u.searchParams.get('clip') ? { kind: 'twitch-clip', id: u.searchParams.get('clip') } : null);
  if (host === 'twitch.tv') {
    if (seg[0] === 'videos' && /^\d+$/.test(seg[1] || '')) return { kind: 'twitch-vod', id: seg[1], start: secs(u.searchParams.get('t')) };
    if (seg[1] === 'clip' && /^[\w-]{3,120}$/.test(seg[2] || '')) return { kind: 'twitch-clip', id: seg[2], channel: seg[0].toLowerCase() };
    if (seg.length === 1 && /^\w{2,25}$/.test(seg[0])) return { kind: 'twitch-live', id: seg[0].toLowerCase(), channel: seg[0].toLowerCase() };
    return null;
  }
  if (host === 'kick.com') {
    const clip = u.searchParams.get('clip') || (seg[1] === 'clips' ? seg[2] : '');
    if (clip && /^clip_[\w]+$/i.test(clip)) return { kind: 'kick-clip', id: clip, channel: (seg[0] || '').toLowerCase() };
    if (seg[1] === 'videos' && /^[\w-]{8,}$/.test(seg[2] || '')) return { kind: 'kick-vod', id: seg[2], channel: seg[0].toLowerCase() };
    if (seg[0] === 'video' && /^[\w-]{8,}$/.test(seg[1] || '')) return { kind: 'kick-vod', id: seg[1] };
    return null;
  }
  if (host === 'tiktok.com') {
    const i = seg.indexOf('video');
    if (i >= 0 && /^\d{5,25}$/.test(seg[i + 1] || '')) return { kind: 'tiktok', id: seg[i + 1], channel: (seg[0] || '').replace(/^@/, '') };
    if (seg[0] === 't' && seg[1]) return { kind: 'tiktok-short', url: u.href };
    if (seg[0] === 'player' && /^\d{5,25}$/.test(seg[2] || '')) return { kind: 'tiktok', id: seg[2] };
    return null;
  }
  if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') return seg[0] ? { kind: 'tiktok-short', url: u.href } : null;
  if (/\.(mp4|webm|m3u8|mov)$/i.test(u.pathname)) return { kind: 'file', url: u.href, hls: /\.m3u8$/i.test(u.pathname) };
  return null;
}

// ---------------- Recompensas de puntos de canal ----------------
// Cada recompensa (por su nombre en Twitch/Kick) puede sonar, mostrar una imagen/GIF/video, lanzar un efecto
// y una lluvia de emotes en /fx.html. En Twitch se pueden crear desde el panel (permiso channel:manage:redemptions).
export const MAX_REWARDS = 50;
export const REWARD_POSITIONS = ['tl', 'tc', 'tr', 'ml', 'cc', 'mr', 'bl', 'bc', 'br'];
export const REWARD_EFFECTS = ['none', 'sparkles', 'confetti', 'coins', 'hearts', 'fireworks', 'explosion', 'mega'];
export const REWARD_TEXT_STYLES = ['pill', 'big', 'none'];
const REWARD_BASE = {
  name: 'Recompensa', enabled: true, platforms: { twitch: true, kick: true }, cost: 500, prompt: '', userInput: false,
  cooldownSec: 0, color: '#8270ff',
  sound: 'airhorn', soundVolume: 1,
  media: '', mediaPos: 'cc', mediaSize: 40, durationSec: 6, mediaMuted: false,
  effect: 'none', emoteRain: false, emoteSource: 'chat', emoteImages: [], emoteAmount: 1,
  text: '{user} canjeó {reward}', textStyle: 'pill',
  twitchId: ''
};
export const DEFAULT_REWARD_ITEMS = [
  { id: 'bocina', name: 'Bocinazo', color: '#ffb020', cost: 300, sound: 'airhorn', effect: 'none', text: '📯 {user}', durationSec: 3 },
  { id: 'emotes', name: 'Lluvia de emotes', color: '#2ec5d3', cost: 800, sound: 'pop', emoteRain: true, emoteAmount: 1.5, text: '{user} hizo llover emotes', durationSec: 8 },
  { id: 'fiesta', name: 'Fiesta', color: '#ff5f7e', cost: 1500, sound: 'tada', effect: 'confetti', text: '🎉 ¡{user} armó la fiesta!', textStyle: 'big', durationSec: 6 },
  { id: 'fuegos', name: 'Fuegos artificiales', color: '#8f6bff', cost: 3000, sound: 'rocket', effect: 'fireworks', text: '🎆 Fuegos de {user}', durationSec: 8 }
];
export const DEFAULT_REWARDS = { enabled: true, volume: 0.8, hideAlert: true, items: null };
const okUrlMedia = v => okMedia(v) || (/^https:\/\/[^\s"'<>]{4,400}$/.test(String(v || '')) ? String(v) : '');
export function normalizeRewardItem(it = {}) {
  const o = fillDefaults(structuredClone(isObj(it) ? it : {}), structuredClone(REWARD_BASE));
  const sound = ALERT_SOUNDS.includes(o.sound) ? o.sound : okUrlMedia(o.sound) || 'none';
  return {
    id: /^[\w-]{1,20}$/.test(String(o.id || '')) ? String(o.id) : uid(),
    name: String(o.name || '').trim().slice(0, 45) || 'Recompensa',
    enabled: o.enabled !== false,
    platforms: { twitch: o.platforms?.twitch !== false, kick: o.platforms?.kick !== false },
    cost: Math.round(num(o.cost, 500, 1, 10000000)),
    prompt: String(o.prompt || '').slice(0, 200),
    userInput: !!o.userInput,
    cooldownSec: Math.round(num(o.cooldownSec, 0, 0, 3600)),
    color: color(o.color, '#8270ff'),
    sound, soundVolume: num(o.soundVolume, 1, 0, 1),
    media: okUrlMedia(o.media),
    mediaPos: pick(o.mediaPos, REWARD_POSITIONS, 'cc'),
    mediaSize: Math.round(num(o.mediaSize, 40, 5, 100)),
    durationSec: num(o.durationSec, 6, 1, 60),
    mediaMuted: !!o.mediaMuted,
    effect: pick(o.effect, REWARD_EFFECTS, 'none'),
    emoteRain: !!o.emoteRain,
    emoteSource: pick(o.emoteSource, ['chat', 'custom'], 'chat'),
    emoteImages: (Array.isArray(o.emoteImages) ? o.emoteImages : []).map(okUrlMedia).filter(Boolean).slice(0, 8),
    emoteAmount: num(o.emoteAmount, 1, 0.3, 3),
    text: String(o.text ?? '').slice(0, 120),
    textStyle: pick(o.textStyle, REWARD_TEXT_STYLES, 'pill'),
    twitchId: /^[\w-]{1,60}$/.test(String(o.twitchId || '')) ? String(o.twitchId) : ''
  };
}
export function normalizeRewards(r = {}) {
  const o = isObj(r) ? r : {};
  const seen = new Set();
  return {
    enabled: o.enabled !== false,
    volume: num(o.volume, 0.8, 0, 1),
    hideAlert: o.hideAlert !== false,
    items: (Array.isArray(o.items) ? o.items : DEFAULT_REWARD_ITEMS).map(normalizeRewardItem)
      .filter(i => !seen.has(i.id) && seen.add(i.id)).slice(0, MAX_REWARDS)
  };
}
// La recompensa que corresponde a un canje: por su id de Twitch o por el nombre (sin mayúsculas ni acentos).
export function rewardForRedeem(rewards, ev) {
  if (!rewards?.enabled) return null;
  const ok = i => i.enabled && i.platforms[ev.platform] !== false;
  if (ev.rewardId) { const byId = rewards.items.find(i => i.twitchId && i.twitchId === ev.rewardId && ok(i)); if (byId) return byId; }
  const r = fold(ev.reward);
  return r ? rewards.items.find(i => ok(i) && fold(i.name) === r) || null : null;
}

// ---------------- Decoración por festividades ----------------
export const DECOR_THEMES = {
  navidad: { name: 'Navidad', icon: '🎄' },
  anonuevo: { name: 'Año Nuevo', icon: '🎆' },
  invierno: { name: 'Invierno', icon: '⛄' },
  sanvalentin: { name: 'San Valentín', icon: '💘' },
  primavera: { name: 'Primavera', icon: '🌸' },
  verano: { name: 'Verano', icon: '🏖️' },
  otono: { name: 'Otoño', icon: '🍂' },
  halloween: { name: 'Halloween', icon: '🎃' },
  muertos: { name: 'Día de Muertos', icon: '💀' }
};
export const DECOR_PARTS = ['top', 'corners', 'particles'];
export const DEFAULT_DECOR = { theme: 'auto', parts: { top: true, corners: true, particles: true }, density: 1, scale: 1, opacity: 1 };
export function normalizeDecor(d = {}) {
  const o = fillDefaults(structuredClone(isObj(d) ? d : {}), structuredClone(DEFAULT_DECOR));
  return {
    theme: o.theme === 'auto' || o.theme === 'none' || DECOR_THEMES[o.theme] ? o.theme : 'auto',
    parts: Object.fromEntries(DECOR_PARTS.map(p => [p, o.parts?.[p] !== false])),
    density: num(o.density, 1, 0.2, 3),
    scale: num(o.scale, 1, 0.5, 2),
    opacity: num(o.opacity, 1, 0.2, 1)
  };
}
// «Automático»: la festividad según la fecha (mes 1-12, día).
export function decorForDate(date = new Date()) {
  const m = date.getMonth() + 1, d = date.getDate(), md = m * 100 + d;
  if (md >= 1229 || md <= 102) return 'anonuevo';
  if (md >= 1201) return 'navidad';
  if (md >= 1101 && md <= 1102) return 'muertos';
  if (md >= 1028 && md <= 1031) return 'halloween';
  if (md >= 1015 && md <= 1027) return 'halloween';
  if (md >= 207 && md <= 214) return 'sanvalentin';
  if (md >= 321 && md <= 620) return 'primavera';
  if (md >= 621 && md <= 922) return 'verano';
  if (md >= 923 && md <= 1130) return 'otono';
  return 'invierno';
}
