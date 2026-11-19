# Especificación: free-rail-gauging

## 1. Objetivo

Calcular gálibos ferroviarios según EN 15273, para infraestructura y para material rodante, a partir de varias decenas de parámetros de vía y de vehículo. Los resultados se ven de forma gráfica e interactiva: contornos superpuestos, información al pasar el ratón por cada punto y rotación del contorno para la situación con peralte y sin peralte. Los contornos se exportan a DXF o se copian al portapapeles para pegarlos en AutoCAD.

## 2. Alcance de la primera versión

Pendiente de definir:

- qué contornos de referencia se incluyen (G1, G2, GA, GB, GC, nacionales);
- qué métodos se implementan (estático, cinemático, dinámico) y en qué orden;
- si la primera versión cubre infraestructura, material rodante o ambos.

## 3. Arquitectura

Tres piezas en TypeScript, todas en el equipo del usuario:

```
 Navegador (http://127.0.0.1:puerto)          Servidor local (node.exe)
 ┌──────────────────────────────┐             ┌──────────────────────────────┐
 │ web: formularios, dibujo SVG │   API HTTP  │ server: sirve la interfaz,   │
 │ core: cálculo en cada cambio │ ◄─────────► │ lee y escribe ficheros,      │
 │ export: DXF, portapapeles    │             │ diálogos, actualizaciones    │
 └──────────────────────────────┘             └──────────────────────────────┘
```

El cálculo se ejecuta en el navegador porque así el dibujo responde al instante mientras el usuario cambia un parámetro o arrastra el peralte, sin coordinar peticiones asíncronas. La velocidad no es un criterio: un contorno de unos cien puntos se calcula en menos de un milisegundo.

El servidor existe para tener acceso normal al disco, con rutas reales y sin permisos que caducan, y para leer los datos normativos sin trucos de empaquetado.

## 4. Módulos

- **core.** Modelos de datos y procedimientos de EN 15273: desplazamientos cuasiestáticos, salientes, tolerancias, rotación por peralte. Funciones puras, probadas contra casos resueltos.
- **export.** Recibe contornos calculados y devuelve texto: DXF con una capa por contorno, texto para el portapapeles, informe. Funciones puras. Se ejecuta en el navegador, así lo que se exporta coincide siempre con lo que se ve.
- **web.** Interfaz. Dibujo en SVG (hover, zoom y desplazamiento). Deshacer y rehacer. Traducciones. El framework de interfaz se decidirá al diseñar las pantallas; con varias decenas de parámetros se valorará uno ligero (Preact o Svelte).
- **server.** Un único fichero JavaScript empaquetado con esbuild, sin carpeta `node_modules` en la distribución. Sirve la interfaz, lee y escribe proyectos, abre los diálogos nativos de Windows y comprueba actualizaciones. No importa `core` ni `export`.

## 5. Trabajos del usuario

Dos tipos de documento, con extensión propia:

- **material rodante:** el vehículo, sus dimensiones y su gálibo;
- **infraestructura:** la vía, sus parámetros y el gálibo resultante.

Ambos son JSON con `version_esquema` y contienen solo datos del usuario. Cuando un trabajo de infraestructura usa un vehículo, copia sus datos e indica de qué fichero salieron, en lugar de enlazarlo, para que cada proyecto sea autónomo al moverlo, enviarlo o abrirlo desde OneDrive. La aplicación avisa si el fichero de origen ha cambiado desde la copia.

El autoguardado es una única escritura atómica en disco. La configuración (idioma, proyectos recientes) es un JSON en el perfil del usuario, fuera de la carpeta de instalación, para que sobreviva a las actualizaciones.

## 6. Normativa

- Vive en `normativa/` como ficheros de texto que solo edita el desarrollador y que Git versiona.
- La compilación los valida y los incorpora a la aplicación. No hay ninguna pantalla para editarlos.
- La aplicación calcula la huella de la normativa al arrancar y la compara con la publicada. Cada proyecto e informe registra la versión y la huella. Si un proyecto se calculó con otra versión, se avisa de que los resultados pueden diferir.
- No se usa SQLite mientras los datos de referencia quepan cómodamente en memoria.

