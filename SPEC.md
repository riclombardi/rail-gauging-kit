# Especificación: free-rail-gauging

## 1. Objetivo

Calcular gálibos ferroviarios según EN 15273, para infraestructura y para material rodante, a partir de varias decenas de parámetros de vía y de vehículo. Los resultados se ven de forma gráfica e interactiva: contornos superpuestos, información al pasar el ratón por cada punto y paso del plano horizontal al plano de rodadura (con peralte) y viceversa. Los contornos se exportan a DXF o se copian al portapapeles para pegarlos en AutoCAD.

## 2. Estructura de la aplicación

La aplicación se organiza en grandes secciones, cada una en su propia pantalla. Como en Teams, un menú fijo a la izquierda tiene un botón por sección, con su icono y un texto corto debajo, y la sección elegida ocupa el resto de la ventana. Hoy hay tres: **Parámetros de vía**, con una vía en perspectiva como icono (dos carriles que convergen como una A mayúscula), **Gálibos**, con la silueta de un gálibo como icono, y **Configuración**, con la rueda de engranaje.

Todas las secciones se crean al arrancar y solo se ve la elegida, así que al volver a una sección está como se dejó, con sus cambios sin guardar y su historial de deshacer. El teclado (Ctrl+S, Ctrl+Z, Ctrl+Y) solo actúa sobre la sección a la vista, que también da el título de la ventana. Al cerrar la aplicación se pregunta a cada sección, empezando por la visible. Cada sección es independiente (`src/web/secciones/seccion.ts`): el marco (`src/web/aplicacion.ts`) no sabe lo que hay dentro.

Los desplegables siguen el estilo de Teams: una caja con línea inferior de acento y una flecha que gira al abrirse, y una lista flotante con sombra en la que la opción elegida lleva una marca ✓ y la que tiene el foco, un recuadro. Son el `<select>` del sistema con `appearance: base-select`, que WebView2 admite, solo con CSS: el teclado y la accesibilidad no cambian, y donde no se admite se ve el desplegable normal.

**Ambientes de cálculo.** Cada uno corresponde a un método y un ámbito, con sus propios trabajos:

- **Material rodante**, método cinemático.
- **Infraestructura**, método cinemático.
- En el futuro, otros métodos distintos del cinemático, como el *absolute gauging* y el *comparative gauging*. Se añadirán como ambientes nuevos, sin cambiar los existentes, así que nada en el código debe suponer que solo existe el método cinemático.

**Bibliotecas.** Datos de referencia que el usuario puede editar:

- **Contornos de referencia y reglas asociadas.** Los contornos (G1, GA, GB, GC, nacionales...) y las reglas que los acompañan.
- **Parámetros de vía.** Valores como el ancho, la distancia entre carriles o las tolerancias que usan los cálculos.

**Configuración de la aplicación.** Idioma, tema de colores, carpeta de trabajo, actualizaciones y demás opciones generales. De momento tiene el idioma y el tema: según el sistema (el de partida), claro u oscuro. El tema se aplica al momento, también a la barra de título de la ventana, y se recuerda en el almacenamiento de la ventana, como el idioma. Con «según el sistema», la aplicación sigue el modo de Windows para las aplicaciones y la vista previa sigue el del navegador, por eso pueden verse distintas.

Las bibliotecas son editables: cada usuario puede añadir y modificar contornos, reglas y parámetros de vía, e importarlos o exportarlos como ficheros (sección 6).

## 3. Alcance de la primera versión

Los dos ambientes del método cinemático (material rodante e infraestructura), las dos bibliotecas y la configuración. Pendiente de definir:

- qué cálculos del método cinemático entran primero en cada ambiente;
- qué contornos de referencia y reglas hay que poder representar en la biblioteca;
- qué parámetros de vía hacen falta.

## 4. Arquitectura

Una aplicación de escritorio con Tauri 2. La interfaz se escribe con tecnología web (HTML, TypeScript, SVG) y se muestra en una ventana propia de la aplicación, con el motor de Edge (WebView2) que trae Windows. No se usa el navegador ni hay servidor local.

