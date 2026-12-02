import crypto from 'node:crypto';

// Sesiones con cookie firmada (HMAC) y login con Discord OAuth2, sin dependencias extra.
const API = 'https://discord.com/api/v10';
const SESSION_DAYS = 30;

export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export class Auth {
  constructor({ secret, clientId, clientSecret, publicUrl }) {
    this.secret = secret;
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.publicUrl = publicUrl.replace(/\/$/, '');
    this.secure = this.publicUrl.startsWith('https://');
    this.redirectUri = `${this.publicUrl}/auth/callback`;
  }

  sign(value) {
    return crypto.createHmac('sha256', this.secret).update(value).digest('base64url');
  }

  cookie(name, value, maxAgeSec) {
    return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${this.secure ? '; Secure' : ''}`;
  }

  // Devuelve el id de usuario de la cookie de sesión, o null.
  userIdFrom(req) {
    const raw = parseCookies(req.headers.cookie).sid;
    if (!raw) return null;
    const [id, exp, sig] = raw.split('.');
    if (!id || !exp || !sig) return null;
    const expected = this.sign(`${id}.${exp}`);
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    if (Number(exp) < Date.now()) return null;
    return id;
  }

  sessionCookie(userId) {
    const exp = Date.now() + SESSION_DAYS * 864e5;
    return this.cookie('sid', `${userId}.${exp}.${this.sign(`${userId}.${exp}`)}`, SESSION_DAYS * 86400);
  }

  clearCookie() { return this.cookie('sid', '', 0); }

  loginRedirect(res) {
    const state = crypto.randomBytes(16).toString('base64url');
    res.setHeader('Set-Cookie', this.cookie('oauth_state', state, 600));
    const p = new URLSearchParams({ client_id: this.clientId, redirect_uri: this.redirectUri, response_type: 'code', scope: 'identify guilds', state, prompt: 'none' });
    res.redirect(`https://discord.com/oauth2/authorize?${p}`);
  }

  // Intercambia el código de Discord por los datos del usuario y sus servidores.
  async handleCallback(req) {
    const { code, state } = req.query;
    const expected = parseCookies(req.headers.cookie).oauth_state;
    if (!code || !state || state !== expected) throw new Error('El inicio de sesión caducó o no es válido. Vuelve a intentarlo.');
    const tokenRes = await fetch(`${API}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: this.clientId, client_secret: this.clientSecret, grant_type: 'authorization_code', code, redirect_uri: this.redirectUri })
    });
    if (!tokenRes.ok) throw new Error('Discord rechazó el inicio de sesión.');
    const { access_token } = await tokenRes.json();
    const headers = { Authorization: `Bearer ${access_token}` };
    const [me, guilds] = await Promise.all([
      fetch(`${API}/users/@me`, { headers }).then(r => r.json()),
      fetch(`${API}/users/@me/guilds`, { headers }).then(r => (r.ok ? r.json() : []))
    ]);
    if (!me?.id) throw new Error('No se pudo leer tu usuario de Discord.');
    return {
      id: me.id,
      username: me.username,
      globalName: me.global_name,
      avatar: me.avatar ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=128` : '',
      guildIds: Array.isArray(guilds) ? guilds.map(g => g.id) : []
    };
  }
}
