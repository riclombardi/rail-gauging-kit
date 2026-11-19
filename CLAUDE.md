# free-rail-gauging

Aplicación local para calcular gálibos ferroviarios según la norma EN 15273, tanto de infraestructura como de material rodante. El usuario introduce parámetros de vía y de vehículo, la aplicación calcula los contornos y los dibuja de forma interactiva, con hover, superposición de contornos y rotación por peralte, y los exporta a DXF o al portapapeles para AutoCAD.

La arquitectura y las decisiones están en `SPEC.md`. Léela antes de proponer cambios de estructura.

Licencia AGPL-3.0. El repositorio es privado hasta que la aplicación esté lista para producción, y entonces se hará público con todo su historial.

## Estado

La prueba de entorno en el equipo corporativo ha confirmado la arquitectura (ver `SPEC.md`, sección 12). Todavía no hay código de la aplicación: solo el kit de `prueba-entorno/`. El siguiente paso es definir el alcance de la primera versión.

## Restricciones de despliegue

- Debe funcionar en un equipo sin derechos de administrador.
- Se instala por usuario en `%LOCALAPPDATA%\Programs`, con un instalador que no pregunta nada. Los proyectos se guardan donde el usuario quiera, incluido OneDrive.
- El servidor es el `node.exe` oficial de nodejs.org, sin modificar, para conservar su firma digital. No se fusiona con el código de la aplicación en un único ejecutable, porque eso invalida la firma.
- El servidor escucha solo en `127.0.0.1` y exige un token por sesión. Rechaza las peticiones con otra cabecera `Host` u `Origin`.
- Sin llamadas a internet en tiempo de ejecución, salvo la comprobación de actualizaciones. Ninguna dependencia se carga desde un CDN.
- Cualquier ejecutable de terceros que se distribuya se compila desde su código fuente en una versión fijada, o se descarga de su origen oficial verificando su suma de comprobación. Ningún binario se guarda en el repositorio.

## Arquitectura

```
src/core/        cálculo de EN 15273: funciones puras, sin DOM, disco ni red
src/export/      DXF, texto para el portapapeles e informe: funciones puras
src/web/         interfaz en el navegador: formularios, dibujo SVG, traducciones
src/server/      servidor local: sirve la interfaz, lee y escribe ficheros, diálogos, actualizaciones
src/compartido/  tipos de la API entre servidor y navegador
normativa/       datos normativos en texto, de solo lectura para el usuario
tests/
prueba-entorno/  kit de prueba de entorno (temporal)
```

- El navegador ejecuta `core` en cada cambio y dibuja al instante. También ejecuta `export` y envía el texto ya generado al servidor, que solo lo escribe en disco.
- `server` no importa ni `core` ni `export`.
- Los diálogos de abrir y guardar son los de Windows, abiertos por el servidor con PowerShell, que recibe la ruta y trabaja con ella. Por defecto se muestran siempre delante; una opción los abre sin ventana siempre delante si un antivirus o una política pone problemas (ver `SPEC.md`, sección 7).
- `export` depende de los tipos de `core`, pero no de sus procedimientos.
- Solo una ventana de la aplicación está activa a la vez. El servidor rechaza los diálogos y el acceso a ficheros de cualquier otra (ver `SPEC.md`, sección 10).

## Reglas del proyecto

1. Toda la lógica de cálculo vive en `src/core` como funciones puras.
2. Las APIs del navegador y del sistema (disco, procesos, red) solo se usan en `src/web` y `src/server`, detrás de interfaces que se puedan sustituir por dobles en las pruebas.
3. Nunca se escriben constantes normativas en el código: todas salen de `normativa/`.
4. La normativa no es editable desde la aplicación. Solo cambia con una versión nueva. Cada proyecto e informe registra la versión y la huella de la normativa con la que se calculó.
5. Los cálculos usan doble precisión sin redondeos intermedios. El redondeo es solo de presentación.
6. Cada procedimiento de `core` tiene pruebas con Vitest contra casos resueltos.
7. Un cambio de comportamiento se refleja en `SPEC.md` y en una prueba nueva en el mismo commit.
8. Los proyectos guardan solo datos del usuario, nunca resultados calculados, con `version_esquema`. Se validan al cargar, y un fichero inválido nunca sustituye al estado actual.
9. Las escrituras de proyectos son atómicas (fichero temporal y renombrado) y reintentan si OneDrive bloquea el fichero un instante.
10. Una función hace una cosa. Si una regla depende de un tipo, se resuelve con una función por tipo y no con una cadena larga de condiciones.
11. Al quitar o sustituir una funcionalidad se elimina todo lo que queda sin uso, incluidos sus textos en `SPEC.md` y en este fichero.

## Derechos de autor y datos

- No se transcriben al repositorio texto, tablas ni figuras de EN 15273, que está protegida por derechos de autor. Se implementan los métodos de cálculo.
- Los datos de referencia (contornos, parámetros) solo entran si proceden de fuentes de libre acceso. Si no, se diseñan para que cada usuario los cargue aparte.
- No se suben datos de proyectos reales ni de clientes, porque el historial se hará público.

## Idioma

- La interfaz y los textos al usuario están en español, pero desde el primer día van en ficheros de traducción (`es.json`), nunca escritos directamente en el código.
- El servidor devuelve códigos de error y de aviso, que traduce la interfaz.
- Los números se presentan y se leen según el idioma (coma decimal en español).
- Los términos técnicos siguen la terminología oficial de EN 15273 en cada idioma.
- Identificadores del código en español sin tildes ni eñes. Documentación en español, salvo `README.md`, que va en inglés.

## Prueba de entorno

`prueba-entorno/construir.sh` genera el instalador NSIS por usuario del kit en `prueba-entorno/salida/`. Necesita bash, curl, unzip y makensis. La versión del kit es la constante `VERSION` de `prueba-entorno/app/servidor.mjs`.

El instalador se publica en GitHub Releases con `.github/workflows/prueba-entorno.yml`: al subir a la rama `prueba-entorno` un cambio del kit, si esa `VERSION` aún no está publicada, GitHub Actions compila el instalador y crea la pre-release `prueba-entorno-vX.Y.Z`. Para publicar una versión nueva basta con subir `VERSION`. Esta sesión no puede crear Releases ni subir etiquetas directamente.

## Prueba con Tauri

En la rama `prueba-tauri`, `prueba-tauri/` contiene una aplicación mínima con Tauri 2 para comparar esa arquitectura con la del servidor Node (ver `SPEC.md`, sección 12). La parte de escritorio está en `src-tauri/` (Rust) y la página en `ui/`, sin compilación de JavaScript. Los iconos se generan desde `icono.svg` y no se guardan en el repositorio. `.github/workflows/prueba-tauri.yml` la compila en Windows y publica la pre-release `prueba-tauri-vX.Y.Z` cuando la versión de `src-tauri/tauri.conf.json` aún no está publicada; para publicar una nueva basta con subir esa versión (y la de `Cargo.toml`). En Linux se puede comprobar con `cargo check --target x86_64-pc-windows-msvc`.

## Git

Commits pequeños, uno por funcionalidad. El trabajo se hace en ramas y se integra en `main` cuando el usuario lo revisa.
