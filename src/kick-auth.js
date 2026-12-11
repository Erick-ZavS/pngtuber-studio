import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';

// Inicio de sesión del streamer con Kick (API oficial, OAuth 2.1 con PKCE).
//  - Kick devuelve el código a http://localhost:<puerto>/api/kick/callback.
//  - El código y la renovación del token pasan por el receptor (relay/), que es quien tiene el
//    Client Secret de la app de Kick: así ese secreto no viaja dentro de Onda Studio.
//  - Con la sesión se puede cambiar el título y la categoría y escribir en el chat de Kick.
const API = 'https://api.kick.com/public/v1';
const AUTHORIZE = 'https://id.kick.com/oauth/authorize';
export const KICK_SCOPES = ['user:read', 'channel:read', 'channel:write', 'chat:write'];
const b64url = buf => Buffer.from(buf).toString('base64url');

export class KickAuth extends EventEmitter {
  // deps: { relay: () => ({ url, key }), redirectUri }
  constructor(deps) {
    super();
    this.deps = deps;
    this.auth = null;     // { accessToken, refreshToken, expiresAt, scopes, userId, slug, name }
    this.pending = null;  // { state, verifier, at }
    this.refreshing = null;
  }

  get login() { return this.auth?.slug || ''; }
  has(scope) { return !!this.auth?.scopes?.includes(scope); }
  publicStatus() {
    return { login: this.auth?.slug || '', name: this.auth?.name || '', canChat: this.has('chat:write'), canEdit: this.has('channel:write') };
  }

