// Servidor local de la prueba de entorno de la app de gálibos.
// Sin dependencias: solo módulos de Node. Escucha únicamente en 127.0.0.1.
import http from 'node:http';
import { readFile, writeFile, rename, mkdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const VERSION = '0.9.0';
const HOST = '127.0.0.1';
// Puerto fijo: solo un proceso puede escuchar en él, así que hace de cerrojo de instancia única.
const PUERTO = 47815;
const EXTENSION = '.galprueba';
const ESPERA_OTRA_INSTANCIA_MS = 5000;
const ES_WINDOWS = process.platform === 'win32';
const OCULTO = process.argv.includes('--oculto');

const DIR_APP = path.dirname(fileURLToPath(import.meta.url));
const DIR_DATOS = path.join(process.env.LOCALAPPDATA ?? os.homedir(), 'GalibosPrueba');
const FICHERO_INSTANCIA = path.join(DIR_DATOS, 'instancia.json');
const FICHERO_REGISTRO = path.join(DIR_DATOS, 'registro.txt');

// ---------- utilidades ----------

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function registrar(texto) {
  const linea = `${new Date().toISOString()}  ${texto}`;
  console.log(linea);
  try { await writeFile(FICHERO_REGISTRO, linea + '\n', { flag: 'a' }); } catch { /* sin registro */ }
}

/** Sustituye las carpetas del usuario por variables, para no mostrar el nombre de usuario. */
function abreviar(ruta) {
  if (!ruta) return ruta;
  const pares = [
    ['LOCALAPPDATA', process.env.LOCALAPPDATA],
    ['APPDATA', process.env.APPDATA],
    ['OneDrive', process.env.OneDrive],
    ['USERPROFILE', process.env.USERPROFILE ?? os.homedir()],
  ];
  for (const [nombre, valor] of pares) {
    if (valor && ruta.toLowerCase().startsWith(valor.toLowerCase())) {
      return `%${nombre}%` + ruta.slice(valor.length);
    }
  }
  return ruta;
}

function abrirNavegador(url) {
  const [orden, args] = ES_WINDOWS
    ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]]
    : ['xdg-open', [url]];
  const fallo = (e) => registrar(`No se pudo abrir el navegador: ${e.message}`);
  try {
    const hijo = spawn(orden, args, { detached: true, stdio: 'ignore' });
    hijo.on('error', fallo); // el fallo al lanzar llega de forma asíncrona
    hijo.unref();
  } catch (e) {
    fallo(e);
  }
  registrar(`Dirección de la página: ${url}`); // sin consola visible, queda en el registro
}

const urlDe = ({ puerto, token }) => `http://${HOST}:${puerto}/?t=${token}`;

// ---------- instancia única ----------

/** Devuelve los datos del servidor en marcha si responde, o null. */
async function instanciaViva() {
  try {
    const inst = JSON.parse(await readFile(FICHERO_INSTANCIA, 'utf8'));
    const r = await fetch(`http://${HOST}:${inst.puerto}/api/ping`, {
      headers: { 'x-token': inst.token },
      signal: AbortSignal.timeout(1500),
    });
    return r.ok ? inst : null;
  } catch {
    return null;
  }
}

/** Espera a que otro proceso que está arrancando termine de poner en marcha su servidor. */
async function esperarInstancia(limiteMs) {
  for (const fin = Date.now() + limiteMs; Date.now() < fin; await espera(250)) {
    const inst = await instanciaViva();
    if (inst) return inst;
  }
  return null;
}

async function avisarReapertura(inst) {
  await fetch(`http://${HOST}:${inst.puerto}/api/reapertura`, {
    method: 'POST',
    headers: { 'x-token': inst.token },
    signal: AbortSignal.timeout(1500),
  }).catch(() => {});
}

async function apagarInstancia() {
  const inst = await instanciaViva();
  if (!inst) return;
  await fetch(`http://${HOST}:${inst.puerto}/api/apagar`, {
    method: 'POST',
    headers: { 'x-token': inst.token },
    signal: AbortSignal.timeout(3000),
  }).catch(() => {});
  await espera(800);
}

/** Lanza este mismo script como proceso oculto e independiente. Devuelve false si no se pudo. */
function relanzarOculto() {
  return new Promise((resolve) => {
    const hijo = spawn(process.execPath, [fileURLToPath(import.meta.url), '--oculto'],
      { detached: true, windowsHide: true, stdio: 'ignore' });
    hijo.once('spawn', () => { hijo.unref(); resolve(true); });
    hijo.once('error', (e) => { registrar(`No se pudo relanzar oculto: ${e.message}`); resolve(false); });
  });
}