El repositorio sigue la estructura habitual de Tauri, con dos partes que se compilan con herramientas distintas: `src/` es todo el TypeScript de la ventana (`core`, `export`, `web` y `plataforma`), que Vite compila a `dist/`, y `src-tauri/` es el programa en Rust, con su `Cargo.toml`, que incorpora `dist/` en el ejecutable. Node.js y npm solo se usan para desarrollar (Vite, Vitest, la línea de órdenes de Tauri); no se distribuyen ni se ejecutan en el equipo del usuario.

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
- **web** (TypeScript). Secciones de la aplicación, formularios, deshacer y rehacer, traducciones. Dibujo en SVG con un módulo propio de vista: coordenadas reales en milímetros con origen en el eje de vía, una única transformación a pantalla (incluida la inversión del eje vertical), zoom y desplazamiento, y grosor de línea constante al hacer zoom. Para el zoom se puede usar `d3-zoom`. Sin framework: los elementos se crean con una pequeña función `el()`, como en alineaciones-planta.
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
- Nunca se escriben valores normativos en el código: todos salen de las bibliotecas.

### Colecciones de parámetros de vía

La biblioteca de parámetros de vía guarda **colecciones**, como se cargaban normativas distintas en alineaciones-planta. Una colección es un fichero con uno o varios **grupos** de valores independientes, por ejemplo "standard", "experimental" y "andenes": cada grupo tiene un nombre, que lo identifica y no se repite en la colección, una descripción libre y su propia copia completa de los valores de los parámetros y de los factores de seguridad, como si fuera el fichero entero repetido. Las ediciones de grupos (`grupos.ts`) los renombran, duplican el elegido justo detrás con un nombre libre (`standard 2`) y los quitan, sin dejar nunca la colección sin grupos. Cada colección es un fichero JSON con la doble extensión `.track.json` (`src/core/parametrosVia/`), que el diálogo de guardar propone y filtra; si el nombre elegido no la tiene, se añade (y un `.json` suelto pasa a `.track.json`). Al abrir se puede elegir también cualquier JSON, aunque solo se lee la versión actual del esquema. Cada grupo contiene:

- **Criterios**, fijos como los parámetros (`CRITERIOS`, en `catalogo.ts`) y por tanto no se guardan en el fichero: solo hay tres y los valores se distinguen únicamente por ellos, en este orden. Dos son de **lista**, con valores cerrados: el tipo de vía (balasto en mal estado, balasto en buen estado y sin balasto, de izquierda a derecha en la tabla) y el lado (interior, exterior). El tercero es de **intervalos**: la velocidad, en km/h, con un mínimo de 0 desde el que empieza el primer tramo. Sus nombres y los de sus valores son textos de la interfaz (`criterios.*` en las traducciones).
- **Parámetros** (`T_voie`, `T_D`, `T_osc`...), fijos: son los del catálogo de la aplicación (`catalogo.ts`), con su símbolo, y sus descripciones están en los ficheros de traducción. Una colección no puede añadir, quitar ni renombrar parámetros ni criterios: guarda, para cada uno, sus tramos y un **árbol** que usa solo los criterios de los que depende, siempre en el orden del catálogo de criterios y una sola vez por camino. Un criterio que no aparece en el árbol de un parámetro vale para todos sus valores: un parámetro sin criterios es un único valor.
- En un criterio de lista, cada **rama** cubre uno o varios valores **contiguos y en el orden del criterio** (por ejemplo, las dos clases de balasto a la vez), y entre todas los reparten sin huecos ni repeticiones. En el editor, una rama es una celda combinada. Dos valores no contiguos con el mismo valor (balasto en mal estado y sin balasto) van en ramas separadas: no hay vínculo entre ellas.
- Los **tramos** de un criterio de intervalos son **únicos para cada parámetro**: el parámetro declara su tramificación (los finales de cada tramo, enteros, contiguos y crecientes desde el mínimo del criterio; cada final pertenece a su tramo si `incluido` y al siguiente si no, como en alineaciones-planta). El último tramo es siempre abierto y llega hasta el infinito, así que un parámetro que depende de la velocidad tiene al menos dos tramos. En el árbol, un nodo de ese criterio tiene un subárbol por tramo. Donde el criterio no aparece, el valor abarca todos los tramos: sin balasto, `T_D` vale lo mismo a cualquier velocidad. Por debajo del mínimo del criterio no hay valor.
- Las hojas del árbol son números.

**Validación**: `problemasColeccion` da los de la colección (sin grupos, grupos sin nombre o con el mismo nombre) y `problemasGrupo` los de cada grupo: parámetros que faltan, repetidos o que no están en el catálogo, criterios desconocidos, fuera de orden o de otro tipo, valores sin rama o en varias, ramas vacías o no contiguas, tramificaciones repetidas, sin uso o ausentes, tramos vacíos, decrecientes, no enteros, abiertos antes del final o un último tramo cerrado, nodos con un número de subárboles distinto del de tramos del parámetro, valores no numéricos y valores que no son positivos (parámetros y factores de seguridad, que deben ser mayores que 0: un grupo nuevo, a 0, los señala hasta que se escriben). Cada problema es un código con el parámetro y el camino del árbol donde está.

