# Especificación: free-rail-gauging

## 1. Objetivo

Calcular gálibos ferroviarios según EN 15273, para infraestructura y para material rodante, a partir de varias decenas de parámetros de vía y de vehículo. Los resultados se ven de forma gráfica e interactiva: contornos superpuestos, información al pasar el ratón por cada punto y paso del plano horizontal al plano de rodadura (con peralte) y viceversa. Los contornos se exportan a DXF o se copian al portapapeles para pegarlos en AutoCAD.

## 2. Estructura de la aplicación

La aplicación se organiza en grandes secciones, cada una en su propia pantalla.

**Ambientes de cálculo.** Cada uno corresponde a un método y un ámbito, con sus propios trabajos:

- **Material rodante**, método cinemático.
- **Infraestructura**, método cinemático.
- En el futuro, otros métodos distintos del cinemático, como el *absolute gauging* y el *comparative gauging*. Se añadirán como ambientes nuevos, sin cambiar los existentes, así que nada en el código debe suponer que solo existe el método cinemático.

**Bibliotecas.** Datos de referencia que el usuario puede editar:

- **Contornos de referencia y reglas asociadas.** Los contornos (G1, GA, GB, GC, nacionales...) y las reglas que los acompañan.
- **Parámetros de vía.** Valores como el ancho, la distancia entre carriles o las tolerancias que usan los cálculos.

**Configuración de la aplicación.** Idioma, carpeta de trabajo, actualizaciones y demás opciones generales.

Las bibliotecas son editables para que la aplicación pueda publicarse sin datos protegidos por derechos de autor: se distribuye sin los contornos y reglas de EN 15273 transcritos, y cada usuario los introduce o importa desde un fichero propio (sección 6).

## 3. Alcance de la primera versión

Los dos ambientes del método cinemático (material rodante e infraestructura), las dos bibliotecas y la configuración. Pendiente de definir:

- qué cálculos del método cinemático entran primero en cada ambiente;
- qué contornos de referencia y reglas hay que poder representar en la biblioteca;
- qué parámetros de vía hacen falta.

## 4. Arquitectura

Una aplicación de escritorio con Tauri 2. La interfaz se escribe con tecnología web (HTML, TypeScript, SVG) y se muestra en una ventana propia de la aplicación, con el motor de Edge (WebView2) que trae Windows. No se usa el navegador ni hay servidor local.

```
 Ventana de la aplicación (WebView2)            Parte de escritorio (Rust)
 ┌──────────────────────────────┐               ┌──────────────────────────────┐
 │ web: secciones, formularios, │   comandos    │ diálogos de abrir y guardar, │
 │      dibujo SVG              │   de Tauri    │ lectura y escritura atómica, │
 │ core: cálculo en cada cambio │ ◄───────────► │ configuración, instancia     │
 │ export: DXF, portapapeles    │               │ única, actualizaciones       │
 └──────────────────────────────┘               └──────────────────────────────┘
```

- El cálculo se ejecuta en la ventana, en TypeScript, para que el dibujo responda al instante al cambiar un parámetro o el peralte sin viajes de ida y vuelta. Un contorno de unos cien puntos se calcula en menos de un milisegundo, así que no hay motivo para llevarlo a Rust.
- La parte en Rust es una capa fina para lo que la ventana no puede hacer sola. Se comunica con la ventana mediante comandos de Tauri, mensajes internos del propio programa.
- Los diálogos de abrir y guardar los abre la propia ventana, que es la que tiene el foco: aparecen delante, nítidos y con el retraso normal de Windows (sección 13).

## 5. Módulos

