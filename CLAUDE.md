# free-rail-gauging

Aplicación de escritorio para calcular gálibos ferroviarios según la norma EN 15273. Tiene dos ambientes de cálculo del método cinemático, material rodante e infraestructura, y en el futuro tendrá otros métodos (absolute gauging, comparative gauging). Además tiene bibliotecas editables de contornos de referencia con sus reglas y de parámetros de vía, y una sección de configuración. Los contornos se calculan y dibujan de forma interactiva, con hover, superposición y paso entre el plano horizontal y el de rodadura, y se exportan a DXF o al portapapeles para AutoCAD.

La arquitectura y las decisiones están en `SPEC.md`. Léela antes de proponer cambios de estructura.

Licencia AGPL-3.0. El repositorio es privado hasta que la aplicación esté lista para producción, y entonces se hará público con todo su historial.

## Estado

Arquitectura decidida tras las pruebas de entorno: Tauri 2 (ver `SPEC.md`, sección 13). Todavía no hay código de la aplicación. `prueba-tauri/` es una aplicación mínima que sirve de referencia para empezarla. El siguiente paso es definir el alcance de la primera versión y el formato de las bibliotecas.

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
tests/
prueba-tauri/     aplicación mínima de referencia (temporal)
```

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

## Derechos de autor y datos

- No se transcriben al repositorio texto, tablas ni figuras de EN 15273, que está protegida por derechos de autor. Se implementan los métodos de cálculo.
- La aplicación se distribuye sin datos protegidos: los contornos de referencia, sus reglas y los parámetros de vía los introduce o importa cada usuario en las bibliotecas. Solo se incluyen datos de ejemplo de fuentes de libre acceso.
- No se suben datos de proyectos reales ni de clientes, porque el historial se hará público.

## Idioma

- La interfaz y los textos al usuario están en español, pero desde el primer día van en ficheros de traducción (`es.json`), nunca escritos directamente en el código.
- La parte de escritorio devuelve códigos de error, que traduce la interfaz.
- Los números se presentan y se leen según el idioma (coma decimal en español).
- Los términos técnicos siguen la terminología oficial de EN 15273 en cada idioma.
- Identificadores del código en español sin tildes ni eñes. Documentación en español, salvo `README.md`, que va en inglés.

## Comandos

```
npm install        # con legacy-peer-deps (ver .npmrc)
npm test           # Vitest
npm run typecheck  # tsc --noEmit
```

## Prueba con Tauri

`prueba-tauri/` contiene la aplicación mínima con la que se validó Tauri en el equipo corporativo: diálogos nativos, escritura atómica en Rust, instancia única e informe. La parte de escritorio está en `src-tauri/` y la página en `ui/`, sin compilación de JavaScript. Se comprueba en Linux con `cargo check --target x86_64-pc-windows-msvc`. `.github/workflows/prueba-tauri.yml` la compila en Windows y publica la pre-release `prueba-tauri-vX.Y.Z`; solo se lanza a mano. Se eliminará cuando exista la aplicación.

## Publicación

GitHub Actions compila en Windows y crea las Releases. Esta sesión no puede crear Releases ni subir o borrar etiquetas directamente.

## Git

Commits pequeños, uno por funcionalidad. El trabajo se hace en ramas y se integra en `main` cuando el usuario lo revisa.