## 7. Ficheros y diálogos

Los diálogos de abrir y guardar son los de Windows, abiertos por el servidor mediante PowerShell. El servidor recibe la ruta elegida y lee y escribe el fichero directamente.

**Cómo se abre el diálogo.** El servidor lanza `powershell.exe` oculto, y Windows oculta también la primera ventana que muestre ese proceso. Por eso, antes del diálogo se muestra y se oculta un formulario transparente que "gasta" esa orden. Sin él, el diálogo queda invisible (prueba 0.1.0).

**Siempre delante (opción por defecto).** El formulario transparente se vuelve a mostrar siempre encima y hace de propietario del diálogo. Así el diálogo aparece delante del navegador, aunque Windows no deje que un proceso en segundo plano se ponga delante de la aplicación activa.

**Alternativa sin ventana siempre delante.** El diálogo se abre sin propietario. Puede quedar detrás del navegador, con su botón parpadeando en la barra de tareas. Se activa desde las opciones de la aplicación si un antivirus o una política del equipo pone problemas a la ventana siempre delante.

**Limitaciones aceptadas.**

- El diálogo se ve algo borroso con escalado de pantalla, porque PowerShell no declara que lo admite.
- Lanzar `powershell.exe -EncodedCommand` es un patrón que vigilan algunos antivirus corporativos.
- En el equipo corporativo, el diálogo de guardar tarda 3 o 4 segundos en abrirse. La prueba 0.9.0 mide cada fase (arranque de PowerShell, carga de Windows Forms, preparación del diálogo) y compara el método actual con un PowerShell en reserva: siempre hay uno ya arrancado y con Windows Forms cargado esperando la orden, y tras cada diálogo termina y se prepara otro.

**Descartados.**

- Zenity (prueba 0.3.0): no evita el problema del segundo plano, porque intenta traer al frente la consola del servidor y Windows lo impide, y también se ve borroso.
- Un ejecutable propio: tendría el mismo problema de segundo plano.
- Un protocolo propio registrado en Windows (`frg://`), lanzado desde el navegador: el diálogo aparecería delante, pero el navegador pregunta antes de abrirlo y añade bastante complejidad.

## 8. Exportación y AutoCAD

- DXF con una capa por contorno (referencia, estático, cinemático, con y sin peralte).
- Copiar al portapapeles un texto estructurado que el comando AutoLISP `PEGAGALIBO`, incluido en la distribución, lee para dibujar las polilíneas en coordenadas originales y en sus capas. El LISP se carga desde el "Startup Suite" de AutoCAD, sin administrador.
- El formato nativo del portapapeles de AutoCAD no está documentado y no se intenta replicar.

## 9. Instalación y actualizaciones

- Instalador NSIS por usuario (`RequestExecutionLevel user`) en `%LOCALAPPDATA%\Programs`, sin páginas de opciones, con accesos directos y desinstalación desde Configuración > Aplicaciones.
- Distribución: `node.exe` oficial, servidor, interfaz, normativa y el LISP de AutoCAD. Los binarios se descargan o compilan al construir, nunca desde el repositorio.
- Actualizaciones: la aplicación consulta GitHub Releases al arrancar, descarga el paquete, comprueba su integridad y se reinicia. Cada versión se instala en su propia carpeta, para no sobrescribir el `node.exe` en ejecución. Sin conexión, la aplicación funciona igual.
- Mientras el repositorio sea privado, sus versiones no se pueden descargar sin credenciales, y no se incluye ningún token en la aplicación. Las actualizaciones automáticas se activarán al hacerlo público.
- Firma de código: de momento no se firma, y la decisión queda pendiente (sección 13). En el equipo corporativo, el instalador sin firmar muestra el aviso de SmartScreen "Windows protegió su PC" con "Unknown publisher"; tras "More info" permite "Run anyway", así que la política de la empresa no lo bloquea.
  - SmartScreen se basa en la reputación. Sin firma, la reputación va ligada a cada fichero y cada versión nueva empieza de cero. Con firma, va ligada al certificado y se conserva entre versiones, aunque un certificado nuevo puede mostrar el aviso hasta acumular descargas.
  - Las actualizaciones que descarga la propia aplicación no pasan por SmartScreen; el aviso afecta a la primera instalación en cada equipo.
  - Opciones: firma gratuita de SignPath Foundation, que exige repositorio público y su certificado probablemente ya tiene reputación (a comprobar); certificado de Certum para código abierto, de pago pero barato (condiciones a confirmar); Azure Artifact Signing, unos 10 dólares al mes, descartado por coste; envío del instalador a Microsoft para retirar el aviso de un fichero concreto; autorización del departamento de IT por huella o certificado, para uso dentro de una empresa.
  - Plan: sin firma durante las pruebas; al hacer público el repositorio se solicita SignPath, y si el aviso persiste se valora Certum.

