// Dota 2: todo lo que hacen los eventos de la partida además de las expresiones del avatar.
//   - Alertas «Dota 2 · …» (multi-kill, First Blood, Roshan, fin de partida) con el sistema de alertas.
//   - Comandos del chat: !kda, !heroe, !marcador.
//   - Metas que cuentan asesinatos, lanzamiento al avatar al morir, ruleta al perder.
//   - Predicción de Twitch automática: se abre al empezar la partida y se resuelve al acabar.
// La partida en sí la detecta Dota2Gsi (dota2.js); aquí solo se reacciona.

const fmtClock = sec => {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export class Dota2Features {
  // deps: { cfg: () => config.games.dota2, gsi, pushAlert(ev), reply(platform, text), goals,
  //         fireThrow(id), wheelSpin(id), twitch, broadcast }
  constructor(deps) {
    this.deps = deps;
    this.prediction = null; // { id, matchId, win, lose } predicción abierta por nosotros
    this.predictionStatus = { state: 'idle', error: '' };
    this.testing = false;   // simulación desde el panel: no suma a metas ni escribe en el chat
    const g = deps.gsi;
    g.on('kill', d => this.onKill(d));
    g.on('firstBlood', () => this.alert('dota_firstblood', 0, ''));
    g.on('roshan', d => this.alert('dota_roshan', 0, d.ours ? 'Tu equipo se lleva el Aegis' : 'El equipo rival se lleva el Aegis'));
    g.on('death', () => this.onDeath());
    g.on('matchStart', d => this.onMatchStart(d));
    g.on('matchEnd', d => this.onMatchEnd(d));
    g.on('matchAbort', d => this.cancelPrediction(d.reason));
  }
  get c() { return this.deps.cfg(); }
  get on() { return this.c.enabled; }
  // ¿Hay una partida en marcha? (para pausar las peleas automáticas)
  playing() {
    const s = this.deps.gsi.status;
    return this.on && this.c.pauseFights && s.receiving && s.inMatch && !s.spectating;
  }

  alert(type, amount, message) {
    if (!this.on || !this.c.alerts) return;
    const hero = this.deps.gsi.status.hero || 'Tu héroe';
    try { this.deps.pushAlert({ type, platform: 'dota2', user: hero, amount, message, game: true, test: this.testing }); } catch (e) { console.warn('[dota2]', e.message); }
  }

  onKill(d) {
    if (!this.on) return;
    // Metas de «asesinatos en Dota 2»
    if (!this.testing) for (const goal of this.deps.goals.items) {
      if (goal.source === 'dota_kills') try { this.deps.goals.add(goal.id, d.count || 1, this.deps.gsi.status.hero, false); } catch { /* meta borrada */ }
    }
    if ((d.multi || 1) >= 2) this.alert('dota_kill', Math.min(d.multi, 5), '');
  }

  onDeath() {
    if (!this.on || !this.c.deathThrow) return;
    try { this.deps.fireThrow(this.c.deathThrow); } catch (e) { console.warn('[dota2] lanzamiento:', e.message); }
  }

  onMatchStart() {
    if (this.on && this.c.predictions) this.openPrediction().catch(() => { /* ya avisado en el estado */ });
  }

  onMatchEnd(d) {
    if (!this.on) return;
    const line = `${d.kills}/${d.deaths}/${d.assists} en ${fmtClock(d.clock)}`;
    this.alert('dota_match', d.win ? 1 : 0, line);
    if (this.c.announce && !this.testing) this.deps.reply('twitch', d.win ? `🏆 ¡Victoria en Dota 2 con ${d.hero}! ${line}` : `😵 Derrota en Dota 2 con ${d.hero}. ${line}. ¡La próxima!`);
    if (!d.win && this.c.loseWheel) try { this.deps.wheelSpin(this.c.loseWheel); } catch (e) { console.warn('[dota2] ruleta:', e.message); }
    this.resolvePrediction(d.win).catch(() => { /* ya avisado */ });
  }

  // ---------------- chat ----------------
  onCommand(command, m) {
    const c = this.c;
    if (!c.enabled || !c.chat) return false;
    const s = this.deps.gsi.status, say = t => this.deps.reply(m.platform, `@${m.user} ${t}`);
    const live = s.receiving && s.hero && !s.spectating;
    if (command === c.kdaCommand) {
      say(live ? `⚔️ ${s.hero}: ${s.kills}/${s.deaths}/${s.assists} · ${s.lastHits} últimos golpes · ${s.gpm} GPM` : 'ahora mismo no estoy en una partida de Dota 2.');
      return true;
    }
    if (command === c.heroCommand) {
      say(live ? `🦸 Estoy jugando con ${s.hero} (nivel ${s.level}).` : 'ahora mismo no estoy en una partida de Dota 2.');
      return true;
    }
    if (command === c.scoreCommand) {
      if (!live) { say('ahora mismo no estoy en una partida de Dota 2.'); return true; }
      const mine = s.team === 'dire' ? s.dire : s.radiant, theirs = s.team === 'dire' ? s.radiant : s.dire;
      say(`📊 ${s.team === 'dire' ? 'Dire' : 'Radiant'} (mi equipo) ${mine} – ${theirs} · minuto ${fmtClock(s.clock)}`);
      return true;
    }
    return false;
  }

  // ---------------- predicciones de Twitch ----------------
  setPrediction(state, error = '') {
    this.predictionStatus = { state, error, title: this.prediction ? this.c.predictionTitle : '' };
    this.deps.broadcast({ type: 'dota2Prediction', status: this.predictionStatus });
  }
  canPredict() {
    const a = this.deps.twitch.auth;
    if (!a?.accessToken || !a.userId) return 'Inicia sesión con Twitch (Conexiones → Twitch).';
    if (!a.scopes?.includes('channel:manage:predictions')) return 'Falta el permiso de predicciones: cierra sesión de Twitch y vuelve a entrar.';
    return '';
  }
  async openPrediction(matchId = this.deps.gsi.matchId) {
    const why = this.canPredict();
    if (why) { this.setPrediction('error', why); throw new Error(why); }
    if (this.prediction) await this.cancelPrediction('Partida nueva').catch(() => {});
    const c = this.c;
    try {
      const j = await this.deps.twitch.helix('POST', '/predictions', {
        broadcaster_id: this.deps.twitch.auth.userId, title: c.predictionTitle,
        outcomes: [{ title: 'Sí, gana' }, { title: 'No, pierde' }],
        prediction_window: c.predictionWindowSec
      });
      const p = j.data?.[0];
      if (!p) throw new Error('Twitch no devolvió la predicción.');
      this.prediction = { id: p.id, matchId, win: p.outcomes[0].id, lose: p.outcomes[1].id };
      this.setPrediction('open');
      return this.prediction;
    } catch (e) {
      // 403: el canal no es afiliado/partner; 400: ya hay otra predicción abierta.
      const msg = e.status === 403 ? 'Twitch no deja crear predicciones en este canal (hace falta ser afiliado o partner).' : e.message;
      this.setPrediction('error', msg);
      throw new Error(msg);
    }
  }
  async endPrediction(body, state) {
    const p = this.prediction;
    if (!p) return false;
    this.prediction = null;
    try {
      await this.deps.twitch.helix('PATCH', '/predictions', { broadcaster_id: this.deps.twitch.auth.userId, id: p.id, ...body });
      this.setPrediction(state);
      return true;
    } catch (e) { this.setPrediction('error', e.message); throw e; }
  }
  resolvePrediction(win) {
    const p = this.prediction;
    if (!p) return Promise.resolve(false);
    return this.endPrediction({ status: 'RESOLVED', winning_outcome_id: win ? p.win : p.lose }, win ? 'won' : 'lost');
  }
  cancelPrediction(reason = '') {
    if (!this.prediction) return Promise.resolve(false);
    if (reason) console.log('[dota2] predicción cancelada:', reason);
    return this.endPrediction({ status: 'CANCELED' }, 'canceled');
  }
}
