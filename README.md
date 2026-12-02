# PNGTuber Studio

App local para hacer un PNGTuber que reacciona a tu voz o a la de cualquier persona de un canal de voz de Discord, y que se muestra en OBS.

## Requisitos

- [Node.js](https://nodejs.org) 22.12 o superior (la versión LTS sirve).
- Un navegador moderno (Chrome, Edge o Firefox) y OBS Studio 28 o superior.

## Instalación

1. Descarga el proyecto: botón verde **Code → Download ZIP** en GitHub (y descomprímelo), o con git:
   ```
   git clone <URL-de-este-repositorio>
   ```
2. **Windows:** doble clic en **`Iniciar PNGTuber Studio.bat`**. La primera vez instala lo necesario y luego abre el panel en `http://localhost:7474`.
3. **macOS / Linux / terminal:** `npm install` y después `npm start`. Abre `http://localhost:7474`.

> Deja abierta la pestaña del panel: ahí se analiza el micrófono. Puede estar minimizada o detrás de otras ventanas.

## Versión en internet

`server-cloud.js` es la versión para varias personas: cada una entra con su cuenta de Discord, hay un bot compartido y cada usuario tiene URLs privadas para OBS. Cómo publicarla gratis: **[DEPLOY.md](DEPLOY.md)**.

## Qué incluye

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
- Imágenes de reposo, hablando, ojos cerrados (para parpadear) y silenciado. Funcionan PNG, GIF animado y WEBP.
- Cada avatar reacciona a **tu micrófono** o a **un usuario de Discord**.
- **Expresiones**: caras alternativas que se activan con una tecla o por URL (Stream Deck, Touch Portal…).
- Vista previa en vivo y botón “Mantén para probar”.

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

Opciones del grupo: `size`, `gap`, `names=0`, `align=left|right`, `vertical=1`, `unmapped=0`, `onlySpeaking=1`, `me=<id>` y `accent=%23hex`.

## Dónde se guardan las cosas

- Configuración: `data/config.json`. El token del bot se guarda aquí, así que **no compartas este archivo**.
- Imágenes subidas: `data/uploads/`.
- El servidor solo escucha en `127.0.0.1`, así que nadie de tu red puede acceder.