- **core** (TypeScript). Modelos de datos y procedimientos de EN 15273: desplazamientos cuasiestáticos, salientes, tolerancias, cambio entre el plano horizontal y el de rodadura, y detección de conflictos entre contornos (intersecciones, punto dentro de polígono, distancia mínima). Funciones puras, probadas con Vitest contra casos resueltos. Cada contorno lleva su sistema de referencia, y todo cálculo entre dos contornos se hace después de llevarlos al mismo. Si hace falta desplazar contornos (offset) o calcular áreas de invasión, se valorará Clipper2.
- **export** (TypeScript). Recibe contornos calculados y devuelve texto: DXF con una capa por contorno, texto para el portapapeles, informe. Funciones puras. Se ejecuta en la ventana, así lo que se exporta coincide siempre con lo que se ve.
- **web** (TypeScript). Secciones de la aplicación, formularios, deshacer y rehacer, traducciones. Dibujo en SVG con un módulo propio de vista: coordenadas reales en milímetros con origen en el eje de vía, una única transformación a pantalla (incluida la inversión del eje vertical), zoom y desplazamiento, y grosor de línea constante al hacer zoom. Para el zoom se puede usar `d3-zoom`. El framework de interfaz se decidirá al diseñar las pantallas; con varias decenas de parámetros se valorará uno ligero (Preact o Svelte).
- **plataforma** (TypeScript). Lo único de la interfaz que llama a la parte de escritorio: diálogos, ficheros, configuración. Detrás de una interfaz que se sustituye por dobles en las pruebas.
- **src-tauri** (Rust). Diálogos con `tauri-plugin-dialog`, lectura y escritura atómica, configuración, instancia única con `tauri-plugin-single-instance` y actualizaciones. No contiene lógica de cálculo.

La interfaz se compila con Vite. Vitest prueba `core` y `export`.

## 6. Datos

### Trabajos del usuario

Un tipo de documento por ambiente, con extensión propia: de momento, material rodante e infraestructura. Son JSON con `version_esquema` y contienen solo datos del usuario, nunca resultados calculados. Se validan al cargar, y un fichero inválido nunca sustituye al estado actual.

Un trabajo **copia** los datos que usa de otros ficheros o de las bibliotecas, e indica de dónde salieron con su versión y su huella, en lugar de enlazarlos. Así cada trabajo es autónomo al moverlo, enviarlo o abrirlo desde OneDrive, y se puede volver a calcular igual aunque la biblioteca cambie. La aplicación avisa si el origen ha cambiado desde la copia y deja actualizarlo. Por ejemplo, un trabajo de infraestructura que usa un vehículo copia sus datos del trabajo de material rodante.

### Bibliotecas

- Dos bibliotecas: contornos de referencia con sus reglas, y parámetros de vía.
- Viven en el perfil del usuario, fuera de la carpeta de instalación, para que sobrevivan a las actualizaciones.
- Se editan en sus secciones de la aplicación, con validación, y se pueden exportar e importar como ficheros para compartirlas o hacer copia.
- Cada elemento de biblioteca tiene un identificador estable y una versión; su huella permite detectar cambios.
- La aplicación se distribuye sin datos protegidos por derechos de autor. Podrá incluir, como ejemplo, datos de fuentes de libre acceso.
- Nunca se escriben valores normativos en el código: todos salen de las bibliotecas.

### Fórmulas

Un valor de biblioteca es un número o una fórmula en las variables que declara su tabla (`src/core/formula.ts`, adaptado del procesador de fórmulas de alineaciones-planta).

- Admite números con coma o punto decimal, variables, `+ - * / ^`, el menos unario, paréntesis y las funciones `sqrt`, `abs`, `min` y `max`. Los argumentos se separan con `;`, porque la coma es el separador decimal.
- La multiplicación puede omitirse delante de una variable, una función o un paréntesis (`2V`, `2(V+1)`, `R h`), con la misma prioridad que `*`. La potencia es asociativa por la derecha y el menos unario va por debajo de ella (`-V^2` es `-(V^2)`).
- Los nombres de variable pueden tener varias letras, letras griegas y subíndices (`h_0`, `Δ`). Si un nombre no existe tal cual, se acepta la única variable que coincide sin distinguir mayúsculas.
- Se guarda en forma canónica: punto decimal, sin espacios salvo entre dos variables multiplicadas, y con los paréntesis escritos, que se conservan también para dibujarla.
- Los errores de escritura son códigos (paréntesis sin cerrar, variable desconocida, número de argumentos...), que traduce la interfaz.
- Analizador propio, sin `eval`. Cada fórmula se analiza una vez y se reutiliza.

