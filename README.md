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

Cuando hay una versión nueva en GitHub aparece **⬆ Nueva versión** arriba en el panel (también puedes hacer clic en el número de versión para buscar). Pulsa **Actualizar ahora**: la app descarga la versión nueva, instala lo necesario y se reinicia sola.
- Si la carpeta es un clon de git, usa `git pull`. Si la descargaste como ZIP, baja el ZIP nuevo y copia los archivos encima.
- Nunca se tocan tus datos (avatares, alertas, ajustes, imágenes y sesiones) ni el archivo `Iniciar Onda Studio.bat`.
- **Desde la 2.7 tus datos se guardan fuera de la carpeta de la app**, en `%APPDATA%\Onda Studio` (botón «Abrir carpeta de datos» en la ventana de actualizar). Así puedes descomprimir una versión nueva en otra carpeta o borrar la vieja sin perder nada.
- **Si vienes de una versión anterior a la 2.3** (sin el botón «Actualizar ahora»): descomprime la versión nueva **en la misma carpeta que la vieja** (por ejemplo, las dos en Descargas). Al abrirla por primera vez copia sola los datos de la versión anterior. Si la pusiste en otro sitio, copia la carpeta `data` de la versión vieja dentro de la nueva antes de abrirla.

## Versión en internet

`server-cloud.js` es la versión para varias personas: cada una entra con su cuenta de Discord, hay un bot compartido y cada usuario tiene URLs privadas para OBS. Cómo publicarla gratis: **[DEPLOY.md](DEPLOY.md)**. Las alertas de Twitch/Kick solo están en la versión local.

## Qué incluye — PNGTuber

**Personajes de ejemplo**
- La primera vez que se abre la app aparecen **Michi** (un gato, reacciona a tu micrófono) y **Boo** (un fantasma, para un usuario de Discord). Ambos tienen todas sus imágenes: reposo, hablando, parpadeo y silenciado.
- **Lorito** es una mascota de ejemplo: habla con la voz del chat (ver «Voz del chat y mascota» en la sección Chat).
- Puedes volver a añadirlos cuando quieras desde “Personajes de ejemplo”, en la barra lateral. Las imágenes están en `public/samples/`.

**Subir un paquete de imágenes**
- Botón **📦 Subir paquete de imágenes** (o arrastra los archivos encima): elige varias imágenes, un `.zip` o una carpeta y el avatar se arma solo.
- Se detecta por el nombre del archivo, en español o inglés: `callado`/`idle`, `hablando`/`talking`, `parpadeo`/`blink` (`hablando_parpadeo.png` para hablar con los ojos cerrados), `grito`/`shout`, `silencio`/`mute`.
- Los demás nombres se convierten en expresiones: `feliz.png` y `feliz_hablando.png` crean la expresión «feliz».
- Cada subcarpeta de un `.zip` crea un avatar distinto. El nombre se toma de la carpeta, del `.zip` o de lo que tengan en común los archivos (`Michi_callado.png` → «Michi»).

**Escenas**
- Junta tu avatar y los de tus amigos de Discord en el **mismo lienzo** (1920×1080, vertical o cuadrado).
- Arrástralos libremente, cambia su tamaño con el círculo de la esquina y ajusta giro, opacidad, volteo y orden de capas.
- **Plantillas de escena**: fila abajo, principal + invitados, esquinas, a los lados, centro o cuadrícula. Colocan a todos de una vez.
- Por avatar: **posición** en una cuadrícula de 9 puntos (esquinas, lados, centro) y **tamaño** pequeño, mediano, grande o máximo. Las coordenadas exactas siguen disponibles si las necesitas.
- Se ajustan al centro y a los bordes, y con las flechas los mueves píxel a píxel.
- Opción para ocultar a una persona de Discord cuando no está en el canal de voz.
- En OBS basta **una sola fuente Navegador**: `/overlay.html?scene=<id>`.