**Problemas en el editor.** El editor no tiene un recuadro fijo de problemas: los señala donde están. Una celda con un valor que no es positivo (en la tabla de parámetros o en las de `K` y `k'`) se pinta con fondo rojo y su valor en rojo, y un tramo de velocidad mal puesto, su celda de tramo (`PROBLEMAS_EN_CELDA` y `esValorValido`, en `validacion.ts`). Lo que no tiene una celda donde señalarse (un grupo sin nombre o repetido, valores sin celda, criterios o parámetros que no cuadran, algo que solo puede venir de un fichero escrito a mano) sale en una lista con fondo rojo bajo las tablas, que solo aparece si hay algo que contar. Escribir en una celda un valor que no es positivo se rechaza con un aviso y no cambia nada.

**Consulta** (`prepararConsulta`): cada árbol se convierte una sola vez en una función, con los criterios de lista como índice de acceso directo. Un escenario da el valor de cada criterio (`{ tipo_via: "balasto_mal", lado: "exterior", V: 120 }`), y cada parámetro solo pide los de su camino. `resolverEscenario` resuelve todos los parámetros de una vez y devuelve los valores y los errores por separado. Cada valor viene con el camino del árbol del que sale, para enseñar su origen. Lo previsto es resolver una vez por escenario y lado, no por punto: el tipo de vía es fijo en cada línea y el cálculo reparte el lado al 50 % entre interior y exterior, así que basta con dos resoluciones.

**Fichero** (`leerColeccion`, `serializarColeccion`): JSON legible con `version_esquema` 4 y la lista `grupos`. Solo se lee la versión actual: las anteriores guardaban además los criterios, que ahora son fijos. La lectura comprueba la forma, rechaza las claves desconocidas y da cada error con su ruta dentro del JSON. Los problemas de contenido se comprueban aparte, para que el editor pueda abrir una colección a medio hacer.

**Editor.** Junto al título de la sección, en cursiva, el fichero abierto o «Nueva colección» si no hay ninguno (también con la de ejemplo). Encima de la tabla, una barra en dos líneas con la misma anchura que la tabla: en la primera, solo los botones (nueva, abrir, guardar, guardar como, deshacer y rehacer) y, a la derecha, el aviso de cambios sin guardar; en la segunda, el grupo y su descripción. El desplegable de grupos tiene el aspecto de los demás, pero su caja es un campo con el nombre del grupo elegido, que se renombra escribiendo en él (Enter confirma, Escape deshace); su lista muestra los grupos, con la marca en el elegido, y debajo las acciones de duplicar el grupo (se pasa a la copia con su nombre listo para cambiarlo) y quitarlo, tras preguntar. La tabla, la descripción y los problemas son del grupo elegido, y deshacer y rehacer abarcan toda la colección. El grupo elegido es de la interfaz y no se guarda en el fichero. Debajo, una tabla de tamaño fijo, centrada en la ventana, con un parámetro por fila en el orden del catálogo. A la izquierda, la descripción en dos columnas: los parámetros de un grupo («Desplazamiento vertical de la vía», «Oscilaciones por irregularidades») comparten una celda con la descripción común, algo más ancha que la de cada parámetro (unos 4/3), que tiene como mucho dos líneas; los demás ocupan las dos. Después, el símbolo en notación matemática (MathML) con su unidad ([m] o [°]) alineada a la derecha y los botones de dependencia debajo; nada de esto se edita. Después, la columna V y, en las de valores, el tipo de vía y, debajo, el lado: con tres tipos de vía, seis columnas como máximo. Los números van centrados. Los valores en metros se muestran siempre con tres decimales como mínimo (`0,020`), y si el usuario escribe más no se pierde ninguno (`0,0125`); es solo presentación (`numeroConMinimoDecimales`). Cada rama es una celda combinada que ocupa las columnas a las que se aplica su valor; sin dependencias, una sola celda cubre todas. Los parámetros que dependen de la velocidad tienen una fila por tramo y, en la columna V, sus tramos en una sola línea (`desde ≤ V ≤ hasta`, con el final de hasta tres cifras y los botones para dividir y unir al final), editables como en alineaciones-planta; el último tramo muestra `desde < V < ∞` y su final no se edita; donde el valor no depende de la velocidad, la celda se combina en vertical sobre todos los tramos. Bajo cada parámetro, unos botones activan o quitan cada dependencia, con etiquetas cortas de las traducciones («Vía», «Lado», «Velocidad»). Los botones son siempre coherentes con las celdas: al unir celdas o tramos, el núcleo quita la dependencia que deja de distinguir algo (un criterio de lista con una sola celda, o un criterio de intervalos con un único tramo), allí donde ocurra, y la columna V vuelve a mostrar el guion. Al activar la velocidad, el parámetro empieza con dos tramos, de 0 a 80 y de 80 a infinito, con el mismo valor en los dos.

