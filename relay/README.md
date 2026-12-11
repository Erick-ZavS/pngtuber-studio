# Receptor de Kick para Onda Studio (Cloudflare Workers, gratis)

Kick solo envía **seguidores, KICKs y canjes de recompensas** a una dirección pública de internet (webhooks).
Este receptor es esa dirección: un pequeño servicio en Cloudflare que recibe los avisos de Kick, comprueba
que de verdad vienen de Kick y se los pasa a la app Onda Studio de cada streamer mientras la tiene abierta.

- **Lo instala una sola persona** (por ejemplo tú). Tus amigos solo pegan la URL y la clave en su app.
- **Coste: 0.** El plan gratuito de Cloudflare no pide tarjeta y da 100 000 peticiones al día; un grupo pequeño usa una mínima parte.
- **No guarda nada**: si la app de alguien está cerrada, el aviso se descarta.

```
Kick ──webhook──▶ Receptor (Cloudflare) ──WebSocket──▶ Onda Studio en el PC de cada streamer ──▶ OBS
```

También aloja la **pantalla de moderadores**: los moderadores abren su enlace privado (`https://<receptor>/mod#…`)
y lo que escriben o colocan llega a la app del streamer por este mismo receptor. El receptor solo reenvía
mensajes (no guarda nada); la app de cada streamer comprueba el enlace de cada moderador. Para esta función
basta con `RELAY_KEY`; las credenciales de Kick solo hacen falta para los webhooks de Kick.

## Qué necesitas

- Una cuenta de **Kick** con la verificación en dos pasos (2FA) activada.
- Una cuenta gratuita de **Cloudflare**: <https://dash.cloudflare.com/sign-up>.
- Node.js (el mismo que usa Onda Studio).

## Paso 1 — Crear la app de Kick

1. Entra en <https://kick.com/settings/developer> y pulsa **Create App**.
2. Nombre: el que quieras (p. ej. `Onda Studio de TuNombre`).
3. **Redirect URL**: `http://localhost:7474/api/kick/callback` (para «Iniciar sesión con Kick» en la app). Si alguien usa la app en otro puerto, añade también esa dirección con su puerto.
4. Permisos (scopes): marca **Subscribe to events** (`events:subscribe`) y, para cambiar el título y la categoría y responder en el chat, **Read user information**, **Read channel information**, **Update channel information** y **Write to Chat feed** (`user:read`, `channel:read`, `channel:write`, `chat:write`).
5. Guarda. Copia el **Client ID** y el **Client Secret**. El secreto **no lo pegues en ningún chat** ni lo subas a GitHub.

Dejaremos los webhooks para el paso 4, cuando ya tengas la URL del receptor.

## Paso 2 — Instalar y entrar en Cloudflare

En una terminal, dentro de esta carpeta (`relay`):

```powershell
npm install
npx wrangler login
```

Se abrirá el navegador para que autorices a Wrangler (la herramienta oficial de Cloudflare) en tu cuenta.

## Paso 3 — Guardar los secretos y publicar

Cada comando te pedirá el valor (se escribe oculto y se guarda cifrado en Cloudflare, no en tu PC):

```powershell
npx wrangler secret put KICK_CLIENT_ID
```
```powershell
npx wrangler secret put KICK_CLIENT_SECRET
```
```powershell
npx wrangler secret put RELAY_KEY
```

`RELAY_KEY` es una contraseña que inventas tú (larga, por ejemplo 30 caracteres al azar). Es la que darás a tus amigos para que puedan usar el receptor.

Después publica:

```powershell
npx wrangler deploy
```

Al terminar verás una URL como `https://onda-relay.tunombre.workers.dev`. Ábrela en el navegador: debe mostrar `"configured": true`.

> La primera vez Cloudflare puede pedirte elegir un subdominio `workers.dev`: elige cualquiera.

## Paso 4 — Activar los webhooks en Kick

1. Vuelve a <https://kick.com/settings/developer>, edita tu app.
2. Activa **Enable Webhooks**.
3. **Webhook URL**: tu URL del receptor + `/kick/webhook`, por ejemplo
   `https://onda-relay.tunombre.workers.dev/kick/webhook`
4. Guarda.

## Paso 5 — Conectar Onda Studio

En la app: **Conexiones → Kick**:

1. Sección «Seguidores y KICKs»: pega la URL del receptor (sin `/kick/webhook`) y la clave `RELAY_KEY` → **Guardar**.
2. Escribe tu canal y pulsa **Conectar**. Debe decir «Conectado al receptor … Eventos: 6 de 6».

Para probar: pide a alguien que siga tu canal de Kick. La alerta de «Seguidor» debería salir en OBS.

Tus amigos hacen solo el paso 5 con **la misma URL y clave** (cada uno con su canal). No necesitan cuenta de Cloudflare ni app de Kick.

### Iniciar sesión con Kick (título, categoría y chat)

En **Conexiones → Kick → Tu cuenta de Kick** pulsa **Iniciar sesión con Kick**. Se abre Kick, autorizas y vuelves a la app. El receptor solo cambia el código de Kick por el token de esa persona (necesita el Client Secret, que vive aquí) y no guarda nada. Cada uno inicia sesión con su propia cuenta.

## Problemas comunes

| Mensaje | Qué hacer |
|---|---|
| «Clave incorrecta» | La clave de la app no coincide con `RELAY_KEY`. Vuelve a escribirla. |
| «Kick rechazó las credenciales de la app» | Repite `wrangler secret put KICK_CLIENT_ID` / `KICK_CLIENT_SECRET` y `wrangler deploy`. |
| «Kick no permitió: …» | Revisa que la app de Kick tenga los webhooks activados y el permiso `events:subscribe`. |
| «Dirección de retorno inválida» o Kick dice que la Redirect URL no coincide | Añade `http://localhost:7474/api/kick/callback` en la app de Kick (paso 1) y vuelve a intentarlo. |
| «El receptor está desactualizado» al iniciar sesión con Kick | Publica la versión nueva: `npx wrangler deploy`. |
| Conecta pero no llegan alertas | Comprueba la Webhook URL del paso 4 (debe terminar en `/kick/webhook`). En el panel de Cloudflare → Workers → onda-relay → Logs verás si llegan avisos. |

Si Kick ve que el receptor falla durante más de un día, cancela las suscripciones. Al volver a conectar la app, el receptor las crea de nuevo automáticamente.

## Actualizar el receptor

Cuando descargues una versión nueva de Onda Studio, entra en esta carpeta y ejecuta `npx wrangler deploy` otra vez. Los secretos se conservan. (La versión 2.4 añade la sala de moderadores y la 2.13 el inicio de sesión con Kick: hay que publicarlas para usarlas.)
