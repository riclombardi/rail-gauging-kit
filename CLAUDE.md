# free-rail-gauging

Aplicación de escritorio para calcular gálibos ferroviarios según la norma EN 15273. Tiene dos ambientes de cálculo del método cinemático, material rodante e infraestructura, y en el futuro tendrá otros métodos (absolute gauging, comparative gauging). Además tiene bibliotecas editables de contornos de referencia con sus reglas y de parámetros de vía, y una sección de configuración. Los contornos se calculan y dibujan de forma interactiva, con hover, superposición y paso entre el plano horizontal y el de rodadura, y se exportan a DXF o al portapapeles para AutoCAD.

La arquitectura y las decisiones están en `SPEC.md`. Léela antes de proponer cambios de estructura.

Licencia AGPL-3.0. El repositorio es privado hasta que la aplicación esté lista para producción, y entonces se hará público con todo su historial.

## Estado

Arquitectura decidida: Tauri 2 (el porqué, en `SPEC.md`, sección 13). Versión de prueba de la aplicación: un menú de secciones a la izquierda, con el editor de colecciones de parámetros de vía (sobre el núcleo de `src/core/parametrosVia/`), el editor de colecciones de gálibos con su dibujo y sus reglas asociadas (`src/core/galibos/`: datos básicos y tabla de k_h) y la configuración, que de momento tiene el idioma y el tema de colores. Faltan los ambientes de cálculo y el resto de opciones.

## Restricciones de despliegue

- Debe funcionar en un equipo sin derechos de administrador.
- Se instala por usuario en `%LOCALAPPDATA%`, con el instalador NSIS de Tauri, que no pregunta nada. Los trabajos se guardan donde el usuario quiera, incluido OneDrive.
- Ventana propia con WebView2, el motor de Edge que trae Windows. Ni navegador ni servidor local.
- Sin llamadas a internet salvo la comprobación de actualizaciones. Ninguna dependencia se carga desde un CDN.
- Cualquier ejecutable de terceros que se distribuya se compila desde su código fuente en una versión fijada, o se descarga de su origen oficial verificando su suma de comprobación. Ningún binario se guarda en el repositorio; los iconos se generan desde un SVG.
- El instalador y el ejecutable aún no están firmados: SmartScreen avisa en la primera instalación (ver `SPEC.md`, sección 10).

## Arquitectura

```
src/core/         cálculo de EN 15273: funciones puras, sin DOM, disco ni red
src/export/       DXF, texto para el portapapeles e informe: funciones puras
src/web/          interfaz: secciones, formularios, dibujo SVG, traducciones
src/plataforma/   acceso de la interfaz a la parte de escritorio (comandos de Tauri)
src-tauri/        parte de escritorio en Rust: diálogos, ficheros, configuración, instancia única, actualizaciones
datos/            colecciones de ejemplo (las "standard" y de gálibos las usan las pruebas y son las que abre la aplicación)
tests/
```

`src/` y `src-tauri/` es la estructura habitual de Tauri: TypeScript de la ventana por un lado y el programa en Rust (con su `Cargo.toml`) por otro. La interfaz está en TypeScript sin framework, con un pequeño `el()` para crear elementos, como en alineaciones-planta. Vite la compila a `dist/`, que Tauri incorpora. Node.js y npm solo se usan para desarrollar; no se distribuyen.

- La ventana ejecuta `core` en cada cambio y dibuja al instante. También ejecuta `export` y pasa el texto ya generado a la parte de escritorio, que solo lo escribe en disco.
- La parte en Rust es una capa fina: no contiene lógica de cálculo.
- Los ambientes de cálculo son independientes entre sí. Nada debe suponer que solo existe el método cinemático.

## Reglas del proyecto

1. Toda la lógica de cálculo vive en `src/core` como funciones puras.
2. Los diálogos, el disco y la red solo se usan en `src-tauri` y, desde la interfaz, a través de `src/plataforma`, detrás de interfaces que se puedan sustituir por dobles en las pruebas.
3. Nunca se escriben valores normativos en el código: contornos de referencia, reglas y parámetros de vía salen de las bibliotecas.
4. Un trabajo copia los datos de biblioteca y de otros ficheros que usa, con su origen, versión y huella, en lugar de enlazarlos, para que se pueda volver a calcular igual aunque la biblioteca cambie.
5. Los cálculos usan doble precisión sin redondeos intermedios. El redondeo es solo de presentación.
6. Cada procedimiento de `core` tiene pruebas con Vitest contra casos resueltos.
7. Un cambio de comportamiento se refleja en `SPEC.md` y en una prueba nueva en el mismo commit.
8. Los trabajos y las bibliotecas guardan solo datos del usuario, nunca resultados calculados, con `version_esquema`. Se validan al cargar, y un fichero inválido nunca sustituye al estado actual.
9. Las escrituras son atómicas (fichero temporal y renombrado) y reintentan si OneDrive o el antivirus bloquean el fichero un instante.
10. Una función hace una cosa. Si una regla depende de un tipo, se resuelve con una función por tipo y no con una cadena larga de condiciones.
11. Al quitar o sustituir una funcionalidad se elimina todo lo que queda sin uso, incluidos sus textos en `SPEC.md` y en este fichero.