## 10. Seguridad del servidor local

- Escucha solo en `127.0.0.1`, en un puerto fijo.
- Token aleatorio por sesión en la dirección inicial y en cada petición a la API.
- Rechaza las cabeceras `Host` y `Origin` que no sean las suyas, para que ninguna web abierta en otra pestaña pueda usar la API.

### Arranque y cierre

- **Proceso oculto.** El acceso directo lanza `node.exe`, que se relanza a sí mismo como proceso oculto e independiente y termina. El servidor no aparece en la barra de tareas, solo en "Procesos en segundo plano" del Administrador de tareas. Al arrancar puede verse un instante la consola minimizada del primer proceso. No se usan VBScript, `powershell -WindowStyle Hidden` ni `conhost --headless`, porque los vigilan los antivirus, ni se modifica `node.exe`, porque se perdería su firma.
- **Instancia única.** El puerto fijo hace de cerrojo: Windows solo deja que un proceso escuche en él, y la reserva es atómica. Al arrancar se comprueba si ya hay un servidor que responde, y si lo hay solo se abre el navegador. Si varios clics arrancan a la vez, solo uno consigue el puerto; los demás esperan a que ese servidor responda, abren el navegador y terminan. Así nunca se acumulan servidores. Si otra aplicación ocupara el puerto, el servidor no arranca y lo anota en el registro.
- **Cierre.** El servidor sigue en marcha hasta que se cierra desde la interfaz, desde el desinstalador o al cerrar la sesión de Windows. Si se deja de trabajar puede quedar ese único proceso, lo que se acepta.
- **Ventana única.** Solo una pestaña o ventana de la aplicación está activa, como en WhatsApp Web. Cada pestaña pide el mismo cerrojo del navegador (Web Locks API) quitándoselo a quien lo tenga; la que lo pierde se tapa con el aviso "La app está abierta en otra ventana" y un botón "Usar aquí" para recuperarlo. Como dos navegadores distintos no comparten cerrojos, el servidor hace además de árbitro: la pestaña activa se lo comunica, y el servidor rechaza los diálogos y la lectura y escritura de ficheros que lleguen de cualquier otra, que entonces se desactiva. Así nunca hay dos ventanas editando y guardando a la vez.
- **Registro.** Sin consola visible, los mensajes y errores del servidor, incluido el motivo de cada cierre, van a un fichero en `%LOCALAPPDATA%`.
- **Consumo.** En reposo, `node.exe` apenas usa CPU y ocupa unas decenas de megas de memoria.

## 11. Idiomas

Interfaz en español en la primera versión, con todos los textos en ficheros de traducción. El servidor devuelve códigos, no textos. Números según el idioma. Terminología oficial de EN 15273 en cada idioma.

## 12. Prueba de entorno

`prueba-entorno/` contiene un kit que se instala en un equipo y comprueba la arquitectura: servidor local, PowerShell, diálogos de Windows mediante PowerShell (con y sin ventana siempre delante), portapapeles y conexión con GitHub. La página genera un informe para copiar.