**Factores de seguridad.** `K` y `k'` no son parámetros del catálogo, porque no tienen árbol de criterios: son dos tablas pequeñas y fijas, que cada grupo guarda en `seguridad` (`modelo.ts`), con sus valores a 0 en un grupo nuevo. `K` es el factor de seguridad del gálibo límite de implantación de obstáculos (*limit installation gauge*) y tiene un valor por dirección (`lateral`, `vertical`) y por punto del contorno (`pt`: punto PT; `otros_altos`: demás puntos con h > h₀; `otros_bajos`: demás puntos con h ≤ h₀). `k'` (`k_pantografo`) es el factor de seguridad del gálibo del pantógrafo y es un único valor. Los valores de la colección `standard` son `K` lateral 1,2 / 1,2 / 1, `K` vertical 1,2 / 1 / 1 y `k'` 1. Las ediciones son `escribirK` y `escribirKPantografo`; como `escribirValor`, solo admiten números positivos (mayores que 0) y rechazan el resto con el código `valor_no_positivo`.

**Editor de factores de seguridad.** Debajo de la tabla de parámetros, dos tablas autónomas, con el mismo marco redondeado que la de parámetros y sus propios encabezados y textos (`seguridad.*` en las traducciones). Juntas ocupan exactamente el ancho de la de parámetros: la de `K` se estira con el sobrante y las dos tienen la misma altura, con la fila de `k'` estirada hasta la de las dos filas de `K`. La primera es la de `K`: descripción y símbolo combinados en dos filas, y después la dirección (lateral, vertical) y tres columnas de valores (punto PT, otros puntos h>h₀, otros puntos h≤h₀). A su derecha, la de `k'`, con la descripción, el símbolo y una única celda de valor; si no caben en una línea, pasa debajo. Se editan como el resto de valores, con el mismo historial de deshacer.

### Colecciones de gálibos

La biblioteca de gálibos de referencia (G1, G2, GA, GB, GC, GEA16...) guarda **colecciones**, como la de parámetros de vía (`src/core/galibos/`). Una colección es un fichero JSON con la doble extensión `.gauge.json` (`version_esquema` 1) con uno o varios **gálibos**, cada uno con un nombre, que lo identifica y no se repite, su **tipo** y sus **puntos**. El tipo es uno de tres, fijos en el programa: `partes_altas`, `partes_bajas` y `pantografo` (en la interfaz, «Partes altas», «Partes bajas» y «Pantógrafo»; *Upper parts*, *Lower parts* y *Pantograph*). El tipo **se fija al crear el gálibo y no se cambia**: es un grupo de gálibos, no una propiedad que se convierta (para pasar un gálibo a otro tipo se crea uno nuevo de ese tipo). Los gálibos de ejemplo son de partes altas. Los nombres son únicos en toda la colección, sea cual sea su tipo. Un gálibo es la mitad derecha de un contorno simétrico respecto al eje de vía: una lista de puntos con `b` (distancia lateral al eje) y `h` (altura sobre el plano de rodadura), en metros, dentro de unos **rangos fijos** que dependen del tipo (`rangos.ts`): la `b` de todos va de 0 a 2 m; la `h` de las partes altas, de 0,4 a 5 m; la de las partes bajas, de 0 a 0,4 m, y la del pantógrafo es mayor que 4 m y menor que 6,5 m. Los extremos valen, salvo en el pantógrafo, y `b` vale 0 en el eje. El contorno se dibuja uniendo los puntos **en el orden de la lista**, de abajo arriba, y se cierra con un último punto **en el eje de vía** (b = 0) a la altura del PT, que no se guarda ni se edita: la aplicación lo deduce (`puntoDelEje`, en `reglas.ts`) y lo muestra como la última fila de la tabla, para tenerlo en cuenta analíticamente, porque en el cálculo se mueve menos que el punto de b > 0 a su altura. El JSON solo guarda los demás puntos. Como se deduce del PT, solo lo tienen las partes altas: en las partes bajas y en el pantógrafo no hay punto del eje, y el último punto de la tabla se une con su simétrico.