**Avatares**
- Imágenes de reposo, hablando, ojos cerrados (para parpadear), **gritando**, **cantando** y silenciado. Funcionan PNG, GIF animado y WEBP.
- Cada avatar reacciona a **tu micrófono** o a **un usuario de Discord**.
- **Expresiones**: caras alternativas que se activan con una tecla o por URL (Stream Deck, Touch Portal…).
- Gesto **Gritando**: cuando hablas muy fuerte cambia a la imagen «Gritando», con zoom, temblor y brillo extra. El umbral de grito es la línea roja del medidor del micrófono.
- Gesto **Cantando**: mientras suena una canción del bot de música, el avatar usa la imagen «Cantando» (y «Cantando hablando» si hablas encima, opcional), se balancea al ritmo y le salen notas musicales. El brillo, los rebotes y el gesto de gritar siguen funcionando igual. Se ajusta en los efectos de cada avatar (ritmo, balanceo, saltito, notas) y se prueba con el botón «🎵 Cantar».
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
- **Grito en Discord**: la app mide el volumen de cada persona del canal y, si habla fuerte, su avatar pasa a la imagen de **grito**, igual que con el micrófono. El umbral y el tiempo mínimo se ajustan en Conexiones → Discord, con una barra de volumen en vivo para cada persona.

**Puntos de canal** (Interacción → Puntos de canal, fuente `/fx.html` de 1920×1080 con «Controlar audio mediante OBS»)
- Recompensas que al canjearse **suenan** (sonidos incluidos o tu MP3), muestran una **imagen, GIF o video**, un texto (`{user}`, `{reward}`, `{message}`), un **efecto** (confeti, fuegos artificiales, corazones, explosión…) y una **lluvia de emotes** (los del mensaje, los del chat o tus imágenes).
- Se reconocen por el **nombre** de la recompensa en Twitch y Kick. En Twitch se pueden **crear, actualizar y quitar desde el panel** con su precio, color, descripción y espera (canales afiliados o partner; hay que volver a iniciar sesión de Twitch después de la versión 2.14). En Kick se crean a mano con el mismo nombre.
- Los canjes salen de uno en uno, con espera entre usos y botón de prueba. Stream Deck: `/api/trigger/reward/<id>?user=Nombre`.

**Lanzamientos al avatar** (pestaña PNGTuber → Lanzamientos)
- **Avatar automático**: por defecto los golpes van al avatar que está **al aire en OBS** (el más grande de la escena que se ve). Si cambias de escena o de avatar, los lanzamientos lo siguen solos. También puedes fijar uno a mano.
- Los espectadores **canjean puntos del canal** (Twitch o Kick) y le lanzan cosas al avatar: pasteles, tomates, huevos, pelotas, zapatos, corazones, estrellas, flores, chanclas, pescados, almohadas, globos de agua, monedas, bolas de nieve, pizzas, pollos de goma, rosas, slime… o una **imagen propia**.
- Vienen 18 lanzamientos listos para usar (Pastelazo, Chanclazo, Pescadazo, Guerra de almohadas, Globo de agua, Lluvia de dinero, Bola de nieve, Pizzazo, Pollo de goma, Lluvia de rosas, Slimazo…). Si ya tenías lanzamientos guardados, los nuevos se añaden una vez a tu lista.
- El objeto entra volando en arco desde un borde (girando y con estela), golpea al avatar y **se aplasta dejando una mancha**, **se queda pegado** o **rebota y cae**. Las manchas se quedan unos segundos y escurren.
- **Reacción del avatar**: retroceso, temblor, aplastado o vuelta completa, con la fuerza que elijas, y opcionalmente cambia a una **expresión** (por ejemplo «Dolor») durante unos segundos.
- **Ráfagas**: un mismo canje puede lanzar hasta 50 objetos seguidos (por ejemplo «Lluvia de tomates ×10»).
- **Manos** (botón 🤚 + Mano): una mano aparece y **acaricia** la cabeza del avatar (con corazones; el avatar se pone contento), le da un **golpe** o una **cachetada** desde un lado (con «¡POW!» o «¡PAF!», y la marca de la mano en la cara). El avatar reacciona distinto en cada caso. Se configuran igual que los lanzamientos: canje, veces seguidas, lado, tamaño, sonido, expresión y una imagen propia para la mano.
- **Sonidos personalizables**: uno al lanzar y otro al golpear, eligiendo entre los incluidos (plaf, aplastón, bonk, boing, crack…) o **subiendo tu propio audio**.
- Se conecta poniendo a la recompensa del canal **el mismo nombre** que el lanzamiento (no importan mayúsculas ni tildes). Opcionalmente oculta la alerta normal de «canje».
- Sale en **cualquier fuente de OBS que muestre al avatar** (la del avatar o la de una escena), sin añadir nada. Enfriamiento por lanzamiento y URL para Stream Deck.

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
- **Voz (TTS)**: lee en voz alta el mensaje de quien envió los bits, la sub o el canje. Usa las voces de Windows (eliges voz, velocidad, volumen y qué se lee, p. ej. `{user} dice: {message}`). La alerta dura lo que tarde en leerse.
- **Lluvia de emotes**: los emotes del mensaje (o los más usados en el chat en ese momento) caen por la pantalla. Viene activada en bits/KICKs de 100+, subs de 12+ meses, regalos de 5+ y raids.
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

