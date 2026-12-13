# Rail Gauging Kit

Aplicación de escritorio para calcular gálibos ferroviarios según la norma EN 15273. Tiene dos ambientes de cálculo del método cinemático, material rodante e infraestructura, y en el futuro tendrá otros métodos (absolute gauging, comparative gauging). Además tiene bibliotecas editables de contornos de referencia con sus reglas y de parámetros de vía, y una sección de configuración. Los contornos se calculan y dibujan de forma interactiva, con hover, superposición y paso entre el plano horizontal y el de rodadura, y se exportan a DXF o al portapapeles para AutoCAD.

La arquitectura y las decisiones están en `SPEC.md`. Léela antes de proponer cambios de estructura.

Licencia AGPL-3.0. El repositorio es privado hasta que la aplicación esté lista para producción, y entonces se hará público con todo su historial.

## Estado

Arquitectura decidida: Tauri 2 (el porqué, en `SPEC.md`, sección 13). Versión de prueba de la aplicación: un menú de secciones a la izquierda, con el editor de colecciones de parámetros de vía (sobre el núcleo de `src/core/parametrosVia/`), el editor de colecciones de gálibos con su dibujo y sus reglas asociadas (`src/core/galibos/`: datos básicos, tablas de k_h, salientes laterales y salientes verticales) el esqueleto del ambiente de infraestructura, el gálibo de implantación (`src/core/infraestructura/`: proyectos con secciones, gálibos de referencia y dibujo, y los primeros cálculos, los salientes horizontal y vertical con el sobreancho de vía los fenómenos aleatorios de `src/core/fenomenosAleatorios/` y los efectos cuasiestáticos de `src/core/efectosCuasiestaticos/`) y la configuración, que de momento tiene el idioma, el tema de colores, el modo y las opciones por defecto de los proyectos nuevos. Faltan el resto de fórmulas de los gálibos de implantación, el ambiente de material rodante y el resto de opciones.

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
datos/            colecciones que abre la aplicación (parámetros de vía "standard" y gálibos); las pruebas de gálibos usan su copia fija en tests/datos/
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

Para revisar cambios de la interfaz sin compilar la aplicación, se publica la vista previa como página de Claude, el Artifact **«App-Preview»** (https://claude.ai/artifact/3u6X6G94BhFpCrTSonsUrG), con `vista-previa/index.html` y sus ficheros `editor.js` y `editor.css`. **Cada vez que el usuario pide añadir o cambiar una funcionalidad, se actualiza también este Artifact** (`npm run vista-previa` y publicar sobre esa misma URL) para que pueda comprobar los cambios. Usa la plataforma del navegador: no abre ni guarda ficheros y pregunta con una ventana de la página. El instalador solo se compila cuando hay un bloque terminado.

Los iconos se generan con `npx tauri icon src-tauri/icono.svg`. En Linux, la parte en Rust se comprueba para Windows con `cargo check --target x86_64-pc-windows-msvc` dentro de `src-tauri/`.

## Publicación

### Numeración

La versión son **tres números** (`0.2.1285`), los que admiten Cargo, npm, Tauri y el instalador de Windows.

1. **Primero**: siempre 0 hasta que haya una versión estable. Lo cambia solo el usuario.
2. **Segundo**: hitos mayores de funcionalidad (de 0.2.x a 0.3.0). Lo cambia solo el usuario, con su autorización expresa.
3. **Tercero**: **sube en cada compilación**, sea local o de GitHub, sin que el usuario lo pida, y nunca se compila dos veces con el mismo número. Así el instalador reconoce que instala una versión más nueva que la instalada. Cada número admite hasta 65535 (límite del instalador), así que no hay problema de longitud.

La versión es la misma en cinco ficheros: `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` (la entrada de `rail-gauging-kit`), `package.json` y `package-lock.json` (dos veces). `tests/version.test.ts` falla si no coinciden. Cada compilación sube el número, hace commit y push a `main`, para que el repositorio en línea diga en qué versión se está. Como el tercer número sube con las compilaciones locales y solo algunas se publican, las releases de GitHub tienen saltos (0.2.5, luego 0.2.9): es normal.

### Dos modos de compilar

Se compila en una sesión en la nube del entorno «rail-gauging-kit». Hay una sesión dedicada, con un modelo barato, a la que el usuario pide «compila»; también puede hacerlo cualquier otra.

- **Modo local** (el de por defecto cuando el usuario dice «compila»): crea el instalador aquí, desde Linux, sin gastar minutos de GitHub Actions y sin publicar nada.
  1. `git pull` de `main`.
  2. Subir el tercer número en los cinco ficheros, y hacer commit y push a `main`. Este push no lanza ningún workflow.
  3. `bash scripts/instalador-windows.sh`, que deja en `salida/` el instalador `RailGaugingKit-Setup-X.Y.Z.exe`. La primera compilación de una sesión tarda varios minutos.
  4. Comprimir el instalador en `salida/RailGaugingKit-Setup-X.Y.Z.zip` (`zip` desde dentro de `salida/`, solo con el `.exe`) y enviar ese zip al usuario, con su versión y la suma SHA-256 del `.exe`. El zip es necesario porque la descarga de un `.exe` suelto desde la aplicación se bloquea. Si el usuario lo quiere en GitHub, crea él la release a mano y sube el fichero.
- **Modo GitHub** (solo cuando el usuario diga «publica», «sube a GitHub» o similar): publica una release desde GitHub Actions.
  1. Los pasos 1 y 2 del modo local.
  2. Lanzar el workflow `Aplicación` (`.github/workflows/app.yml`) con la herramienta de Actions de la sesión. Solo se lanza a mano, no al subir a `main`. Compila en Windows (unos 10 minutos, que cuentan doble en la cuota de minutos), pasa las pruebas y crea la pre-release `app-vX.Y.Z` con el instalador y su SHA-256 en la descripción.
  3. Esperar a que termine, comprobando la ejecución cada pocos minutos, y decir al usuario el resultado y el enlace de la release. En este modo la sesión no puede adjuntar el `.exe`: lo descarga el usuario de la release.

Si algo falla y no es rutinario (un error de compilación de Rust o de TypeScript, una versión que no cuadra), se informa al usuario con el error y no se cambia código. El setup script del entorno instala cargo-xwin 0.23.1, el target `x86_64-pc-windows-msvc`, LLVM 18, NSIS y zip, y el entorno permite `aka.ms` y `download.visualstudio.microsoft.com`, de donde cargo-xwin descarga las librerías de Windows. Esta sesión no puede crear Releases ni subir o borrar etiquetas directamente: la release la crea el workflow.

## Git

Commits pequeños, uno por funcionalidad, directamente en `main`.

**Se trabaja siempre en `main`, también en las sesiones en la nube. No se crean ramas, ni aunque la sesión sugiera una, salvo que el usuario lo pida expresamente.** Si la sesión arranca en otra rama, se pasa a `main` (con `git pull`) antes de empezar.