### Configuración

Un JSON en el perfil del usuario: idioma, carpeta de trabajo, trabajos recientes, opciones de actualización.

### Escrituras

El autoguardado es una escritura atómica (fichero temporal y renombrado), con reintentos si OneDrive o el antivirus bloquean el fichero un instante.

## 7. Exportación y AutoCAD

- DXF con una capa por contorno (referencia, estático, cinemático, plano horizontal o de rodadura).
- Copiar al portapapeles un texto estructurado que el comando AutoLISP `PEGAGALIBO`, incluido en la distribución, lee para dibujar las polilíneas en coordenadas originales y en sus capas. El LISP se carga desde el "Startup Suite" de AutoCAD, sin administrador. El pegado de comandos en la línea de comandos de AutoCAD se ha validado.
- El formato nativo del portapapeles de AutoCAD no está documentado y no se intenta replicar.

## 8. Ventana e instancia única

- La aplicación tiene una sola ventana. Si se abre con otra ya en marcha, la existente vuelve al frente y no se abre otra.
- Al cerrar la ventana se cierra la aplicación.

## 9. Seguridad

- La ventana solo tiene los permisos que concede explícitamente la configuración de Tauri (capabilities): los diálogos y los comandos propios de la aplicación.
- La política de seguridad de contenidos solo permite recursos de la propia aplicación. No se carga nada desde internet.
- Sin llamadas a internet salvo la comprobación de actualizaciones.

## 10. Instalación, versiones y actualizaciones

- **Instalador NSIS por usuario**, generado por Tauri, en la carpeta del usuario (`%LOCALAPPDATA%`), sin preguntas ni derechos de administrador, con acceso directo y desinstalación desde Configuración > Aplicaciones. Si el equipo no tiene WebView2, el instalador lo descarga; Windows 10 y 11 ya lo traen.
- **Versiones.** Compilaciones de desarrollo en cada cambio (`1.0.0-dev.<fecha>.<commit>`), alfas en los hitos (`v1.0.0-alpha.N`), betas (`v1.0.0-beta.N`) y estables (`v1.0.0`). Las alfas y betas se publican como pre-release. El trabajo diario se hace en ramas que se integran en `main`; una rama `release/X.Y` solo si hay que estabilizar una beta mientras sigue el desarrollo.
- **Publicación.** GitHub Actions compila el instalador en Windows y crea la Release; esta sesión no puede crear Releases ni subir etiquetas.
- **Actualizaciones** con el actualizador de Tauri desde GitHub Releases, con canales: estable por defecto, beta opcional y desarrollo solo para el desarrollador. El actualizador exige firmar los paquetes con una clave propia, distinta de la firma de código, que se guardará como secreto de GitHub. Mientras el repositorio sea privado, sus versiones no se pueden descargar sin credenciales y no se incluye ningún token en la aplicación, así que las actualizaciones automáticas se activarán al hacerlo público.
- **Firma de código**, pendiente (sección 14). Sin firma, SmartScreen muestra "Windows protegió su PC" con "Unknown publisher" en la primera instalación, y en el equipo corporativo permite continuar con "Run anyway".
  - La firma afecta al instalador y al ejecutable de la aplicación, que se ejecuta en cada arranque.
  - SmartScreen se basa en la reputación. Sin firma, va ligada a cada fichero y cada versión nueva empieza de cero. Con firma, va ligada al certificado y se conserva entre versiones, aunque un certificado nuevo puede mostrar el aviso hasta acumular descargas.
  - Las actualizaciones que descarga la propia aplicación no pasan por SmartScreen.
  - Opciones: firma gratuita de SignPath Foundation, que exige repositorio público y su certificado probablemente ya tiene reputación (a comprobar); certificado de Certum para código abierto, de pago pero barato (condiciones a confirmar); Azure Artifact Signing, unos 10 dólares al mes, descartado por coste; envío del instalador a Microsoft para retirar el aviso de un fichero concreto; autorización del departamento de IT por huella o certificado, para uso dentro de una empresa.
  - Plan: sin firma durante el desarrollo; al hacer público el repositorio se solicita SignPath, y si el aviso persiste se valora Certum.