Resultados (de la 0.1.0 a la 0.7.0, en un equipo personal con Windows 11 y derechos de administrador):

| Versión | Resultado |
|---|---|
| 0.1.0 | Instalador por usuario sin avisos de SmartScreen ni del antivirus. Servidor, portapapeles, pegado en AutoCAD y GitHub (navegador y Node) correctos. El diálogo de PowerShell no aparece: Node lo lanza oculto y Windows oculta también la primera ventana del proceso, que es el diálogo. |
| 0.2.0 | PowerShell con ventana señuelo funciona, pero se ve borroso. PowerShell sin ocultar no funciona. |
| 0.3.0 | Zenity abre el diálogo detrás del navegador, con la consola del servidor parpadeando en la barra de tareas, y también se ve borroso. Se descarta y se elige PowerShell. |
| 0.4.0 | Sustituida por la 0.5.0 sin probarse. |
| 0.5.0 | PowerShell con y sin ventana siempre delante, para la prueba en el equipo corporativo. |
| 0.6.0 | Servidor oculto, instancia única con fichero de bloqueo y cierre automático al cerrar la última pestaña. Sustituida por la 0.7.0 sin probarse. |
| 0.7.0 | Servidor oculto e instancia única con el puerto fijo como cerrojo, sin cierre automático. Solo instalador. |
| 0.8.0 | Añade la ventana única. Probada en el equipo corporativo, con el instalador descargado de GitHub: SmartScreen avisa de editor desconocido y permite continuar con "Run anyway" (sección 9). El resto de pruebas, correctas. |
| 0.9.0 | Mide el tiempo de apertura de los diálogos por fases y añade el método de PowerShell en reserva para compararlo. |

La prueba en el equipo corporativo confirma la arquitectura. Solo queda pendiente el aviso de SmartScreen en la primera instalación (sección 9).

### Prueba con Tauri (rama `prueba-tauri`)

En el equipo corporativo, la apertura de un diálogo tarda unos 4 s con el método actual y unos 2 s con PowerShell en reserva; las mediciones atribuyen unos 2 s al propio diálogo de Windows, que cada proceso nuevo carga desde cero. Casi todos los rodeos de los diálogos (ventana transparente, PowerShell, aspecto borroso, control de pestañas) vienen de que los abre un servidor en segundo plano mientras el usuario trabaja en el navegador.

La alternativa en estudio es una aplicación de escritorio con Tauri 2: la misma interfaz web dentro de una ventana propia, con el motor de Edge (WebView2) que trae Windows. La ventana de la aplicación es la que tiene el foco, así que sus diálogos nativos se abren delante y nítidos, la instancia única la da un módulo de Tauri que trae al frente la ventana existente, y desaparecen el servidor, el puerto, el token y PowerShell. `core`, `export` y la interfaz no cambiarían. A cambio, la aplicación tendría su propio ejecutable sin firmar, que se ejecuta en cada arranque, y la parte de escritorio se escribe en Rust.

`prueba-tauri/` contiene una aplicación mínima: ventana con guardar y abrir mediante los diálogos nativos, escritura atómica en Rust, instancia única e informe para copiar. Se publica con `.github/workflows/prueba-tauri.yml`, que la compila en una máquina Windows de GitHub Actions y crea la pre-release `prueba-tauri-vX.Y.Z` cuando la versión de `tauri.conf.json` aún no está publicada.

| Versión | Resultado |
|---|---|
| 0.1.0 | Pendiente de probar en el equipo corporativo. |

## 13. Decisiones pendientes

- Alcance de la primera versión (sección 2).
- Origen de los datos de referencia y qué parte puede publicarse.
- Framework de interfaz.
- Qué hace la aplicación si PowerShell no está disponible o está en modo de lenguaje restringido.
- Firma del instalador (sección 9).
- Servidor local con Node o aplicación de escritorio con Tauri, según la prueba de la rama `prueba-tauri` (sección 12).