## Datos

No se suben datos de proyectos reales ni de clientes, porque el historial se hará público.

## Idioma

- La interfaz y los textos al usuario están en español (idioma de partida) e inglés, en ficheros de traducción (`src/web/i18n/es.json`, `en.json`), nunca escritos directamente en el código. Todo texto nuevo va en todos los idiomas: `tests/traducciones.test.ts` falla si a uno le falta una clave.
- La parte de escritorio devuelve códigos de error, que traduce la interfaz.
- Los números se presentan con el separador decimal del idioma (`formato.separadorDecimal`: coma en español, punto en inglés) y se leen con cualquiera de los dos.
- Los términos técnicos siguen la terminología oficial de EN 15273 en cada idioma: en español, la de la versión UNE-EN.
- Identificadores del código en español sin tildes ni eñes. Documentación en español, salvo `README.md`, que va en inglés.

## Comandos

```
npm install        # con legacy-peer-deps (ver .npmrc)
npm test           # Vitest
npm run typecheck  # tsc --noEmit
npm run dev        # la interfaz en el navegador (http://localhost:1420), sin ficheros
npm run vista-previa  # compila la interfaz y prepara vista-previa/ para publicarla como página de Claude
npm run tauri dev  # la aplicación de escritorio en desarrollo (necesita Windows o las librerías de WebView)
npm run tauri build
```

Para revisar cambios de la interfaz sin compilar la aplicación, se publica la vista previa como página de Claude con el Artifact `vista-previa/index.html` y sus ficheros `editor.js` y `editor.css` (en la sesión actual, https://claude.ai/artifact/3u6X6G94BhFpCrTSonsUrG). Usa la plataforma del navegador: no abre ni guarda ficheros y pregunta con una ventana de la página. El instalador solo se compila cuando hay un bloque terminado.

Los iconos se generan con `npx tauri icon src-tauri/icono.svg`. En Linux, la parte en Rust se comprueba para Windows con `cargo check --target x86_64-pc-windows-msvc` dentro de `src-tauri/`.

## Publicación

- **Versiones de prueba**: se compilan en una sesión en la nube del entorno «free-rail-gauging», desde Linux y sin gastar minutos de GitHub Actions. Hay una sesión dedicada, con un modelo barato, a la que el usuario pide «compila»; también puede hacerlo cualquier otra. Los pasos:
  1. `git pull` de `main`, o de la rama que diga el usuario.
  2. Subir el tercer número de la versión (ver **Numeración**) en los cuatro ficheros, y hacer commit.
  3. `bash scripts/instalador-windows.sh`, que deja en `salida/` el instalador `FreeRailGauging-Setup-X.Y.Z.exe`. La primera compilación de una sesión tarda varios minutos.
  4. Enviar el `.exe` al usuario, sin comprimir, con su versión y su suma SHA-256.
  Si falla algo que no sea rutinario (un error de compilación de Rust o de TypeScript, una versión que no cuadra), se informa al usuario con el error y no se cambia código. El setup script del entorno instala cargo-xwin 0.23.1, el target `x86_64-pc-windows-msvc`, LLVM 18, NSIS y zip, y el entorno permite `aka.ms` y `download.visualstudio.microsoft.com`, de donde cargo-xwin descarga las librerías de Windows.
- **Versiones publicadas**: `.github/workflows/app.yml` comprueba la versión en Linux y solo si `src-tauri/tauri.conf.json` tiene una versión aún no publicada compila en Windows (tras pasar las pruebas) y crea la pre-release `app-vX.Y.Z`. Se lanza al subir a `main` o a mano.
- **Numeración.** **Cada compilación lleva un número de versión nuevo**: se sube siempre el tercero (0.2.0, 0.2.1, 0.2.2... hasta 0.2.XXX si hace falta), sin que el usuario tenga que pedirlo, y nunca se compila dos veces con el mismo número. Lo único que necesita su autorización expresa es cambiar el segundo número (pasar a 0.3.0, por ejemplo).
- La versión se sube en `tauri.conf.json`, `Cargo.toml` y `package.json` (y en `Cargo.lock`), y se hace commit en `main`. Como `app.yml` compila y publica en Windows cada versión nueva que llega a `main`, subir ese commit lanza también ese workflow; el usuario debe saberlo.
- Esta sesión no puede crear Releases ni subir o borrar etiquetas directamente.

## Git

Commits pequeños, uno por funcionalidad, directamente en `main`.

**Se trabaja siempre en `main`, también en las sesiones en la nube. No se crean ramas, ni aunque la sesión sugiera una, salvo que el usuario lo pida expresamente.** Si la sesión arranca en otra rama, se pasa a `main` (con `git pull`) antes de empezar.