## 11. Idiomas

Interfaz en español en la primera versión, con todos los textos en ficheros de traducción. La parte de escritorio devuelve códigos de error, no textos. Números según el idioma. Terminología oficial de EN 15273 en cada idioma.

## 12. Licencia y derechos de autor

AGPL-3.0. El repositorio es privado hasta que la aplicación esté lista para producción, y entonces se hará público con todo su historial. No se transcriben al repositorio texto, tablas ni figuras de EN 15273; se implementan sus métodos de cálculo, y los datos de referencia van en bibliotecas que cada usuario carga (sección 6). No se suben datos de proyectos reales.

## 13. Pruebas de entorno

Antes de escribir la aplicación se probó la arquitectura en un equipo personal y en el equipo corporativo, con kits publicados como pre-release en GitHub. El código de los kits está en el historial de Git de `main`, donde se integraron las ramas `prueba-entorno` y `prueba-tauri`.

**Servidor local con Node y la interfaz en el navegador** (kits `prueba-entorno` 0.1.0 a 0.9.0):

- Funcionaron, también en el equipo corporativo: instalador por usuario, `node.exe` oficial como servidor oculto, instancia única con el puerto como cerrojo, ventana única con Web Locks, portapapeles y pegado en AutoCAD, y conexión con GitHub desde el navegador y desde Node.
- Los diálogos de abrir y guardar fueron el problema. Los abría el servidor, en segundo plano, y Windows no deja que un proceso en segundo plano se ponga delante de la aplicación activa. Con PowerShell hizo falta una ventana transparente siempre encima para que salieran delante, se veían borrosos con escalado de pantalla, lanzar `powershell.exe -EncodedCommand` es un patrón que vigilan los antivirus, y en el equipo corporativo tardaban unos 4 s (unos 2 s con un PowerShell ya arrancado en reserva; los otros 2 s eran del propio diálogo, que cada proceso nuevo carga desde cero). Zenity tenía el mismo problema de segundo plano.

**Aplicación de escritorio con Tauri 2** (kit `prueba-tauri` 0.1.0): probada en el equipo corporativo. Diálogos nativos, instancia única y ficheros funcionan; el instalador ocupa 1,9 MB. Solo queda el aviso de SmartScreen por no estar firmada (sección 10).

**Decisión:** Tauri. Elimina de raíz los problemas de los diálogos y, con ellos, el servidor, el puerto, el token, PowerShell y el control de pestañas, y mantiene la interfaz web, `core` y `export` en TypeScript. El coste es un ejecutable propio que conviene firmar y algo de Rust en la parte de escritorio.

`prueba-tauri/` se conserva temporalmente en `main` como referencia para empezar la aplicación. Su flujo de publicación solo se lanza a mano.

## 14. Decisiones pendientes

- Alcance de la primera versión (sección 3).
- Formato de las bibliotecas: estructura de los contornos de referencia y sus reglas, y de los parámetros de vía.
- Extensiones de los ficheros de trabajo y de biblioteca.
- Origen de los datos de ejemplo de libre acceso, si se incluyen.
- Framework de interfaz.
- Firma del código (sección 10).
