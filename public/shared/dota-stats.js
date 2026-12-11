// Estadísticas de partidas de Dota 2 por semana (lunes a domingo, hora local).
// Lo usan el servidor (comando !semana) y el panel (Juegos AAA → Dota 2 → Estadísticas).
import { findHero } from './dota-heroes.js';

const DAY = 86_400_000;
// Semana que contiene «now» desplazada «offset» semanas (0 = esta, -1 = la anterior…).
export function weekRange(offset = 0, now = Date.now()) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  const monday = d.getTime() - ((d.getDay() + 6) % 7) * DAY;
  const start = new Date(monday);
  start.setDate(start.getDate() + offset * 7); // con setDate para respetar los cambios de hora
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return { start: start.getTime(), end: end.getTime() };
}

export const fmtDuration = sec => {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return h ? `${h} h ${m} min` : `${m} min`;
};
const avg = (list, k) => (list.length ? list.reduce((s, x) => s + (Number(x[k]) || 0), 0) / list.length : 0);

// matches: [{ at, win, heroId, hero, kills, deaths, assists, clock, gpm, xpm, lastHits }]
export function summarize(matches) {
  const wins = matches.filter(m => m.win).length;
  const heroes = new Map();
  for (const m of matches) {
    const key = m.heroId || m.hero;
    const h = heroes.get(key) || { heroId: m.heroId, hero: findHero(m.heroId)?.name || m.hero, games: 0, wins: 0, kills: 0, deaths: 0, assists: 0 };
    h.games++; if (m.win) h.wins++;
    h.kills += m.kills; h.deaths += m.deaths; h.assists += m.assists;
    heroes.set(key, h);
  }
  return {
    games: matches.length, wins, losses: matches.length - wins,
    winrate: matches.length ? Math.round(wins / matches.length * 100) : 0,
    kills: avg(matches, 'kills'), deaths: avg(matches, 'deaths'), assists: avg(matches, 'assists'),
    gpm: Math.round(avg(matches, 'gpm')), xpm: Math.round(avg(matches, 'xpm')), lastHits: Math.round(avg(matches, 'lastHits')),
    time: matches.reduce((s, m) => s + (Number(m.clock) || 0), 0),
    heroes: [...heroes.values()].sort((a, b) => b.games - a.games || b.wins - a.wins)
  };
}

export const inWeek = (matches, offset = 0, now = Date.now()) => {
  const { start, end } = weekRange(offset, now);
  return matches.filter(m => m.at >= start && m.at < end);
};

// Frase para el chat: «Esta semana: 8 partidas · 5V 3D (63 %) · KDA 7.1/4.0/11.2 · Más jugado: Pudge (3)»
export function weekLine(matches, offset = 0) {
  const s = summarize(inWeek(matches, offset));
  const when = offset === 0 ? 'Esta semana' : offset === -1 ? 'La semana pasada' : 'Esa semana';
  if (!s.games) return `${when} no he jugado ninguna partida de Dota 2.`;
  const top = s.heroes[0];
  const f = n => n.toFixed(1).replace(/\.0$/, '');
  return `📊 ${when}: ${s.games} ${s.games === 1 ? 'partida' : 'partidas'} · ${s.wins}V ${s.losses}D (${s.winrate} %) · KDA medio ${f(s.kills)}/${f(s.deaths)}/${f(s.assists)} · ${fmtDuration(s.time)} jugando`
    + (top ? ` · Más jugado: ${top.hero} (${top.games}, ${top.wins}V)` : '');
}