**Tu cuenta de Kick** (Conexiones → Kick, con el receptor configurado): pulsa **Iniciar sesión con Kick** para cambiar el **título y la categoría** de Kick desde la pestaña *Título y categoría* (sola o junto con Twitch: «Aplicar en Twitch / Kick»), usar `!titulo` y `!juego` desde el chat de Kick y que el bot **responda en el chat de Kick** (`!comandos`, `!so`, música…). Al elegir la categoría de Twitch se busca sola la de Kick con el mismo nombre.

**Raids** (Directo → Raids): busca un canal de Twitch y pulsa **Raid** (Twitch hace la cuenta atrás de 90 s; se puede cancelar desde el panel). Cada canal al que haces raid **se guarda** con su foto, cuántas raids le has hecho, la última vez y una nota, y la lista muestra quién está **en directo** ahora. Opcional: mensaje en tu chat y shoutout automático. Necesita estar en directo y el permiso de raids de Twitch (si iniciaste sesión antes de la versión 2.14, cierra sesión y vuelve a entrar). Kick no tiene API de raids.

**Decoración por festividades** (Directo → Decoración, fuente `/decor.html` de 1920×1080 encima de todo): Navidad (luces que parpadean y nieve), Año Nuevo (luces doradas, confeti y fuegos artificiales), Invierno (carámbanos), San Valentín, Primavera (pétalos), Verano (banderines y burbujas), Otoño (hojas), Halloween (telarañas, araña, murciélagos y niebla) y Día de Muertos (papel picado y pétalos de cempasúchil). En **Automático** cambia sola según la fecha. Se puede elegir qué partes se ven (guirnalda, esquinas, partículas), la cantidad, el tamaño y la opacidad.

**Ocultar overlays**: el botón 🙈 de arriba a la derecha del panel desvanece **todas** las fuentes de Onda Studio en OBS (avatar, alertas, chat, videos, ruleta…) hasta que lo vuelvas a pulsar. El audio sigue sonando.

**Metas** (pestaña Alertas → Metas, fuente de navegador `/goals.html` con «Controlar audio mediante OBS», 1920×1080)
- Barras de meta que se llenan solas con los **bits** de Twitch y los **KICKs** de Kick (juntos o por separado), con **subs** o con **seguidores**. Las alertas de prueba no cuentan.
- **Metas personalizadas**: no suman ninguna donación; las llenas tú a mano (+1, +10, una cantidad, restar o fijar), por ejemplo «100 flexiones» o «$50 para el micro».
- Al llegar a la meta: **celebración** con confeti, barra dorada, el texto «¡Meta conseguida!» y fanfarria. Después puede seguir sumando, ocultarse o empezar otra vuelta.
- 6 diseños (Caramelo, Cristal, Neón, Mínimo, Retro y Píldora), dos colores, posición, ancho y tamaño. Muestra «+500 · Ana» al sumar. Varias metas en la misma posición se apilan.
- Una sola meta en otra escena: `/goals.html?id=<meta>`. Desde el Stream Deck: `/api/trigger/goal/<meta>/add?n=10` (o `sub`, `set`, `reset`, `show`, `hide`, `toggle`, `celebrate`).