**Condiciones de orden** (`orden.ts`), según el tipo, para dar consistencia a la sucesión de puntos: en las **partes altas**, de abajo arriba, la `h` de un punto es igual o mayor que la del anterior; en las **partes bajas**, de afuera hacia adentro, la `b` de un punto es igual o menor que la del anterior, y en el **pantógrafo** no hay condiciones, de momento. La `b` de las partes altas no tiene condición, porque sube de 1,620 a 1,645 m en G1 y en los demás gálibos de ejemplo. Escribir un valor que rompe el orden con el punto anterior o el siguiente se rechaza, y la validación señala el punto que lo rompe con el anterior. La colección de ejemplo (`datos/coleccion-galibos.gauge.json`) trae nueve gálibos y es la que abre la aplicación.

**Nombre de los puntos** (`reglas.ts`). Solo los gálibos de **partes altas** tienen puntos P y PT: en las partes bajas y en el pantógrafo no existen. No se escribe ni se guarda: la aplicación lo determina cada vez que cambia el gálibo, con dos reglas. **P** es el punto más alto de los que tienen la mayor anchura (b máxima), y es el que se usa, por lo general, para calcular el entreeje. **PT** es el que delimita la cara superior del gálibo: de todos los puntos con la mayor altura (h máxima), el más exterior (el de mayor b). Con puntos iguales manda el primero de la lista, los valores que no son números se ignoran, y un mismo punto puede ser P y PT a la vez. Por tanto el JSON solo guarda `b` y `h`, y mover o editar un punto cambia a cuál corresponde cada nombre. Las reglas asociadas a cada gálibo (los datos básicos y la tabla de k_h) son otra cosa y van más abajo.

**Reglas asociadas** (`reglas` en el JSON de cada gálibo, siempre presentes). Son las tablas de valores que usa el cálculo cinemático de ese gálibo (en la norma, *values to be considered for kinematic gauge calculations*). Todo gálibo tiene reglas: un gálibo nuevo empieza con datos propios a 0, que se señalan hasta que se escriben.

- **Datos básicos** (`datosBasicos.ts`, fijos como los parámetros de vía): `L`, `D0`, `I0`, `hc0`, `s0`, `eta0r`, `Dmax`, `Imax`, `Ic`, `lnom`, `lmax`, `Rmin` y `Rvmin`, con el símbolo de la norma (L, D₀, I₀, h_c0, s₀, η₀,r, D_max, I_max, I_c, l_nom, l_max, R_min, R_v min). Van en metros, salvo `eta0r`, en grados, y `s0`, sin unidad. Son números positivos, y **solo `s0` admite una fórmula**, cuya única variable posible es `kh` (k_h), por ejemplo `0.4-0.1*kh`; el resto de datos es numérico. Las fórmulas son las de la sección anterior y se guardan en forma canónica.
- **Datos propios o referencia.** Los datos básicos de un gálibo son propios o una referencia a otro gálibo: `"datos": { "mismos_datos_que": "G1" }`. **El gálibo al que se hace referencia tiene que tener datos propios**, no otra referencia: no hay cadenas, y por tanto no puede haber ciclos (`resolverDatos` lo comprueba, y `galibosReferibles` da a cuáles puede hacer referencia un gálibo: los demás con datos propios, y ninguno si algún otro gálibo hace referencia a él). Se refieren al gálibo por su nombre, así que al renombrarlo se actualizan, y al quitarlo quedan como un problema. Duplicar un gálibo copia la referencia.
- **Tabla de k_h** (`kh`): **no se activa a mano**: un gálibo tiene tabla de k_h si y solo si el `s0` de sus datos (propios, o los del gálibo al que se refiere) lleva `kh`. Al escribir `kh` en un `s0` la tabla aparece (también en los gálibos que hacen referencia a ese), y al escribir en él un número, o una fórmula sin `kh`, desaparece (`normalizarKh`). La tabla es propia de cada gálibo: una referencia comparte los datos básicos, no la tabla de k_h. Como k_h depende de la altura h_CR, que se divide en **horquillas**, `limites` son los extremos de las horquillas, crecientes, y cada uno pertenece a la horquilla de arriba (`h_CR ≥ límite`); `valores` tiene uno más que límites, de la horquilla más baja a la más alta, y cada uno es un número o una fórmula cuya única variable posible es `hCR` (h_CR). Hay al menos un límite. El **dominio** de la tabla es fijo y el usuario no lo cambia: va de 0,4 m (la altura que separa las partes bajas de las altas) a la **cota del PT** (la altura máxima del gálibo, que sale de sus puntos), y los límites caen estrictamente dentro (`dominioKh`). Por eso solo los gálibos de partes altas, que son los que tienen PT, tienen tabla de k_h, y su `s0` no puede llevar `kh` en los demás tipos. Al crearse, su primer límite empieza en el extremo de abajo, y se señala hasta que se cambia. La del ejemplo (GA, tabla 40 de la norma) es `limites: [3.25, 3.88]` y `valores: [0, "(hCR-3.25)/0.63", 1]`: 0 por debajo de 3,25, (h_CR − 3,25)/0,63 entre 3,25 y 3,88, y 1 de 3,88 hacia arriba.
- **Cálculo** (`cinematica.ts`): `valorKh` da k_h a una altura y `valorS0`, s0, que si es una fórmula se evalúa con ese k_h (NaN si hace falta k_h y no hay tabla).
- **Ediciones** (`edicionReglas.ts`): usar datos propios (desde una referencia empiezan como copia de los datos a los que remitía), hacer referencia a otro gálibo, escribir un dato (positivo, y `s0` también una fórmula en `kh`; solo en datos propios), escribir un límite de la tabla de k_h (dentro del dominio, mayor que el anterior y menor que el siguiente) o el valor de una horquilla (un número o una fórmula en `hCR`), y añadir una horquilla por arriba (copia de la última, señalada hasta que se cambie su límite) o quitarla (quedan al menos dos).
- **Validación** (`validacionReglas.ts`): datos que no son números positivos, fórmulas que no se leen, referencias a un gálibo que no existe o que no tiene datos propios, una tabla de k_h que falta o que sobra respecto al `s0` (que la edición no deja, pero un fichero sí), y en la tabla de k_h, límites fuera del dominio o que no crecen, valores que no son un número ni una fórmula en `hCR`, número de valores que no es el de límites más uno, y una tabla en un gálibo que no es de partes altas. Los de una celda se señalan en ella.

