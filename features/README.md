# Features

Cada carpeta de `features/` es una función de Onda Studio que se carga sola al arrancar.
Para añadir una feature nueva basta con crear su carpeta: no hace falta tocar `server.js`,
`src/store.js` ni `public/shared/defaults.js`. Así, dos ramas que añaden features distintas
no se pisan.

```
features/<nombre>/          (nombre en minúsculas: letras, números y guiones)
  server.js                 export function register(ctx) { … }        (opcional)
  public/config.js          export const key; export function normalize(raw, h)   (opcional)
  public/…                  se sirve en /features/<nombre>/…
  (otros archivos)          código del servidor; nunca se envían al navegador
```

## `public/config.js`: la configuración

- `key`: nombre de la sección en `config.json` (por ejemplo `'buttons'` → `config.buttons`).
  Dos features no pueden usar la misma.
- `normalize(raw, h)`: recibe lo guardado (o `undefined` la primera vez) y devuelve la sección
  completa y válida. `h` son las funciones de ayuda de `public/shared/defaults.js`
  (`isObj`, `uid`, `num`, `color`…). El archivo no importa nada, porque lo usan tanto el servidor
  como el panel (en `/features/<nombre>/config.js`).
- `toPublic(section)` (opcional): quita los secretos antes de mandar la configuración al navegador.

## `server.js`: rutas y lógica

`register(ctx)` se llama una vez al arrancar, cuando ya existe todo lo demás. `ctx` trae:

| | |
|---|---|
| `app`, `wrap`, `upload` | Express, el envoltorio que responde JSON o `{ error }` con 400, y multer para subir archivos |
| `settings` | `get()` y `set(raw)` de la sección de la feature (`set` normaliza, guarda y avisa a los navegadores) |
| `cfg()`, `configChanged()` | toda la configuración, y guardar y avisar tras cambiarla a mano |
| `broadcast(msg)` | mandar un mensaje a todos los navegadores por WebSocket |
| `obs`, `twitch`, `kick`, `twitchChat`, `chatFeatures`, `discord`, `store` | los servicios de la app |
| `helpers`, `dataDir`, `baseUrl`, `feature` | ayudas de configuración, carpeta de datos, URL local y nombre de la feature |

Puede devolver:

- `snapshot()`: un objeto que se añade al estado inicial que reciben los navegadores al conectarse.
- `start()`: se llama cuando el servidor ya escucha.
- `stop()`: se llama al cerrar la app.

Si una feature falla al cargar o al registrarse, se avisa en la consola y la app sigue sin ella.

Ejemplo: [`buttons/`](buttons/) (la Botonera de OBS).