## Qué incluye — Chat

En la sección **💬 Chat** del panel. Lee el chat de Twitch (con tu sesión o el canal que escribas) y el de Kick (al conectar tu canal en Conexiones → Kick) para el bot de música, las rachas y la lluvia de emotes.

**Pantalla de moderadores** (fuente de navegador `/chat-overlay.html`, 1920×1080)
- Tú y las personas a las que des un **enlace privado** (por ejemplo tus moderadores) pueden **escribir textos** y **poner stickers, emotes o imágenes** encima del stream, sin usar comandos del chat. **El chat normal no puede escribir en esta pantalla.**
- Desde el panel (Interacción → Moderadores) o desde el enlace, en el ordenador o el móvil: vista previa en vivo, tocar para colocar, arrastrar para mover, cambiar tamaño, girar, traer al frente, quitar y borrar todo.
- Textos con color, letra, fondo y tamaño; los nombres de emotes recientes del chat se ven como emote. Imágenes propias de hasta 700 KB (1 MB desde tu PC). Cada cosa dura lo que elijas o hasta que se borre.
- **Stickers propios**: tu biblioteca de imágenes y GIF, a mano para ti y tus moderadores.
- Cada moderador tiene su propio enlace. Si le quitas o le cambias el enlace, pierde el acceso al momento.
- Para que entren desde fuera de tu PC hace falta el [receptor en internet](relay/README.md) (el mismo de Kick; si ya lo tenías, vuelve a publicarlo con `npx wrangler deploy` para añadir esta función). El receptor solo reenvía; tu app comprueba cada enlace.
- **Racha de emotes**: si varias personas mandan el mismo emote seguido en el chat aparece un contador animado (x3, x4…) que crece, cambia de color y termina con confeti. Cuenta cada emote y emoji de un mensaje (por ejemplo «😂😂😂» suma 3), con un máximo por mensaje que eliges. Eliges en qué lado de la pantalla sale y su tamaño (pestaña Chat → Racha de emotes).
- La página de los moderadores está ordenada en cuatro secciones: **Añadir** (textos, stickers, emotes e imágenes), **Ruletas**, **Contador** y **Videos**. Su vista previa muestra también la ruleta (girando igual que en el stream) y el contador donde salen en pantalla.
- **Música para moderadores**: si lo permites (Interacción → Moderadores), en la sección 🎵 de la pantalla de moderadores pueden pedir canciones, pausar, saltar, reordenar y quitar canciones de la cola. Hay que volver a publicar el receptor (`npx wrangler deploy` en la carpeta `relay`).
- **Ruletas para moderadores**: si lo permites (Interacción → Moderadores), tus moderadores pueden mostrar, girar y ocultar las ruletas, manejar el contador de tiempo y **crear sus propias ruletas** (se guardan con su nombre, «creada por…»). Hay que volver a publicar el receptor en internet (`npx wrangler deploy` en la carpeta `relay`) para que les aparezca.