// ---------- diálogos nativos de Windows mediante PowerShell ----------

const LIMITE_DIALOGO_MS = 120000;
const ARGUMENTOS_POWERSHELL = ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand'];

function codificar(script) {
  return Buffer.from('[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n' + script, 'utf16le')
    .toString('base64');
}

/**
 * Ejecuta un programa y recoge su salida. Con `ocultar`, Node pide a Windows que la primera ventana
 * del proceso se muestre oculta; si esa ventana es un diálogo, queda invisible (fallo de la 0.1.0).
 */
function ejecutar(programa, args, { ocultar, limiteMs = 30000 }) {
  return new Promise((resolve) => {
    if (!ES_WINDOWS) return resolve({ error: 'Los diálogos nativos solo existen en Windows' });
    execFile(programa, args,
      { windowsHide: ocultar, timeout: limiteMs, encoding: 'utf8', maxBuffer: 1 << 20 },
      (err, stdout, stderr) => {
        const salida = (stdout ?? '').trim();
        if (!err) return resolve({ salida });
        const agotado = err.killed ? `Sin respuesta en ${limiteMs / 1000} s: el diálogo no llegó a verse. ` : '';
        resolve({ error: (agotado + (stderr || err.message)).trim() });
      });
  });
}

function powershell(script, opciones = {}) {
  return ejecutar('powershell.exe', [...ARGUMENTOS_POWERSHELL, codificar(script)], { ocultar: true, ...opciones });
}

// Cómo recibe el script la orden ($orden: tipo y siempreDelante).
const ordenFija = (tipo, siempreDelante) =>
  `$orden = [pscustomobject]@{ tipo = '${tipo}'; siempreDelante = $${siempreDelante} }`;
// En reserva: PowerShell avisa de que está listo y espera la orden por la entrada estándar.
// Si el servidor desaparece, la entrada se cierra y el proceso termina solo.
const ORDEN_POR_ENTRADA = `M 'listo'
$linea = [Console]::In.ReadLine()
if ($null -eq $linea) { exit }
$orden = $linea | ConvertFrom-Json
M 'orden'`;

// El script escribe marcas de tiempo "T:fase:milisegundos" para medir cada fase, y la ruta elegida
// como "RUTA:...". PowerShell se lanza oculto, y Windows oculta también la primera ventana que
// muestre el proceso; por eso, antes del diálogo se muestra y se oculta un formulario transparente
// que "gasta" esa orden (sin él, el diálogo quedaría invisible, prueba 0.1.0). Con siempreDelante,
// ese formulario se vuelve a mostrar siempre encima y hace de propietario del diálogo, para que
// aparezca delante del navegador; sin él, el diálogo puede quedar detrás.
function scriptDialogo(recibirOrden) {
  return `
$ErrorActionPreference = 'Stop'
function M($fase) { [Console]::Out.WriteLine("T:\${fase}:" + [DateTimeOffset]::Now.ToUnixTimeMilliseconds()) }
[Console]::Out.WriteLine("T:proceso:" + ([DateTimeOffset](Get-Process -Id $PID).StartTime).ToUnixTimeMilliseconds())
M 'inicio'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
M 'forms'
${recibirOrden}
if ($orden.tipo -eq 'guardar') {
  $d = New-Object System.Windows.Forms.SaveFileDialog
  $d.Title = 'Guardar proyecto de prueba'
  $d.FileName = 'prueba${EXTENSION}'
  $d.OverwritePrompt = $true
  $d.Filter = 'Proyecto de prueba (*${EXTENSION})|*${EXTENSION}'
} else {
  $d = New-Object System.Windows.Forms.OpenFileDialog
  $d.Title = 'Abrir proyecto de prueba'
  $d.Filter = 'Proyecto de prueba (*${EXTENSION})|*${EXTENSION}|Todos los ficheros (*.*)|*.*'
}
$d.InitialDirectory = [Environment]::GetFolderPath('MyDocuments')
$senuelo = New-Object System.Windows.Forms.Form -Property @{
  ShowInTaskbar = $false; FormBorderStyle = 'None'; Opacity = 0
  StartPosition = 'CenterScreen'; Size = New-Object System.Drawing.Size(1, 1)
}
$senuelo.Show(); $senuelo.Hide()
M 'dialogo'
if ($orden.siempreDelante) {
  $senuelo.TopMost = $true; $senuelo.Show(); $senuelo.Activate()
  $resultado = $d.ShowDialog($senuelo)
} else {
  $resultado = $d.ShowDialog()
}
if ($resultado -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.WriteLine('RUTA:' + $d.FileName) }
$senuelo.Dispose()
`;
}

