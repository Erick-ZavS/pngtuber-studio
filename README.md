# Onda Studio

Herramientas para tu stream en OBS, todo en tu PC:

- **PNGTuber**: avatares que reaccionan a tu voz o a la de cualquier persona de un canal de voz de Discord.
- **Alertas**: seguidores, suscripciones, regalos, bits, raids y canjes de **Twitch** y **Kick**, en un lienzo de 1920×1080 donde cada alerta tiene su propio lugar.

> Antes se llamaba *PNGTuber Studio*. Tus avatares y escenas siguen funcionando igual al actualizar.

## Requisitos

- [Node.js](https://nodejs.org) 22.12 o superior (la versión LTS sirve).
- Un navegador moderno (Chrome, Edge o Firefox) y OBS Studio 28 o superior.

## Instalación

1. Descarga el proyecto: botón verde **Code → Download ZIP** en GitHub (y descomprímelo), o con git:
   ```
   git clone <URL-de-este-repositorio>
   ```
2. **Windows:** doble clic en **`Iniciar Onda Studio.bat`**. La primera vez instala lo necesario y luego abre el panel en `http://localhost:7474`.
3. **macOS / Linux / terminal:** `npm install` y después `npm start`. Abre `http://localhost:7474`.

> Deja abierta la pestaña del panel: ahí se analiza el micrófono. Puede estar minimizada o detrás de otras ventanas.

## Actualizar

El panel avisa con **⬆ Nueva versión** (arriba) cuando hay una versión nueva en GitHub. Para actualizar:
- Si usaste git: `git pull` y vuelve a abrir la app.
- Si descargaste el ZIP: descarga el nuevo y copia dentro tu carpeta `data/` (ahí están tus avatares y ajustes).

## Versión en internet

`server-cloud.js` es la versión para varias personas: cada una entra con su cuenta de Discord, hay un bot compartido y cada usuario tiene URLs privadas para OBS. Cómo publicarla gratis: **[DEPLOY.md](DEPLOY.md)**. Las alertas de Twitch/Kick solo están en la versión local.

## Qué incluye — PNGTuber

**Personajes de ejemplo**
- La primera vez que se abre la app aparecen **Michi** (un gato, reacciona a tu micrófono) y **Boo** (un fantasma, para un usuario de Discord). Ambos tienen todas sus imágenes: reposo, hablando, parpadeo y silenciado.
- Puedes volver a añadirlos cuando quieras desde “Personajes de ejemplo”, en la barra lateral. Las imágenes están en `public/samples/`.

**Escenas**
- Junta tu avatar y los de tus amigos de Discord en el **mismo lienzo** (1920×1080, vertical o cuadrado).
- Arrástralos libremente, cambia su tamaño con el círculo de la esquina y ajusta giro, opacidad, volteo y orden de capas.
- Se ajustan al centro y a los bordes, y con las flechas los mueves píxel a píxel.
- Opción para ocultar a una persona de Discord cuando no está en el canal de voz.
- En OBS basta **una sola fuente Navegador**: `/overlay.html?scene=<id>`.

**Avatares**
- Imágenes de reposo, hablando, ojos cerrados (para parpadear), **gritando** y silenciado. Funcionan PNG, GIF animado y WEBP.
- Cada avatar reacciona a **tu micrófono** o a **un usuario de Discord**.
- **Expresiones**: caras alternativas que se activan con una tecla o por URL (Stream Deck, Touch Portal…).
- Gesto **Gritando**: cuando hablas muy fuerte cambia a la imagen «Gritando», con zoom, temblor y brillo extra. El umbral de grito es la línea roja del medidor del micrófono.
- Vista previa en vivo y botones “Mantén para probar” y “Grito”.

**Efectos** (todos se pueden ajustar y combinar)
- Resplandor suave con color configurable, y se ilumina al hablar
- Oscurecer en silencio
- Rebote con física de muelle que sigue las sílabas, más estirar/aplastar
- Balanceo suave, respiración en reposo, zoom al hablar y temblor
- Parpadeo natural (con doble parpadeo de vez en cuando)
- Fundido entre imágenes
- Ajustes rápidos: Suave, Saltarín, Brillante, Energético y Mínimo

**Micrófono**
- Elegir dispositivo, umbral (se puede arrastrar sobre el medidor), tiempo de retención, ganancia y supresión de ruido
- Filtro de graves y análisis en el hilo de audio, para que siga funcionando con la pestaña en segundo plano
- Silenciar el avatar con **M**

**Discord**
- Un bot entra al canal de voz silenciado y detecta quién habla. Usa la API oficial de bots.
- Lista en vivo de las personas del canal, con un botón para **crear un avatar** a partir de su foto.
- Overlay de **grupo**: muestra a todos los del canal. Quien no tiene avatar propio aparece con su foto de perfil y un brillo al hablar.

**OBS**
- Opción A: fuente **Navegador** con la URL del avatar. El fondo es transparente.
- Opción B: conexión con **obs-websocket** (OBS 28 o posterior), que crea las fuentes en la escena y las recarga por ti.

## Qué incluye — Alertas

- Lienzo de **1920×1080**: arrastra cada tipo de alerta al lugar donde quieres que aparezca y cambia su tamaño (o usa las posiciones rápidas).
- **Variantes por cantidad**: cada alerta puede cambiar según el monto. Por ejemplo, de 1 a 99 KICKs un aviso pequeño que entra desde la derecha con una moneda girando; desde 1000, una explosión en el centro que llena la pantalla de confeti y monedas.
- Bits / KICKs incluye 6 niveles: aviso pequeño (1+), tarjeta con monedas (100+) y, sin cuadro, solo GIF, letras y efectos: explosión (1000+), **Tormenta dorada** (2000+), **Supernova** con tres explosiones, rayos de luz y temblor (5000+) y **Legendario** con espirales de arcoíris y oleadas de explosiones (10000+).
- Temas elegantes (**Cristal**, **Banda compacta**, **Neón**, **Mínimo**, **Clásico**), fuentes de Google Fonts, dos colores por alerta, brillo que cruza la tarjeta y barra de tiempo.
- Animaciones suaves de entrada y salida (desde la derecha/izquierda, subir, desenfoque, zoom…), texto que aparece línea a línea o letra a letra e iconos animados incluidos (corazón que late, moneda que gira, regalo que se agita, cohete…).
- Efectos de pantalla completa: destellos, confeti, lluvia de monedas, corazones, fuegos artificiales y explosión, con intensidad ajustable.
- **GIF en todas las alertas** (también PNG, WebP animado y vídeo WebM/MP4 con transparencia). El GIF empieza desde el primer fotograma en cada alerta.
- Efectos de sonido llamativos incluidos (épico, ta-dá, caja registradora, cascada de monedas, subir de nivel, magia, campanas, bocina, explosión, cohete) y **música propia** que suena mientras dura la alerta, con fundido de entrada y salida.
- Por cada variante: texto con variables (`{user}`, `{amount}`, `{message}`, `{reward}`…), posición, tamaño, sonido incluido o propio (MP3/OGG/WAV), volumen y duración. Por alerta: mínimo para ignorar montos pequeños.
- Cola de alertas con pausa, saltar e historial con «Repetir».
- En OBS: una fuente **Navegador** de 1920×1080 con `/alerts.html` (o el botón «Añadir a OBS»). Con `?types=follow,sub` puedes repartir alertas en varias fuentes.

| Alerta | Twitch | Kick |
|---|---|---|
| Seguidor | ✅ | ✅ con el receptor |
| Suscripción / resuscripción | ✅ | ✅ |
| Subs regaladas | ✅ | ✅ |
| Bits / KICKs | ✅ | ✅ con el receptor |
| Raid / Host | ✅ | ✅ |
| Puntos de canal | ✅ | ✅ con el receptor |

**Conectar Twitch**: crea una app de tipo **Público** (no «Confidencial»: con ese tipo la sesión caduca a las pocas horas) en [dev.twitch.tv/console/apps](https://dev.twitch.tv/console/apps) (URL de redirección `http://localhost`), pega su *Client ID* en Conexiones → Twitch y pulsa «Iniciar sesión con Twitch». Te dará un código para autorizar en twitch.tv/activate. No hace falta ningún secreto.

**Conectar Kick**: escribe el nombre de tu canal en Conexiones → Kick. Sin nada más llegan subs, regalos y hosts por el canal en tiempo real de la web de Kick (no oficial).

**Seguidores, KICKs y canjes de Kick**: Kick solo los envía a una dirección pública. Para eso está el **receptor gratuito en Cloudflare** de la carpeta [`relay/`](relay/README.md): lo instala una persona y sus amigos solo pegan la URL y la clave.

## Crear el bot de Discord

1. Entra en https://discord.com/developers/applications → **New Application**.
2. En **Bot**, pulsa **Reset Token** y copia el token.
3. En la pestaña Discord del panel, pega el token → **Conectar** y abre el enlace de invitación que aparece.
4. Elige servidor y canal de voz → **Entrar al canal**.

## URLs útiles

| Para qué | URL |
|---|---|
| Escena con varios avatares | `/overlay.html?scene=<id>` |
| Un avatar | `/overlay.html?avatar=<id>` |
| Varios avatares en fila | `/overlay.html?avatars=<id>,<id>` |
| Grupo de Discord | `/overlay.html?group=discord&size=180&names=1` |
| Cambiar expresión | `/api/trigger/expression/<avatarId>/<expresionId o none>` |
| Silenciar | `/api/trigger/mute/toggle` (o `on`, `off`) |
| Alertas | `/alerts.html` (opcional `?types=follow,sub`, `?mute=1`) |
| Controlar alertas | `/api/trigger/alerts/skip` (o `pause`, `resume`, `toggle`, `clear`) |

Opciones del grupo: `size`, `gap`, `names=0`, `align=left|right`, `vertical=1`, `unmapped=0`, `onlySpeaking=1`, `me=<id>` y `accent=%23hex`.

## Dónde se guardan las cosas

- Configuración: `data/config.json`. El token del bot y la sesión de Twitch se guardan aquí, así que **no compartas este archivo**.
- Imágenes y sonidos subidos: `data/uploads/`.
- El servidor solo escucha en `127.0.0.1`, así que nadie de tu red puede acceder.