  async relayCall(body) {
    const { url, key } = this.deps.relay();
    if (!url || !key) throw new Error('Para iniciar sesión con Kick primero guarda la URL y la clave del receptor (Conexiones → Kick).');
    let r;
    try {
      r = await fetch(`${url}/kick/oauth`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, ...body }), signal: AbortSignal.timeout(15000) });
    } catch { throw new Error('No se pudo contactar con el receptor.'); }
    const j = await r.json().catch(() => ({}));
    if (r.status === 404) throw new Error('El receptor está desactualizado: vuelve a publicarlo (cd relay; npx wrangler deploy).');
    if (!r.ok) throw new Error(j.error || `El receptor respondió ${r.status}.`);
    return j;
  }

  // Devuelve la URL de Kick a la que hay que mandar al streamer.
  async start() {
    const { clientId } = await this.relayCall({ grant: 'config' });
    const verifier = b64url(crypto.randomBytes(32));
    const state = b64url(crypto.randomBytes(16));
    this.pending = { state, verifier, at: Date.now() };
    const q = new URLSearchParams({
      response_type: 'code', client_id: clientId, redirect_uri: this.deps.redirectUri, scope: KICK_SCOPES.join(' '), state,
      code_challenge: b64url(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256'
    });
    return `${AUTHORIZE}?${q}`;
  }

  async finish({ code, state, error }) {
    const p = this.pending;
    if (error) throw new Error(error === 'access_denied' ? 'Cancelaste el inicio de sesión.' : `Kick respondió: ${error}`);
    if (!p || !state || state !== p.state || Date.now() - p.at > 15 * 60000) throw new Error('Este enlace ya no es válido: vuelve a pulsar «Iniciar sesión con Kick» en el panel.');
    this.pending = null;
    const j = await this.relayCall({ grant: 'code', code: String(code || ''), code_verifier: p.verifier, redirect_uri: this.deps.redirectUri });
    await this.useTokens(j);
    return this.auth;
  }

  async useTokens(j) {
    const prev = this.auth;
    this.auth = {
      accessToken: j.access_token,
      refreshToken: j.refresh_token || prev?.refreshToken || '',
      expiresAt: Date.now() + (Number(j.expires_in) || 3600) * 1000,
      scopes: String(j.scope || '').split(/[\s+]+/).filter(Boolean),
      userId: prev?.userId || 0, slug: prev?.slug || '', name: prev?.name || ''
    };
    if (!this.auth.scopes.length && prev?.scopes) this.auth.scopes = prev.scopes;
    if (!this.auth.userId) {
      try {
        const ch = await this.channel();
        this.auth.userId = ch.broadcaster_user_id;
        this.auth.slug = ch.slug || '';
      } catch (e) { this.auth = prev; throw e; } // sin canal no hay sesión a medias
      try { this.auth.name = (await this.api('GET', '/users')).data?.[0]?.name || this.auth.slug; } catch { this.auth.name = this.auth.slug; }
    }
    this.emit('tokens', { ...this.auth });
  }

  restore(auth) {
    this.auth = auth?.accessToken ? { ...auth } : null;
    this.emit('status', this.publicStatus());
  }

  async refresh() {
    if (this.refreshing) return this.refreshing;
    this.refreshing = (async () => {
      if (!this.auth?.refreshToken) throw new Error('La sesión de Kick caducó: vuelve a iniciar sesión (Conexiones → Kick).');
      try {
        await this.useTokens(await this.relayCall({ grant: 'refresh', refresh_token: this.auth.refreshToken }));
      } catch (e) {
        if (/invalid|expired|revoked|grant/i.test(e.message)) {
          this.auth = null;
          this.emit('tokens', null);
          throw new Error('La sesión de Kick caducó: vuelve a iniciar sesión (Conexiones → Kick).');
        }
        throw e;
      }
    })().finally(() => { this.refreshing = null; });
    return this.refreshing;
  }

  async api(method, path, body, retried = false) {
    if (!this.auth) throw new Error('Inicia sesión con Kick (Conexiones → Kick).');
    if (Date.now() > this.auth.expiresAt - 120000) await this.refresh();
    const r = await fetch(path.startsWith('https://') ? path : API + path, {
      method,
      headers: { Authorization: `Bearer ${this.auth.accessToken}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000)
    });
    if (r.status === 401 && !retried && this.auth.userId) { await this.refresh(); return this.api(method, path, body, true); }
    if (r.status === 204) return {};
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = r.status === 403 ? 'Kick no dio permiso: cierra la sesión de Kick y vuelve a entrar.' : `Kick ${r.status}: ${j.message || 'error'}`;
      throw Object.assign(new Error(msg), { status: r.status });
    }
    return j;
  }

  // Canal propio: { broadcaster_user_id, slug, stream_title, category: { id, name, thumbnail }, stream: { custom_tags } }
  async channel() {
    const ch = (await this.api('GET', '/channels')).data?.[0];
    if (!ch) throw new Error('Kick no devolvió tu canal.');
    return ch;
  }

  async updateChannel({ title, categoryId, tags }) {
    if (!this.has('channel:write')) throw new Error('Falta el permiso para cambiar el título en Kick: cierra la sesión de Kick y vuelve a entrar.');
    const body = {};
    if (title) body.stream_title = title;
    if (categoryId) body.category_id = Number(categoryId);
    if (tags) body.custom_tags = tags.slice(0, 10);
    if (Object.keys(body).length) await this.api('PATCH', '/channels', body);
  }

  async searchCategories(q) {
    const query = String(q || '').trim().slice(0, 80);
    if (query.length < 2) return [];
    let list = [];
    try {
      list = (await this.api('GET', `/categories?q=${encodeURIComponent(query)}`)).data || [];
    } catch (e) {
      if (query.length < 3) throw e;
      list = (await this.api('GET', `https://api.kick.com/public/v2/categories?limit=12&name=${encodeURIComponent(query)}`)).data || [];
    }
    return list.slice(0, 12).map(c => ({ id: String(c.id), name: c.name, art: c.thumbnail || '' }));
  }

  // Escribe en el chat del propio canal como el streamer. Devuelve false si no hay permiso.
  async say(text) {
    if (!this.has('chat:write') || !this.auth?.userId) return false;
    const content = [...String(text || '')].slice(0, 490).join('');
    if (!content.trim()) return false;
    await this.api('POST', '/chat', { type: 'user', broadcaster_user_id: this.auth.userId, content });
    return true;
  }

  async logout() {
    this.auth = null;
    this.pending = null;
    this.emit('tokens', null);
  }
}