/** Separa las marcas de tiempo y la ruta de la salida del script. */
function leerSalida(salida) {
  const marcas = {};
  let ruta = null;
  for (const linea of salida.split(/\r?\n/)) {
    const t = /^T:(\w+):(\d+)$/.exec(linea);
    if (t) marcas[t[1]] = Number(t[2]);
    else if (linea.startsWith('RUTA:')) ruta = linea.slice(5);
  }
  return { marcas, ruta };
}

/** Método actual: un PowerShell nuevo en cada clic. */
async function dialogoDirecto(tipo, siempreDelante) {
  const t0 = Date.now();
  const r = await powershell(scriptDialogo(ordenFija(tipo, siempreDelante)), { limiteMs: LIMITE_DIALOGO_MS });
  if (r.error) return { error: r.error };
  const { marcas: m, ruta } = leerSalida(r.salida);
  return {
    ruta,
    tiempos: {
      total: m.dialogo - t0,
      lanzar: m.proceso - t0,
      powershell: m.inicio - m.proceso,
      forms: m.forms - m.inicio,
      dialogo: m.dialogo - m.forms,
    },
  };
}

// Método en reserva: siempre hay un PowerShell ya arrancado, con Windows Forms cargado, esperando la
// orden. Tras cada diálogo termina y se prepara otro.
let reserva = null;

