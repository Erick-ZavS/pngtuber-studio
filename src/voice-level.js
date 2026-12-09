import { createRequire } from 'node:module';
import { EndBehaviorType } from '@discordjs/voice';

// Volumen de cada persona en un canal de voz de Discord.
// El bot recibe el audio (Opus), lo decodifica y calcula lo fuerte que habla cada uno,
// para que su avatar pueda «gritar» igual que el del micrófono.
// Si falta el decodificador (opusscript), no pasa nada: solo se sabe quién habla.
const require = createRequire(import.meta.url);
let OpusScript = null;
try { OpusScript = require('opusscript'); } catch { /* sin decodificador: sin niveles */ }

export const canMeasure = () => !!OpusScript;

// Nivel normalizado (0..1) a partir de PCM de 16 bits; misma escala que el micrófono del panel.
export function pcmLevel(pcm) {
  const n = pcm.length >> 1;
  if (!n) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) { const v = pcm.readInt16LE(i * 2) / 32768; sum += v * v; }
  const rms = Math.sqrt(sum / n);
  const db = 20 * Math.log10(Math.max(rms, 1e-6));
  return Math.min(1, Math.max(0, (db + 60) / 55));
}

export class VoiceLevels {
  // onLevel(userId, nivel 0..1): unas 25 veces por segundo mientras alguien habla.
  constructor(receiver, onLevel) {
    this.receiver = receiver;
    this.onLevel = onLevel;
    this.subs = new Map(); // userId -> { stream, decoder, n }
  }

  // Se llama cuando alguien empieza a hablar: la primera vez se suscribe a su audio.
  watch(userId) {
    if (!OpusScript || this.subs.has(userId)) return;
    let decoder;
    try { decoder = new OpusScript(48000, 2, OpusScript.Application.VOIP); } catch { return; }
    const stream = this.receiver.subscribe(userId, { end: { behavior: EndBehaviorType.Manual } });
    const sub = { stream, decoder, n: 0 };
    this.subs.set(userId, sub);
    stream.on('data', packet => {
      // 50 paquetes por segundo: se mide uno de cada dos (sobra para la animación y ahorra CPU).
      if (sub.n++ % 2) return;
      try { this.onLevel(userId, pcmLevel(decoder.decode(packet))); } catch { /* paquete dañado */ }
    });
    const drop = () => this.unwatch(userId);
    stream.on('error', drop);
    stream.on('close', drop);
  }

  unwatch(userId) {
    const sub = this.subs.get(userId);
    if (!sub) return;
    this.subs.delete(userId);
    try { sub.stream.destroy(); } catch { /* ya cerrado */ }
    try { sub.decoder.delete(); } catch { /* sin importancia */ }
  }

  // Deja de escuchar a quien ya no está en el canal.
  keepOnly(ids) {
    for (const id of [...this.subs.keys()]) if (!ids.has(id)) this.unwatch(id);
  }

  destroy() {
    for (const id of [...this.subs.keys()]) this.unwatch(id);
  }
}