**Editor de las reglas** (`src/web/galibos/reglas.ts`): debajo del dibujo y la tabla de puntos, «Reglas asociadas». Un desplegable da el origen de los datos básicos, **«Datos propios» o «Referencia a»**; con «Referencia a» aparece otro desplegable con el gálibo al que se hace referencia (solo los que tienen datos propios), y «Referencia a» está desactivada si no hay ninguno o si otro gálibo hace referencia a este. Debajo, la tabla de los datos básicos como en la norma (símbolo y unidad en la cabecera, una fila de valores; los de una referencia se ven pero no se editan) y, solo si el gálibo tiene tabla de k_h, la tabla (una fila por horquilla, de la más alta a la más baja: `límite ≤ h_CR ≤ cota del PT`, `límite ≤ h_CR < límite` y `0,4 ≤ h_CR < límite`, con el límite editable en la fila en que es el inferior y los dos extremos, 0,4 y la cota del PT, como texto que no se edita) y botones + y − para añadir o quitar una horquilla por arriba. Los números y las fórmulas se escriben con coma o punto; una fórmula que no se lee avisa con el motivo, y las celdas que no valen se marcan en rojo. La lista de problemas agrupa los que se repiten, con su número.

**Ediciones** (`edicion.ts`), como las de parámetros de vía, devuelven una colección nueva y fallan con un código: escribir una coordenada (`escribirCoordenada`, que rechaza un valor fuera del rango del tipo del gálibo o que rompe su orden), añadir al final un punto con las coordenadas del último (`anadirPunto`), quitar el último punto (`quitarUltimoPunto`; siempre quedan al menos dos), y renombrar, duplicar, añadir (de un tipo) y quitar gálibos (siempre queda al menos uno). Un gálibo nuevo tiene dos puntos a 0.

**Validación** (`validacion.ts`): colección sin gálibos, gálibos sin nombre o con el mismo nombre, gálibos con menos de dos puntos, coordenadas que no son números, están fuera del rango de su tipo o rompen su orden (un gálibo nuevo, con los puntos a 0, los tiene fuera de rango hasta que se escriben), y puntos que coinciden con el anterior. El editor señala las celdas y filas con problemas con fondo rojo, y solo muestra la lista de problemas para los que no tienen celda, como en parámetros de vía.

**Fichero** (`leerColeccionGalibos`, `serializarColeccionGalibos`): comprueba la forma, rechaza las claves desconocidas y da cada error con su ruta; la lectura de JSON y la doble extensión son comunes con los parámetros de vía (`src/core/ficheroJson.ts`).

**Geometría del dibujo** (`geometria.ts`, funciones puras): el contorno completo (la mitad guardada y su simétrica, sin repetir el punto del eje) y el **rango del dibujo**, fijo para cada tipo: 2 m a cada lado del eje de vía y de 0 a 5 m de alto, salvo en el pantógrafo, que llega a 6,5 m para que quepa su rango de alturas.