**Música** (fuente de navegador `/music.html`, con «Controlar audio mediante OBS»)
- `!sr canción o enlace` busca en YouTube y la añade a la cola. `!skip` salta (tú, los mods y quien la pidió al instante; el resto vota), `!cola`, `!cancion` y `!quitar`. `!pausa` pausa (o reanuda) y `!seguir` reanuda: por defecto solo tú y los mods (se puede cambiar).
- **Letra de la canción**: busca la letra en [LRCLIB](https://lrclib.net) (gratis, sin cuenta) y la muestra en la fuente de música línea a línea al ritmo de la canción, en estilo karaoke, subtítulos, cristal o neón, con posición, tamaño, colores y un ajuste si va adelantada o atrasada. Si no hay letra con tiempos, puede mostrar la letra normal pasando sola. Solo la letra en otra escena: `/music.html?audio=0&widget=0&lyrics=1`.
- Desde el panel: añadir, pausar, saltar, reordenar, quitar, volumen y límites (canciones por persona, duración máxima, votos).
- Canciones bloqueadas: algunos autores (sobre todo los videos oficiales de discográficas) no permiten reproducirlos fuera de YouTube, y eso no se puede saltar con el reproductor oficial. Al buscar, Onda Studio descarta esos videos y elige otra versión de la canción; si aun así YouTube la bloquea al reproducir, prueba sola con otra versión (hasta 3) y, si ninguna sirve, pasa a la siguiente y avisa.
- Tarjeta elegante «sonando ahora» con miniatura, título y progreso: eliges en el panel su posición (esquinas, lados, arriba o abajo al centro) y su tamaño. `?widget=0` deja solo el audio y `/music.html?audio=0` muestra solo la tarjeta (para ponerla en otra escena).
- Si la música está en pausa más de 1 minuto, la tarjeta se desvanece; vuelve al reanudar.
- El bot responde en el chat de Twitch. Si ya habías iniciado sesión antes de esta versión, vuelve a iniciar sesión en Conexiones → Twitch para darle el permiso de chat. En Kick responde si inicias sesión en **Conexiones → Kick → Tu cuenta de Kick** (necesita el receptor).

**Videos en pantalla** (pestaña Interacción → Videos y shoutouts, fuente de navegador `/video.html` con «Controlar audio mediante OBS», 1920×1080)
- Pega un enlace y sale en el stream: **YouTube** (también Shorts), **Twitch** (clips, videos y directos), **Kick** (clips y videos), **TikTok** (también enlaces cortos `vm.tiktok.com`) o un archivo `.mp4`/`.webm`/`.m3u8`. Si ya hay uno, se pone en la cola.
- Posición, ancho, 5 marcos (Redondeado, Cristal, Neón, Tele o sin marco), volumen, título y canal debajo, y un máximo de segundos por video para cortar los largos.
- Cada video **se reproduce una sola vez** y desaparece (también los Shorts de YouTube y los TikTok, que de otro modo vuelven a empezar).
- **Historial** «Ya se reprodujeron»: cada video se borra solo pasados 5 minutos (se puede cambiar; 0 = no se borra). Desde ahí se puede abrir en su web o volver a ponerlo.
- **Tus moderadores también pueden poner videos** desde su pantalla (sección 🎬 Videos), ver la cola, quitar y saltar. Se puede desactivar. Hay que volver a publicar el receptor (`npx wrangler deploy` en la carpeta `relay`) para que les aparezca.
- El volumen se aplica a YouTube, Kick y archivos; los reproductores de Twitch y TikTok no dejan cambiarlo (usa el volumen de la fuente en OBS).

**Shoutout** (`!so canal`, en la misma pestaña)
- Como el `!so` de otras extensiones: pone un **clip al azar** del canal con una tarjeta «¡Sigan a…!» (foto, nombre y lo último que jugó) y lo anuncia en el chat. No repite los últimos clips del mismo canal.
- Por defecto solo lo pueden usar **tú y tus moderadores** (o solo tú). Con espera entre usos, máximo de segundos por clip y la opción de usar solo clips recientes.
- **Al recibir una raid** se hace solo (se puede desactivar), con un mínimo de espectadores y una espera para que salga después de la alerta.
- Los clips de Twitch necesitan tu sesión en Conexiones → Twitch. Si el canal no está en Twitch (o el comando viene de Kick) se busca en Kick; si con ese nombre no hay clips en una plataforma pero sí en la otra, se usa la otra.
- Si no hay clips recientes se usan los de siempre, y si el canal de Twitch no tiene ningún clip se pone un trozo de su último video (resumen o directo guardado). Solo sale la tarjeta cuando no hay nada que poner (el panel avisa) o el canal está marcado para adultos.
- La tarjeta sale encima del video sin taparlo: el reproductor de Twitch no arranca solo si algo lo cubre.
- **Canales para adultos**: Twitch muestra «este contenido podría no ser apto para todo el público» en los canales con etiquetas de contenido y espera un clic, así que en esos canales sale **solo la tarjeta** (se puede cambiar). Los videos de Twitch de esos canales se rechazan con un aviso, y los de YouTube con restricción de edad se saltan.
- También desde el panel o el Stream Deck: `/api/trigger/shoutout/<canal>`.

**Comandos** (pestaña Chat → Comandos)
- **Todos los comandos**: la lista de los comandos de cada función (música, mascota, peleas, shoutout, Dota 2, título, alertas y los tuyos), quién puede usarlos y si están encendidos.
- **`!comandos`** responde en el chat con todos los comandos que puede usar cualquiera (los de mods no salen). Nombre, espera y un texto final se pueden cambiar.
- **Comandos propios** (`!redes`, `!dado`…) con su respuesta, variables, contador y quién puede usarlos.

**Ruleta** (pestaña Interacción → Ruleta, fuente de navegador `/wheel.html`, 1920×1080)
- Guarda varias ruletas (por ejemplo «¿Qué jugamos?» o «Reto del stream»), cada una con hasta 24 opciones, su color y su **peso**: una opción con más peso ocupa un trozo más grande y sale más.
- Desde el panel: **Mostrar** (cae desde arriba con un rebote), **Girar** (arranca con un pequeño impulso, la aguja hace «tic» en cada opción y frena poco a poco) y **Ocultar** (vuelve a subir).
- Al terminar muestra el **resultado** con fanfarria y confeti. Puede ocultarse sola tras unos segundos.
- Sonidos propios incluidos: caída, tic de la aguja, resultado y subida.
- Posición y tamaño en el lienzo, vista previa en vivo en el panel y URLs para Stream Deck.
- **Ruleta de tiempo** (botón ⏱ + De tiempo): cada opción es una duración (`5 min`, `1:30:00`, `1h 30m`…). En la ruleta se ve con horas y minutos aunque la escribas en minutos (`90 min` sale como «1 h 30 min») y el resultado dice cuánto se suma o se resta. Al salir, **suma** ese tiempo a un **contador HH:MM:SS** en pantalla: el tiempo se **acumula** entre giros, nunca se reinicia. Puedes elegir si el contador empieza a correr con el primer giro o espera «Preparado» (acumulando) hasta que pulses ▶ Empezar. El contador también se maneja a mano desde el panel y la pantalla de moderadores (pausar, ±1 min, sumar o restar un tiempo personalizado, reiniciar, quitar): cambia de cifra con una animación, avisa con un tic en los últimos 10 segundos y suena una alarma con un texto al llegar a cero. `/wheel.html?timer=0` oculta el contador y `?wheel=0` deja solo el contador.

**Voz del chat y mascota** (pestañas Chat → Voz del chat, fuente de navegador `/tts.html` con «Controlar audio mediante OBS», y PNGTuber → Mascota)
- Lee en voz alta los mensajes del chat de Twitch y Kick con las voces de Windows. Puedes elegir si lee el nombre de quien escribe (y el formato, por ejemplo `{user} dice: {message}`), la voz, la velocidad y el volumen.
- No lee comandos (`!sr`…), ni enlaces, ni los bots de la lista; acorta las risas y las letras repetidas, y tiene un máximo de letras por mensaje. Puedes limitarla a subs y VIP o a mods, y saltar o vaciar la cola desde el panel.
- **Mascota**: cualquier avatar con «Reacciona a: **La voz del chat (mascota)**» mueve la boca al ritmo de la voz. Incluye a **Lorito** de ejemplo.
- **Comentario fijado**: pulsa 📌 en un mensaje del chat (o escribe uno) y la mascota lo muestra en un **globo de texto** hasta que lo quites. Eliges dónde sale el globo (en **Automático** sale hacia el centro de la pantalla: si la mascota está a la derecha, el globo sale a la izquierda), su tamaño y si se ve quién lo escribió. El globo se puede personalizar: 6 estilos de partida (Cómic, Suave, Oscuro, Cristal, Neón y Pop), colores de fondo, texto y borde, **transparencia** del fondo, grosor del borde, redondez, ancho máximo, letra, sombra y pico.
- **Mascota viva**: puede **pasear** por la parte de abajo de la pantalla con animación de caminar, explorar, mirar a los lados y dar saltitos; **vuela** de vez en cuando con **alas**; se **duerme** si el chat está callado y **reacciona** al chat (hola, jaja, <3, gg…), a las alertas y a las rachas. Tiene 13 **gestos** (saludar, saltar, amor, reír, sorpresa, duda, enfado, bailar, girar, voltereta, vergüenza, volar y dormir) que no dependen de sus imágenes: se lanzan desde el panel o desde el chat con `!mascota baila`. Para pasear, su fuente de OBS ocupa toda la pantalla («Enviar a OBS» ya la crea así).
- **Se esconde mientras juegas**: Onda Studio mira cada minuto la categoría de tu directo en Twitch (con tu sesión) y en Kick. Si es un juego, la mascota se va volando y deja de pasear; al volver a una categoría de charla (Just Chatting, IRL, Música…) baja planeando y saluda. La lista de categorías que no son juegos se puede editar, y también puedes elegirlo a mano («estoy jugando» o «estoy charlando»).
- La mascota tiene su **propia fuente** y ya no se pone en las escenas de varios avatares (antes podía salir dos veces).

**Chat en pantalla** (pestaña Chat → Chat en pantalla, fuente de navegador `/chat.html`, 1920×1080)
- Los mensajes de Twitch y Kick con 6 diseños animados: **Cristal**, **Burbujas**, **Neón**, **Mínimo**, **Retro** (8 bits) y **Pegatinas**. Vista previa en el panel.
- Posición en una de 8 zonas con separación del borde, ajuste fino a los lados y arriba/abajo y alto fijo; **alineación del texto** (izquierda, centro o derecha) y si el mensaje nuevo sale arriba o abajo. Ancho, tamaño de letra, cuántos a la vez, cuándo se van, icono de la plataforma, insignias (streamer, mod, VIP, sub), ocultar comandos y bots.

**Juegos: peleas** (pestaña Interacción → Juegos, fuente de navegador `/games.html` con «Controlar audio mediante OBS»)
- Dos muñequitos con la **foto de perfil** de dos espectadores pelean (puñetazos, patadas, ataques especiales, barras de vida y K.O.). Primero una presentación discreta con los dos nombres y una **cuenta atrás de 3 segundos**. El ganador es **al azar**. Al terminar sale un pequeño **ranking** de quién ganó más peleas.
- **10 modos de pelea** (o uno distinto cada vez): pelea de bar, armería de chiste, guerra de comida, caos absoluto, kung-fu de mercadillo, **lucha libre** (suplex), **duelo de magos** (hechizos y convertir al otro en rana), **oficina en llamas**, **rage gamer** (lag y combos) y **drama de telenovela** (cachetadas).
- Movimientos con gracia: combos de tres golpes, contraataques, veneno, merendar a media pelea para **curarse**, lag que congela al luchador… y remates como salir en órbita, girar como peonza o acabar convertido en rana.
- La **barra de vida** baja distinta según el golpe: con un rastro que la sigue, a trozos en los combos, despacio y en verde con el veneno, **rompiéndose en pedazos** con los golpes brutales, o subiendo en verde al curarse. Muestra los puntos que quedan y parpadea cuando queda poca.
- Cómo empiezan: el canje de puntos **«Forzar pelea»** (quien canjea contra un espectador al azar, o contra «@nombre» si lo escribe), el comando `!pelea` / `!pelea @nombre`, peleas automáticas o un botón en el panel.
- **Peleas automáticas**: cada X minutos o a un tiempo al azar entre X e Y. Pueden esperar a que estés en directo y empezar pasados unos minutos del inicio (5 por defecto; se puede cambiar).
- El ganador se anuncia siempre en el chat de Twitch (también si gana alguien de Kick). Hace falta iniciar sesión en Twitch y tener «Leer el chat» activado; si no se puede, el panel avisa.
- `!victorias` (o `!victorias @nombre`) responde cuántas peleas ganó y cuántas hizo. Las fotos de perfil salen de Twitch (con tu sesión iniciada); si no hay foto se dibuja la inicial.
- **Iconos para las recompensas** (pestaña Interacción → Iconos): imágenes PNG de 112×112 listas para subir a Twitch (Forzar pelea, los lanzamientos, las manos y la mascota). También están en la carpeta `public/rewards`.

**Avatar invisible**: en Avatares, «👻 Invisible en el stream» oculta el avatar pero el globo, la voz, los lanzamientos y la mascota siguen funcionando.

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
| Ruleta | `/wheel.html` (opcional `?mute=1`, `?pos=cc`, `?scale=1.2`) · control: `/api/trigger/wheel/<show, spin, hide o toggle>?id=<ruleta>` |
| Lanzar al avatar | `/api/trigger/throw/<id>?user=Nombre` (sin lanzamientos en una fuente: `&throws=0` en su URL) |
| Contador de tiempo | `/api/trigger/timer/<add, set, pause, resume, toggle o stop>?t=5m` (`t` acepta `90` = 90 s, `1:30:00`, `10m`, `-1m`) |
| Voz del chat | `/tts.html` (solo audio) · mascota: `/overlay.html?avatar=<id>` (sin globo: `&bubble=0`; pasear o no: `&roam=1` / `&roam=0`) |
| Chat en pantalla | `/chat.html` (opcional `?style=` glass, bubbles, neon, minimal, retro o sticker, `?pos=bl`, `?max=8`, `?hide=30`) |
| Videos y shoutouts | `/video.html` · control: `/api/trigger/video/skip`, `/api/trigger/video/clear`, `/api/trigger/shoutout/<canal>` |
| Metas | `/goals.html` (opcional `?id=<meta>`, `?sound=0`) · control: `/api/trigger/goal/<meta>/add?n=5` |
| Peleas | `/games.html` (opcional `?pos=` bl, bc o br, `?scale=1.2`, `?sound=0`) |
| Alertas | `/alerts.html` (opcional `?types=follow,sub`, `?mute=1`) |
| Pantalla de moderadores | `/chat-overlay.html` (opcional `?show=board,streak`, `?streak=tl` para mover la racha) · control: `/mod.html` |
| Música | `/music.html` (opcional `?widget=0`; solo tarjeta: `?audio=0`) |
| Controlar alertas | `/api/trigger/alerts/skip` (o `pause`, `resume`, `toggle`, `clear`) |
| Decoración | `/decor.html` (opcional `?theme=navidad`, `?parts=top,corners,particles`) · control: `/api/trigger/decor/<tema, auto o none>` |
| Puntos de canal | `/fx.html` (opcional `?mute=1`) · control: `/api/trigger/reward/<id>?user=Nombre` |
| Ocultar todos los overlays | `/api/trigger/overlays/toggle` (o `hide`, `show`) |
| Raids (Twitch) | `/api/trigger/raid/<canal>` · cancelar: `/api/trigger/raid-cancel` |

Opciones del grupo: `size`, `gap`, `names=0`, `align=left|right`, `vertical=1`, `unmapped=0`, `onlySpeaking=1`, `me=<id>` y `accent=%23hex`.

## Dónde se guardan las cosas

- Todo está en `%APPDATA%\Onda Studio` (en Windows: escribe esa ruta en la barra del Explorador). En versiones anteriores a la 2.7 estaba en la carpeta `data` de la app; la primera vez se copia sola y la carpeta vieja se queda como copia de seguridad.
- Configuración: `config.json`. El token del bot y la sesión de Twitch se guardan aquí, así que **no compartas este archivo**.
- Imágenes y sonidos subidos: `uploads/`.
- Victorias y peleas del juego de peleas: `fights.json`.
- **Pasar todo a otro PC** (Ayuda → Copia de seguridad): «Descargar copia» guarda un `.zip` con los ajustes, los rankings y todo lo subido. En el PC nuevo, instala Onda Studio, abre esa misma página y carga el `.zip`: se reemplaza lo de ese PC (lo anterior se guarda en `respaldos/`) y la app se reinicia sola. Puedes exportar con o sin sesiones y contraseñas; si la copia lleva sesiones, **no la compartas**.
- El servidor solo escucha en `127.0.0.1`, así que nadie de tu red puede acceder.