function prepararReserva() {
  if (!ES_WINDOWS) return null;
  const hijo = spawn('powershell.exe', [...ARGUMENTOS_POWERSHELL, codificar(scriptDialogo(ORDEN_POR_ENTRADA))],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  const r = { hijo, salida: '', error: '', preparada: false };
  hijo.stdout.setEncoding('utf8');
  hijo.stderr.setEncoding('utf8');
  hijo.stderr.on('data', (d) => { r.error += d; });
  r.listo = new Promise((resolve) => {
    hijo.stdout.on('data', (d) => {
      r.salida += d;
      if (!r.preparada && r.salida.includes('T:listo:')) { r.preparada = true; resolve(true); }
    });
    hijo.once('error', (e) => { r.error += e.message; resolve(false); });
    hijo.once('exit', () => resolve(false));
  });
  r.fin = new Promise((resolve) => hijo.once('close', resolve));
  reserva = r;
  return r;
}

async function dialogoEnReserva(tipo, siempreDelante) {
  const r = reserva ?? prepararReserva();
  if (!r) return { error: 'Los diálogos nativos solo existen en Windows' };
  reserva = null;
  const tPeticion = Date.now();
  const estabaPreparada = r.preparada;
  if (!(await r.listo)) {
    prepararReserva();
    return { error: `La reserva de PowerShell no llegó a estar lista. ${r.error}`.trim() };
  }
  r.hijo.stdin.write(JSON.stringify({ tipo, siempreDelante }) + '\n');
  const limite = setTimeout(() => r.hijo.kill(), LIMITE_DIALOGO_MS);
  await r.fin;
  clearTimeout(limite);
  prepararReserva();
  const { marcas: m, ruta } = leerSalida(r.salida);
  if (!m.dialogo) return { error: `El diálogo no llegó a abrirse. ${r.error}`.trim() };
  return { ruta, tiempos: { total: m.dialogo - tPeticion, estabaPreparada } };
}

const MODOS_DIALOGO = { directo: dialogoDirecto, reserva: dialogoEnReserva };

// ---------- ficheros ----------

function comprobarRuta(ruta) {
  if (typeof ruta !== 'string' || !path.isAbsolute(ruta)) throw new Error('Ruta no válida');
  if (path.extname(ruta).toLowerCase() !== EXTENSION) {
    throw new Error(`En esta prueba solo se usan ficheros ${EXTENSION}`);
  }
}

/** Escribe en un temporal y lo renombra, reintentando si OneDrive u otro proceso bloquea el fichero. */
async function escribirAtomico(ruta, contenido) {
  const temporal = `${ruta}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await writeFile(temporal, contenido, 'utf8');
  for (let intento = 1; ; intento++) {
    try {
      await rename(temporal, ruta);
      return intento;
    } catch (e) {
      const bloqueo = ['EBUSY', 'EPERM', 'EACCES'].includes(e.code);
      if (!bloqueo || intento >= 6) {
        await unlink(temporal).catch(() => {});
        throw e;
      }
      await espera(250 * intento);
    }
  }
}

// ---------- API ----------

let reaperturas = 0;

// Ventana única: solo la ventana activa puede abrir diálogos y leer o escribir ficheros. El navegador ya
// desactiva las demás pestañas del mismo navegador; esto cubre dos navegadores distintos a la vez.
let ventanaActiva = null;
let cambiosDeVentana = 0;
let rechazosDeVentana = 0;
const RUTAS_DE_VENTANA_ACTIVA = new Set(['POST /api/dialogo', 'POST /api/escribir', 'POST /api/leer']);
let dialogoAbierto = false;
let servidor;

const rutas = {
  'GET /api/ping': async () => ({ ok: true, version: VERSION }),

  'GET /api/info': async () => ({
    versionPrueba: VERSION,
    modo: OCULTO ? 'oculto' : 'con ventana',
    reaperturas,
    cambiosDeVentana,
    rechazosDeVentana,
    node: process.version,
    ejecutable: abreviar(process.execPath),
    carpetaApp: abreviar(DIR_APP),
    carpetaDatos: abreviar(DIR_DATOS),
    sistema: `${os.version()} (${os.release()}, ${process.arch})`,
    oneDrive: process.env.OneDrive ? abreviar(process.env.OneDrive) : null,
    proxyEnVariables: Boolean(process.env.HTTPS_PROXY || process.env.HTTP_PROXY),
  }),

  'GET /api/powershell': async () => {
    const r = await powershell('Write-Output $ExecutionContext.SessionState.LanguageMode');
    if (r.error) return { modo: null, error: r.error };
    return { modo: r.salida || null, error: null };
  },

  'POST /api/dialogo': async ({ tipo, siempreDelante, modo }) => {
    if (tipo !== 'guardar' && tipo !== 'abrir') throw new Error('Tipo de diálogo desconocido');
    if (typeof siempreDelante !== 'boolean') throw new Error('Falta siempreDelante');
    const abrirDialogo = MODOS_DIALOGO[modo];
    if (!abrirDialogo) throw new Error('Modo de diálogo desconocido');
    if (dialogoAbierto) throw new Error('Ya hay un diálogo abierto');
    dialogoAbierto = true;
    const r = await abrirDialogo(tipo, siempreDelante).finally(() => { dialogoAbierto = false; });
    if (r.error) return { ruta: null, error: r.error };
    return { ruta: r.ruta, rutaAbreviada: abreviar(r.ruta), tiempos: r.tiempos };
  },

  'POST /api/escribir': async ({ ruta, contenido }) => {
    comprobarRuta(ruta);
    await mkdir(path.dirname(ruta), { recursive: true });
    const intentos = await escribirAtomico(ruta, contenido);
    const leido = await readFile(ruta, 'utf8');
    return { intentos, verificado: leido === contenido, bytes: Buffer.byteLength(contenido) };
  },

  'POST /api/leer': async ({ ruta }) => {
    comprobarRuta(ruta);
    return { contenido: await readFile(ruta, 'utf8') };
  },

  'GET /api/internet': async () => {
    const inicio = Date.now();
    try {
      const r = await fetch('https://api.github.com/repos/nodejs/node/releases/latest', {
        headers: { 'user-agent': 'prueba-entorno', accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(8000),
      });
      const datos = r.ok ? await r.json() : null;
      return { ok: r.ok, estado: r.status, version: datos?.tag_name ?? null, ms: Date.now() - inicio };
    } catch (e) {
      return { ok: false, error: e.cause?.code ?? e.name ?? e.message, ms: Date.now() - inicio };
    }
  },

  'POST /api/activar': async ({ ventana }) => {
    if (typeof ventana !== 'string' || !ventana) throw new Error('Falta la ventana');
    if (ventana !== ventanaActiva) cambiosDeVentana++;
    ventanaActiva = ventana;
    return { ok: true };
  },

  'POST /api/reapertura': async () => {
    reaperturas++;
    return { ok: true };
  },

  'POST /api/apagar': async () => {
    setTimeout(() => apagar('a petición del usuario'), 100);
    return { ok: true };
  },
};

function enviar(res, estado, cuerpo, tipo = 'application/json; charset=utf-8') {
  res.writeHead(estado, { 'content-type': tipo, 'cache-control': 'no-store' });
  res.end(typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo));
}

async function leerCuerpo(req) {
  let texto = '';
  for await (const trozo of req) {
    texto += trozo;
    if (texto.length > 5e6) throw new Error('Petición demasiado grande');
  }
  return texto ? JSON.parse(texto) : {};
}

function crearManejador(token, puerto) {
  const hostsValidos = [`${HOST}:${puerto}`, `localhost:${puerto}`];
  return async (req, res) => {
    // Evita que una web externa use el servidor mediante "DNS rebinding".
    if (!hostsValidos.includes(req.headers.host)) return enviar(res, 403, { error: 'Host no permitido' });
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (req.method === 'GET' && url.pathname === '/') {
      const html = await readFile(path.join(DIR_APP, 'index.html'), 'utf8');
      return enviar(res, 200, html, 'text/html; charset=utf-8');
    }

    const clave = `${req.method} ${url.pathname}`;
    const ruta = rutas[clave];
    if (!ruta) return enviar(res, 404, { error: 'No encontrado' });
    if (req.headers['x-token'] !== token) return enviar(res, 403, { error: 'Token no válido' });
    const origen = req.headers.origin;
    if (origen && !hostsValidos.some((h) => origen === `http://${h}`)) {
      return enviar(res, 403, { error: 'Origen no permitido' });
    }
    if (RUTAS_DE_VENTANA_ACTIVA.has(clave) && req.headers['x-ventana'] !== ventanaActiva) {
      rechazosDeVentana++;
      return enviar(res, 409, { error: 'La app está abierta en otra ventana', codigo: 'VENTANA_INACTIVA' });
    }

    try {
      const cuerpo = req.method === 'POST' ? await leerCuerpo(req) : {};
      enviar(res, 200, await ruta(cuerpo));
    } catch (e) {
      registrar(`Error en ${url.pathname}: ${e.message}`);
      enviar(res, 500, { error: e.message, codigo: e.code ?? null });
    }
  };
}

