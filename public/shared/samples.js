// Personajes de ejemplo incluidos con la app (imágenes en /samples).
const set = (name, extra = []) => Object.fromEntries(
  ['idle', 'talking', 'idleBlink', 'talkingBlink', 'muted', ...extra].map(k => [k, `/samples/${name}/${k}.svg`])
);

export const SAMPLES = [
  {
    key: 'michi',
    name: 'Michi (ejemplo)',
    source: { type: 'mic', userId: '' },
    images: set('michi', ['shouting']),
    effects: { glow: { enabled: true, color: '#ffd27a', size: 5, strength: 0.85, brightness: 0.12 } }
  },
  {
    key: 'boo',
    name: 'Boo (ejemplo)',
    source: { type: 'discord', userId: '' },
    images: set('boo'),
    effects: {
      glow: { enabled: true, color: '#9fb4ff', size: 6, strength: 0.9, brightness: 0.1 },
      bounce: { enabled: true, height: 4, stiffness: 180, damping: 9, syllables: true },
      breathe: { enabled: true, amount: 2, speed: 0.6 }
    }
  },
  {
    // Mascota: habla con la voz del chat (TTS) y muestra en un globo el comentario fijado.
    key: 'lorito',
    name: 'Lorito (mascota)',
    source: { type: 'tts', userId: '' },
    images: Object.fromEntries(['idle', 'talking', 'idleBlink', 'talkingBlink'].map(k => [k, `/samples/lorito/${k}.svg`])),
    effects: {
      glow: { enabled: true, color: '#7ee07a', size: 5, strength: 0.8, brightness: 0.1 },
      bounce: { enabled: true, height: 5, stiffness: 220, damping: 10, syllables: true },
      sway: { enabled: true, degrees: 2, speed: 0.8 }
    }
  }
];
