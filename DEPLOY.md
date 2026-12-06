# Publicar Onda Studio (PNGTuber) en internet gratis

Esta guía sirve para un grupo pequeño (menos de 10 personas) y no tiene costo mensual.

## Dónde publicarla y por qué

La app necesita **un servidor encendido 24/7** por dos motivos:
1. El bot de Discord debe estar conectado todo el tiempo, y para la voz usa UDP.
2. Los overlays de OBS mantienen una conexión WebSocket abierta.

Eso descarta los hostings "serverless" o los que duermen la app (Vercel, Netlify, Render gratis). Una **máquina virtual gratuita** sí sirve:

| Opción | Gratis para siempre | Ventajas | Pegas |
|---|---|---|---|
| **Oracle Cloud "Always Free"** (recomendada) | Sí | Hasta 4 CPU ARM y 24 GB de RAM, 10 TB de tráfico al mes | Pide tarjeta para verificar identidad (no cobra). Puede "reclamar" instancias casi sin uso (ver abajo). |
| Google Cloud e2-micro | Sí | Muy estable | Solo 1 GB de tráfico de salida al mes, que se queda corto si 10 personas transmiten a menudo |

El dominio también es gratis: un subdominio de **DuckDNS** (por ejemplo `mipngtuber.duckdns.org`). El HTTPS lo pone **Caddy** de forma automática.

> **Aviso sobre Oracle:** Oracle puede detener instancias Always Free que pasen 7 días casi sin uso de CPU, red ni memoria. Para evitarlo, pasa la cuenta a "Pay As You Go". Sigue costando $0 mientras no salgas de los recursos Always Free. Crea además una alerta de presupuesto de $1 para estar tranquilo.

---

## Paso 1 — Aplicación de Discord (5 min)

1. Entra en https://discord.com/developers/applications → **New Application**.
2. **Bot** → **Reset Token** → guarda el token (será `DISCORD_BOT_TOKEN`).
3. **OAuth2** → copia **Client ID** y **Client Secret** (con **Reset Secret** si hace falta).
4. **OAuth2 → Redirects** → añade `https://TU-SUBDOMINIO.duckdns.org/auth/callback`.

## Paso 2 — Crear el servidor en Oracle Cloud (15 min)

1. Crea una cuenta en https://www.oracle.com/cloud/free/ y elige una región cercana.
2. **Compute → Instances → Create instance**:
   - Imagen: **Ubuntu 24.04**.
   - Shape: **VM.Standard.A1.Flex** (1 OCPU y 6 GB bastan) o **VM.Standard.E2.1.Micro**. Ambas son "Always Free eligible".
   - Descarga la clave SSH privada.
3. Anota la **IP pública**. Si quieres que no cambie nunca, reserva una IP pública fija (también es gratis).
4. Abre los puertos 80 y 443: **Networking → Virtual Cloud Networks → tu VCN → Security Lists → Default → Add Ingress Rules**:
   - Source `0.0.0.0/0`, protocolo TCP, puerto `80`.
   - Lo mismo con el puerto `443`.

## Paso 3 — Dominio gratis con DuckDNS (2 min)

1. Entra en https://www.duckdns.org con tu cuenta de Google, GitHub, etc.
2. Crea un subdominio (por ejemplo `mipngtuber`) y pon la IP pública del servidor.

## Paso 4 — Preparar el servidor

Conéctate por SSH (desde PowerShell en Windows):

```powershell
ssh -i C:\ruta\a\tu-clave.key ubuntu@TU_IP
```

Ya dentro del servidor (Linux):

```bash
# Abrir puertos también en el firewall interno de Ubuntu (las imágenes de Oracle lo traen cerrado)
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save

# Node.js 24 LTS
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt-get install -y nodejs

# Caddy (HTTPS automático)
sudo apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt-get update && sudo apt-get install -y caddy
```

## Paso 5 — Subir la app

Desde tu PC, en PowerShell (copia todo **menos** `node_modules`, `data`, `data-cloud` y `.env`):

```powershell
cd E:\ClaudeProjects\PNGTuberStudio
tar --exclude=node_modules --exclude=data --exclude=data-cloud --exclude=.env -czf $env:TEMP\pngtuber.tgz .
scp -i C:\ruta\a\tu-clave.key $env:TEMP\pngtuber.tgz ubuntu@TU_IP:/home/ubuntu/
```

En el servidor:

```bash
mkdir -p ~/PNGTuberStudio && tar -xzf ~/pngtuber.tgz -C ~/PNGTuberStudio
cd ~/PNGTuberStudio && npm ci --omit=dev
cp .env.example .env && nano .env      # rellena los valores (ver abajo)
```

Valores mínimos en `.env`:

```
PUBLIC_URL=https://mipngtuber.duckdns.org
DISCORD_CLIENT_ID=...
DISCORD_CLIENT_SECRET=...
DISCORD_BOT_TOKEN=...
SESSION_SECRET=   (genera uno: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
ALLOWED_USERS=    (tu ID de Discord y los de tus amigos, separados por comas)
```

> Para ver un ID de Discord, activa **Ajustes → Avanzado → Modo desarrollador**, haz clic derecho en la persona y elige **Copiar ID de usuario**. Si alguien entra sin estar en la lista, el sitio le muestra su ID para que te lo pase.

## Paso 6 — Encender

```bash
sudo cp deploy/pngtuber.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now pngtuber
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile && sudo nano /etc/caddy/Caddyfile   # pon tu dominio
sudo systemctl reload caddy
```

Abre `https://mipngtuber.duckdns.org` → **Entrar con Discord**. ¡Listo!

**Comandos útiles:**
- Ver los registros: `journalctl -u pngtuber -f`
- Reiniciar tras subir cambios: `sudo systemctl restart pngtuber`

## Copias de seguridad

Todo lo importante está en `~/PNGTuberStudio/data-cloud`: los usuarios y las imágenes. Puedes descargar una copia de vez en cuando desde tu PC:

```powershell
scp -r -i C:\ruta\a\tu-clave.key ubuntu@TU_IP:/home/ubuntu/PNGTuberStudio/data-cloud E:\Backups\pngtuber
```

---

## Probar la versión en internet en tu PC antes de publicar

Crea un `.env` con `SESSION_SECRET` (cualquier texto de más de 24 caracteres) y `DEV_LOGIN=1`. Después:

```powershell
npm run start:cloud
```

Abre http://localhost:7480 y pulsa **"Entrar en modo de pruebas"**. Para probar también Discord, rellena las claves y añade `http://localhost:7480/auth/callback` en los Redirects de Discord.

## Si más adelante quieres abrirlo al público

Lo que habría que cambiar, en orden:
1. Pasar los JSON de `data-cloud/users` a una base de datos (Postgres) y las imágenes a almacenamiento de objetos (Cloudflare R2 / S3).
2. Añadir límites de uso por usuario y revisar las imágenes subidas.
3. Verificar el bot en Discord (obligatorio a partir de 100 servidores) y publicar una política de privacidad.
4. Si hay muchos servidores de Discord, repartir el bot en varios procesos ("sharding").
