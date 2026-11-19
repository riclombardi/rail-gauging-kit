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

El servidor existe para tener acceso normal al disco, con rutas reales y sin los permisos que caducan de la File System Access API, y para leer los datos normativos sin trucos de empaquetado.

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

**Cómo se abre el diálogo.** El servidor lanza `powershell.exe` oculto, con un formulario transparente que primero "gasta" la orden de ocultar que Windows aplica a la primera ventana del proceso y luego hace de propietario siempre encima. Sin él, el diálogo queda invisible (prueba 0.1.0) o detrás del navegador, porque Windows no deja que un proceso en segundo plano se ponga delante de la aplicación activa.

**Limitaciones aceptadas.**

- El diálogo se ve algo borroso con escalado de pantalla, porque PowerShell no declara que lo admite.
- Lanzar `powershell.exe -EncodedCommand` es un patrón que vigilan algunos antivirus corporativos.

**Alternativa: el diálogo del navegador** (File System Access API). Es nítido y aparece delante, pero entrega al navegador un acceso al fichero, no su ruta, y ese acceso no se puede pasar al servidor. Con él, el navegador lee y escribe los proyectos, y el permiso puede volver a pedirse al reabrir la aplicación. La aplicación lo usa:

- si el usuario lo elige en las opciones;
- automáticamente, si PowerShell no está disponible, está en modo de lenguaje restringido o el diálogo no responde.

**Descartados.**

- Zenity (prueba 0.3.0): no evita el problema del segundo plano, porque intenta traer al frente la consola del servidor y Windows lo impide, y también se ve borroso.
- Un ejecutable propio: tendría el mismo problema de segundo plano.
- Un protocolo propio registrado en Windows (`frg://`), lanzado desde el navegador: el diálogo aparecería delante, pero el navegador pregunta antes de abrirlo y añade bastante complejidad. Queda como opción si las dos anteriores resultan insuficientes.

## 8. Exportación y AutoCAD

- DXF con una capa por contorno (referencia, estático, cinemático, con y sin peralte).
- Copiar al portapapeles un texto estructurado que el comando AutoLISP `PEGAGALIBO`, incluido en la distribución, lee para dibujar las polilíneas en coordenadas originales y en sus capas. El LISP se carga desde el "Startup Suite" de AutoCAD, sin administrador.
- El formato nativo del portapapeles de AutoCAD no está documentado y no se intenta replicar.

## 9. Instalación y actualizaciones

- Instalador NSIS por usuario (`RequestExecutionLevel user`) en `%LOCALAPPDATA%\Programs`, sin páginas de opciones, con accesos directos y desinstalación desde Configuración > Aplicaciones.
- Distribución: `node.exe` oficial, servidor, interfaz, normativa y el LISP de AutoCAD. Los binarios se descargan o compilan al construir, nunca desde el repositorio.
- Actualizaciones: la aplicación consulta GitHub Releases al arrancar, descarga el paquete, comprueba su integridad y se reinicia. Cada versión se instala en su propia carpeta, para no sobrescribir el `node.exe` en ejecución. Sin conexión, la aplicación funciona igual.
- Mientras el repositorio sea privado, sus versiones no se pueden descargar sin credenciales, y no se incluye ningún token en la aplicación. Las actualizaciones automáticas se activarán al hacerlo público.
- Firma de código: de momento no se firma. Al hacer público el repositorio se solicitará la firma gratuita de SignPath Foundation para proyectos de código abierto.

## 10. Seguridad del servidor local

- Escucha solo en `127.0.0.1`, en un puerto fijo o en el siguiente libre.
- Token aleatorio por sesión en la dirección inicial y en cada petición a la API.
- Rechaza las cabeceras `Host` y `Origin` que no sean las suyas, para que ninguna web abierta en otra pestaña pueda usar la API.
- Instancia única: si ya está en marcha, el segundo arranque solo abre el navegador.
- Se apaga desde la interfaz o solo, cuando lleva unos minutos sin ninguna pestaña conectada.

## 11. Idiomas

Interfaz en español en la primera versión, con todos los textos en ficheros de traducción. El servidor devuelve códigos, no textos. Números según el idioma. Terminología oficial de EN 15273 en cada idioma.

## 12. Prueba de entorno

`prueba-entorno/` contiene un kit que se instala en un equipo y comprueba la arquitectura: servidor local, PowerShell, diálogos de Windows (PowerShell y el del navegador), portapapeles y conexión con GitHub. La página genera un informe para copiar.

Resultados en un equipo con Windows 11 y derechos de administrador:

| Versión | Resultado |
|---|---|
| 0.1.0 | Instalador por usuario sin avisos de SmartScreen ni del antivirus. Servidor, portapapeles, pegado en AutoCAD y GitHub (navegador y Node) correctos. El diálogo de PowerShell no aparece: Node lo lanza oculto y Windows oculta también la primera ventana del proceso, que es el diálogo. |
| 0.2.0 | PowerShell con ventana señuelo funciona, pero se ve borroso. PowerShell sin ocultar no funciona. El diálogo del navegador es nítido. |
| 0.3.0 | Zenity abre el diálogo detrás del navegador, con la consola del servidor parpadeando en la barra de tareas, y también se ve borroso. Se descarta y se elige PowerShell. |
| 0.4.0 | Solo PowerShell y el diálogo del navegador, para la prueba en el equipo corporativo. |

Falta repetir la prueba en un equipo corporativo sin derechos de administrador, con el instalador descargado de internet, porque la ausencia de SmartScreen solo es concluyente en ese caso.

## 13. Decisiones pendientes

- Alcance de la primera versión (sección 2).
- Origen de los datos de referencia y qué parte puede publicarse.
- Framework de interfaz.