**Zoom** (`vista.ts`, funciones puras): la vista es la parte del dibujo que se ve, con la proporción de la vista completa (el rango con un margen para los números de los ejes). Ampliar la deja fijo el punto que está bajo el ratón; la ampliación va de 1 (todo el dibujo) a 10, y la vista nunca se sale del dibujo. El SVG solo aplica la vista a su `viewBox`, sin repintarse, y se conserva al cambiar de gálibo o editar un punto (salvo al pasar a un tipo cuyo rango de dibujo es distinto, que vuelve a ver todo). Los números, las letras y los puntos **no cambian de tamaño con el zoom**: se dan en píxeles de pantalla, multiplicados por los metros que ocupa un píxel con la vista actual (`metrosPorPixel`), y también lo hacen sus desplazamientos respecto al punto; el grosor de las líneas tampoco cambia (`vector-effect`).

**Editor** (`src/web/galibos/`). Como el de parámetros de vía: junto al título, el fichero abierto; una barra con los botones (nueva, abrir, guardar, guardar como, deshacer y rehacer) y el aviso de cambios sin guardar, y debajo el desplegable editable de gálibos (el mismo componente que el de grupos, `src/web/componentes/selectorGrupo.ts`, con la caja mucho más estrecha porque solo lleva nombres cortos) Delante de él va el desplegable del **tipo**, que elige el grupo de gálibos: el de gálibos solo enseña los de ese tipo, y cambiar de tipo no cambia ni borra ningún gálibo, solo pasa al primero del grupo (la interfaz recuerda el tipo y el gálibo elegidos, no el fichero). Si no hay ninguno del tipo elegido, la sección lo dice y ofrece crear el primero (también hay «Nuevo gálibo» en el desplegable de gálibos, que crea uno del tipo elegido). Debajo, a la izquierda, el dibujo del gálibo elegido en SVG y, a la derecha, la tabla de sus puntos. El dibujo no se edita: es el gálibo completo sobre una cuadrícula cada 0,5 m, con el eje de vía discontinuo, el eje h = 0 como una línea más de la cuadrícula (sin más grosor), en las partes altas y bajas la línea h = 0,4 marcada y rotulada (la altura que separa unas de otras, `alturaMarcada`) y los puntos numerados como las filas de la tabla. Todos los puntos son círculos huecos del mismo tamaño, tengan nombre o no; a la derecha de cada uno va su número en negrita y, si lo tiene, su nombre entre paréntesis (`7 (PT)`), con el mismo color y grosor; el punto de la fila en la que está el cursor o el foco se resalta. Tiene zoom: la rueda del ratón amplía o reduce alrededor del puntero, arrastrar con el botón izquierdo desplaza el dibujo ampliado, doble clic vuelve a verlo entero, y en la esquina superior derecha hay dos botones + y −. La tabla tiene una fila por punto con su número, el nombre del punto (solo se muestra: `P`, `PT`, `P/PT` o un guion, en una columna estrecha sin título) y `b` y `h` (editables, con tres decimales como mínimo sin perder los que se escriban de más); la última fila es el punto del eje, deducido y no editable, en cursiva. Los botones + y − van una sola vez, en una barra encima de la cabecera de la tabla, que no tiene más columnas que esas cuatro: el + añade una fila al final y el − borra la última. Deshacer y rehacer abarcan toda la colección, y el gálibo elegido es de la interfaz y no se guarda.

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
- **Versiones.** Compilaciones de desarrollo en cada cambio (`1.0.0-dev.<fecha>.<commit>`), alfas en los hitos (`v1.0.0-alpha.N`), betas (`v1.0.0-beta.N`) y estables (`v1.0.0`). Las alfas y betas se publican como pre-release. El trabajo diario se hace directamente en `main`; solo se abre una rama para un experimento que quizá se descarte o un cambio grande que deje la aplicación a medias durante varios commits, o una rama `release/X.Y` si hay que estabilizar una beta mientras sigue el desarrollo.
- **Publicación.** Las versiones de prueba se compilan para Windows desde Linux en la propia sesión, con cargo-xwin (`scripts/instalador-windows.sh`), sin gastar minutos de GitHub Actions. Las versiones que se publican las compila GitHub Actions en Windows y crea la Release, solo al subir a `main` o a mano; la comprobación de la versión corre en Linux para no arrancar una máquina Windows en vano. Esta sesión no puede crear Releases ni subir etiquetas.
- **Actualizaciones** con el actualizador de Tauri desde GitHub Releases, con canales: estable por defecto, beta opcional y desarrollo solo para el desarrollador. El actualizador exige firmar los paquetes con una clave propia, distinta de la firma de código, que se guardará como secreto de GitHub. Mientras el repositorio sea privado, sus versiones no se pueden descargar sin credenciales y no se incluye ningún token en la aplicación, así que las actualizaciones automáticas se activarán al hacerlo público.
- **Firma de código**, pendiente (sección 14). Sin firma, SmartScreen muestra "Windows protegió su PC" con "Unknown publisher" en la primera instalación, y en el equipo corporativo permite continuar con "Run anyway".
  - La firma afecta al instalador y al ejecutable de la aplicación, que se ejecuta en cada arranque.
  - SmartScreen se basa en la reputación. Sin firma, va ligada a cada fichero y cada versión nueva empieza de cero. Con firma, va ligada al certificado y se conserva entre versiones, aunque un certificado nuevo puede mostrar el aviso hasta acumular descargas.
  - Las actualizaciones que descarga la propia aplicación no pasan por SmartScreen.
  - Opciones: firma gratuita de SignPath Foundation, que exige repositorio público y su certificado probablemente ya tiene reputación (a comprobar); certificado de Certum para código abierto, de pago pero barato (condiciones a confirmar); Azure Artifact Signing, unos 10 dólares al mes, descartado por coste; envío del instalador a Microsoft para retirar el aviso de un fichero concreto; autorización del departamento de IT por huella o certificado, para uso dentro de una empresa.
  - Plan: sin firma durante el desarrollo; al hacer público el repositorio se solicita SignPath, y si el aviso persiste se valora Certum.

