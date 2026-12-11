import { ButtonDeck } from './deck.js';

// Botonera: botones que hacen algo en OBS (escenas, fuentes, filtros y audios).
export function register({ app, wrap, obs, broadcast, settings, helpers }) {
  const deck = new ButtonDeck({ obs, cfg: settings.get, broadcast });

  app.get('/api/buttons/obs', wrap(() => deck.layout()));
  app.get('/api/buttons/state', wrap(() => deck.state()));
  app.put('/api/buttons', wrap(req => {
    if (!helpers.isObj(req.body)) throw new Error('Datos inválidos.');
    const saved = settings.set(req.body);
    deck.refreshSoon();
    return saved;
  }));
  app.post('/api/buttons/:id/press', wrap(req => deck.press(req.params.id)));
  // Stream Deck, macros…: GET /api/trigger/button/<id>
  app.get('/api/trigger/button/:id', wrap(req => deck.press(req.params.id)));

  return {
    snapshot: () => ({ buttonsState: deck.state() })
  };
}
