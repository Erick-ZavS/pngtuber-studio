// ---------------- Botonera (OBS) ----------------
// Botones grandes que hacen algo en OBS: cambiar de escena, mostrar u ocultar una fuente,
// activar un filtro (censura) o silenciar un audio. Opcionalmente se deshacen solos pasados X segundos.

// Sección de la configuración (config.buttons). Este archivo lo usan el servidor y el panel, así que no
// importa nada: las funciones de ayuda (isObj, uid, num, color…) llegan como segundo argumento («h»).
export const key = 'buttons';

export const BUTTON_ACTIONS = ['scene', 'source', 'filter', 'mute'];
export const BUTTON_TEMPLATES = [
  { name: 'Ya vuelvo', emoji: '☕', color: '#7c6cff', action: 'scene', target: '', returnSec: 0 },
  { name: 'Censura', emoji: '🙈', color: '#ff5d6c', action: 'filter', target: '', filter: '', mode: 'on', returnSec: 5 },
  { name: 'Empezando', emoji: '🎬', color: '#2fbf71', action: 'scene', target: '', returnSec: 0 },
  { name: 'Juego', emoji: '🎮', color: '#3aa0ff', action: 'scene', target: '', returnSec: 0 },
  { name: 'Silenciar mic', emoji: '🔇', color: '#ffb020', action: 'mute', target: '', mode: 'toggle', returnSec: 0 },
  { name: 'Final', emoji: '👋', color: '#ff7ac6', action: 'scene', target: '', returnSec: 0 }
];

export function normalizeButton(b, h) {
  const { isObj, uid, num, color } = h;
  const o = isObj(b) ? b : {};
  const action = BUTTON_ACTIONS.includes(o.action) ? o.action : 'scene';
  return {
    id: /^[\w-]{1,20}$/.test(String(o.id || '')) ? String(o.id) : uid(),
    name: String(o.name || '').trim().slice(0, 30) || 'Botón',
    emoji: String(o.emoji ?? '⭐').slice(0, 8),
    color: color(o.color, '#7c6cff'),
    action,
    scene: String(o.scene ?? '').slice(0, 200),   // escena (de la fuente, para «source»)
    target: String(o.target ?? '').slice(0, 200), // escena a la que cambiar, fuente o audio
    filter: String(o.filter ?? '').slice(0, 200), // filtro de la fuente (acción «filter»)
    mode: ['toggle', 'on', 'off'].includes(o.mode) ? o.mode : 'toggle', // mostrar / ocultar / alternar
    returnSec: Math.round(num(o.returnSec, 0, 0, 3600)) // 0 = se queda así
  };
}

export function normalize(b, h) {
  const o = h.isObj(b) ? b : {};
  return {
    items: (Array.isArray(o.items) ? o.items : []).slice(0, 40).map(x => normalizeButton(x, h)),
    size: ['s', 'm', 'l'].includes(o.size) ? o.size : 'm',
    confirmScenes: !!o.confirmScenes // pedir confirmación antes de cambiar de escena
  };
}