/** Escucha en el puerto fijo. Devuelve null si ya está ocupado (normalmente, por otro servidor nuestro). */
function escuchar(token) {
  return new Promise((resolve, reject) => {
    const s = http.createServer(crearManejador(token, PUERTO));
    s.once('error', (e) => (e.code === 'EADDRINUSE' ? resolve(null) : reject(e)));
    s.listen(PUERTO, HOST, () => resolve(s));
  });
}

async function apagar(motivo) {
  await registrar(`Servidor detenido (${motivo})`);
  await unlink(FICHERO_INSTANCIA).catch(() => {});
  reserva?.hijo.kill();
  servidor?.close();
  process.exit(0);
}

// ---------- arranque ----------

async function abrirExistente(inst) {
  await registrar('Ya había un servidor en marcha: se abre el navegador');
  await avisarReapertura(inst);
  abrirNavegador(urlDe(inst));
}

async function main() {
  await mkdir(DIR_DATOS, { recursive: true });

  if (process.argv.includes('--apagar')) {
    await apagarInstancia();
    return;
  }

  const existente = await instanciaViva();
  if (existente) return abrirExistente(existente);

  // El acceso directo abre una consola; el servidor de verdad corre en un proceso oculto.
  if (!OCULTO && (await relanzarOculto())) return;

  const token = crypto.randomBytes(24).toString('hex');
  servidor = await escuchar(token);
  if (!servidor) {
    // Otro clic ganó el puerto: se espera a que su servidor responda y se abre el navegador.
    const otro = await esperarInstancia(ESPERA_OTRA_INSTANCIA_MS);
    if (otro) return abrirExistente(otro);
    await registrar(`El puerto ${PUERTO} está ocupado por otra aplicación: no se puede arrancar`);
    return;
  }
  await writeFile(FICHERO_INSTANCIA, JSON.stringify({ puerto: PUERTO, token, pid: process.pid }));
  await registrar(`Servidor ${VERSION} en http://${HOST}:${PUERTO} (Node ${process.version}, ${OCULTO ? 'oculto' : 'con ventana'})`);
  abrirNavegador(urlDe({ puerto: PUERTO, token }));
  prepararReserva();
  process.on('SIGINT', () => apagar('Ctrl+C'));
}

main().catch(async (e) => {
  await registrar(`Error al arrancar: ${e.stack ?? e.message}`);
  if (OCULTO) process.exit(1);
  console.error('\nNo se pudo arrancar el servidor. Pulsa Intro para cerrar.');
  process.stdin.once('data', () => process.exit(1));
});