## 11. Idiomas

La interfaz empieza en español, pero ya es multi-idioma (`src/web/i18n/`):

- **Un fichero de traducción por idioma**, con las mismas claves: `es.json` (idioma de partida) y `en.json`. El código solo usa claves (`t('barra.guardar')`); si a un idioma le falta un texto, se usa el español.
- **Terminología oficial de EN 15273 en cada idioma.** En español, la de la versión UNE-EN (por ejemplo, «Desplazamiento de vía», «Desviación del peralte», «Oscilaciones por irregularidades»); en inglés, la de EN 15273 («Lateral track position», «Cross level variation», «Oscillations»). Las descripciones de los parámetros y las notas de sus símbolos («solidario», *attached*) están en `parametrosVia`.
- **Números según el idioma**: el separador decimal es un texto más de la traducción (`formato.separadorDecimal`). Se leen siempre con coma o con punto.
- **Los códigos de error y de problema** del núcleo y de la parte de escritorio se traducen en la interfaz.
- **`tests/traducciones.test.ts`** exige que todos los idiomas tengan las mismas claves, los mismos datos entre llaves y ningún texto vacío, y que cada parámetro del catálogo y cada código del núcleo tenga texto. Un texto nuevo sin traducir hace fallar las pruebas.
- **Idioma elegido**: se cambia en la sección de configuración y se recuerda en el almacenamiento de la ventana (pasará al JSON de configuración). Al cambiarlo, la aplicación rehace todas las secciones en el idioma nuevo sin recargar la página y vuelve a la que estaba a la vista; lo que una sección no puede perder (en el editor, la colección, su historial y su fichero) vive fuera de ella y pasa a la sección nueva, así que no se pierde nada sin guardar.

## 12. Licencia

AGPL-3.0. El repositorio es privado hasta que la aplicación esté lista para producción, y entonces se hará público con todo su historial. No se suben datos de proyectos reales ni de clientes.

## 13. Por qué Tauri

Antes de escribir la aplicación se probaron dos arquitecturas en un equipo personal y en el corporativo. La primera, un servidor local con la interfaz en el navegador, falló en los diálogos de abrir y guardar: los abría un proceso en segundo plano, y Windows no los dejaba aparecer delante ni con soluciones rebuscadas. Tauri los abre desde la propia ventana, así que funcionan como en cualquier programa, y además evita el servidor, el puerto y el control de pestañas. El coste es un ejecutable propio que conviene firmar y algo de Rust en la parte de escritorio. El código de aquellas pruebas queda solo en el historial de Git.

## 14. Decisiones pendientes

- Alcance de la primera versión (sección 3).
- Formato de la biblioteca de contornos de referencia y sus reglas, y de la tabla de `K` y `k`.
- Extensiones de los ficheros de trabajo y de la biblioteca de contornos (las colecciones de parámetros de vía usan `.track.json`).
- Qué contornos, reglas y parámetros de vía se distribuyen con la aplicación.
- Firma del código (sección 10).
