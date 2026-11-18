// Servidor local de la prueba de entorno de la app de gálibos.
// Sin dependencias: solo módulos de Node. Escucha únicamente en 127.0.0.1.
import http from 'node:http';
import { readFile, writeFile, rename, mkdir, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const VERSION = '0.3.0';
const HOST = '127.0.0.1';
const PUERTO_BASE = 47815;
const PUERTOS_A_PROBAR = 20;
const EXTENSION = '.galprueba';
const SIN_LATIDO_MS = 3 * 60 * 1000; // el navegador frena los temporizadores de pestañas ocultas
const ES_WINDOWS = process.platform === 'win32';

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
  console.log(`\nSi el navegador no se abre, copia esta dirección:\n${url}\n`);
}

const urlDe = ({ puerto, token }) => `http://${HOST}:${puerto}/?t=${token}`;

// ---------- instancia única ----------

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

// ---------- diálogos nativos: PowerShell (referencia) y Zenity ----------

const ZENITY = path.join(DIR_APP, '..', 'zenity', 'zenity.exe');
const LIMITE_DIALOGO_MS = 120000;

/**
 * Ejecuta un programa y recoge su salida. Con `ocultar`, Node pide a Windows que la primera ventana
 * del proceso se muestre oculta; si esa ventana es un diálogo, queda invisible (fallo de la 0.1.0).
 * `cancelado` es el código de salida con el que el programa indica que el usuario canceló.
 */
function ejecutar(programa, args, { ocultar, limiteMs = 30000, cancelado = null }) {
  return new Promise((resolve) => {
    if (!ES_WINDOWS) return resolve({ error: 'Los diálogos nativos solo existen en Windows' });
    execFile(programa, args,
      { windowsHide: ocultar, timeout: limiteMs, encoding: 'utf8', maxBuffer: 1 << 20 },
      (err, stdout, stderr) => {
        const salida = (stdout ?? '').trim();
        if (!err) return resolve({ salida });
        if (cancelado !== null && err.code === cancelado && !stderr) return resolve({ salida: '' });
        const agotado = err.killed ? `Sin respuesta en ${limiteMs / 1000} s: el diálogo no llegó a verse. ` : '';
        resolve({ error: (agotado + (stderr || err.message)).trim() });
      });
  });
}

function powershell(script, opciones = {}) {
  const codificado = Buffer.from(
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n' + script, 'utf16le').toString('base64');
  return ejecutar('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', codificado],
    { ocultar: true, ...opciones });
}

// Método A (referencia de la 0.2.0): PowerShell oculto, con un formulario transparente que "gasta"
// la orden de ocultar y sirve de propietario siempre encima. Funciona, pero se ve borroso con escalado
// de pantalla y lanzar PowerShell con un script codificado puede alertar a un antivirus corporativo.
function scriptPowershell(tipo) {
  const clase = tipo === 'guardar' ? 'SaveFileDialog' : 'OpenFileDialog';
  const titulo = tipo === 'guardar' ? 'Guardar proyecto de prueba' : 'Abrir proyecto de prueba';
  const extra = tipo === 'guardar'
    ? `$d.FileName = 'prueba${EXTENSION}'; $d.OverwritePrompt = $true`
    : `$d.Filter = $d.Filter + '|Todos los ficheros (*.*)|*.*'`;
  return `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
$d = New-Object System.Windows.Forms.${clase}
$d.Title = '${titulo}'
$d.Filter = 'Proyecto de prueba (*${EXTENSION})|*${EXTENSION}'
$d.InitialDirectory = [Environment]::GetFolderPath('MyDocuments')
${extra}
$propietario = New-Object System.Windows.Forms.Form -Property @{
  TopMost = $true; ShowInTaskbar = $false; FormBorderStyle = 'None'; Opacity = 0
  StartPosition = 'CenterScreen'; Size = New-Object System.Drawing.Size(1, 1)
}
$propietario.Show(); $propietario.Hide(); $propietario.Show(); $propietario.Activate()
if ($d.ShowDialog($propietario) -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $d.FileName }
$propietario.Dispose()
`;
}

// Métodos Z1 y Z2: Zenity (github.com/ncruces/zenity), que muestra el diálogo moderno de Windows
// con escalado de pantalla nítido. Z1 lo lanza sin ocultar (comparte la consola del servidor) y Z2 oculto.
function argumentosZenity(tipo) {
  const filtro = `--file-filter=Proyecto de prueba | *${EXTENSION}`;
  return tipo === 'guardar'
    ? ['--file-selection', '--save', '--confirm-overwrite', '--title=Guardar proyecto de prueba',
       `--filename=prueba${EXTENSION}`, filtro]
    : ['--file-selection', '--title=Abrir proyecto de prueba', filtro, '--file-filter=Todos los ficheros | *'];
}

const METODOS_DIALOGO = {
  A: (tipo) => powershell(scriptPowershell(tipo), { limiteMs: LIMITE_DIALOGO_MS }),
  Z1: (tipo) => ejecutar(ZENITY, argumentosZenity(tipo), { ocultar: false, limiteMs: LIMITE_DIALOGO_MS, cancelado: 1 }),
  Z2: (tipo) => ejecutar(ZENITY, argumentosZenity(tipo), { ocultar: true, limiteMs: LIMITE_DIALOGO_MS, cancelado: 1 }),
};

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

let ultimoLatido = Date.now();
let dialogoAbierto = false;
let servidor;

const rutas = {
  'GET /api/ping': async () => ({ ok: true, version: VERSION }),

  'GET /api/info': async () => ({
    versionPrueba: VERSION,
    node: process.version,
    ejecutable: abreviar(process.execPath),
    carpetaApp: abreviar(DIR_APP),
    carpetaDatos: abreviar(DIR_DATOS),
    sistema: `${os.version()} (${os.release()}, ${process.arch})`,
    zenity: existsSync(ZENITY) ? abreviar(ZENITY) : null,
    oneDrive: process.env.OneDrive ? abreviar(process.env.OneDrive) : null,
    proxyEnVariables: Boolean(process.env.HTTPS_PROXY || process.env.HTTP_PROXY),
  }),

  'GET /api/powershell': async () => {
    const r = await powershell('Write-Output $ExecutionContext.SessionState.LanguageMode');
    if (r.error) return { modo: null, error: r.error };
    return { modo: r.salida || null, error: null };
  },

  'POST /api/dialogo': async ({ tipo, metodo }) => {
    if (tipo !== 'guardar' && tipo !== 'abrir') throw new Error('Tipo de diálogo desconocido');
    const abrir = METODOS_DIALOGO[metodo];
    if (!abrir) throw new Error('Método de diálogo desconocido');
    if (dialogoAbierto) throw new Error('Ya hay un diálogo abierto');
    dialogoAbierto = true;
    const r = await abrir(tipo).finally(() => { dialogoAbierto = false; });
    if (r.error) return { ruta: null, error: r.error };
    return { ruta: r.salida || null, rutaAbreviada: abreviar(r.salida) || null };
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

  'POST /api/latido': async () => {
    ultimoLatido = Date.now();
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

    const ruta = rutas[`${req.method} ${url.pathname}`];
    if (!ruta) return enviar(res, 404, { error: 'No encontrado' });
    if (req.headers['x-token'] !== token) return enviar(res, 403, { error: 'Token no válido' });
    const origen = req.headers.origin;
    if (origen && !hostsValidos.some((h) => origen === `http://${h}`)) {
      return enviar(res, 403, { error: 'Origen no permitido' });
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

function escuchar(token) {
  return new Promise((resolve, reject) => {
    const probar = (puerto) => {
      const s = http.createServer(crearManejador(token, puerto));
      s.once('error', (e) => {
        if (e.code === 'EADDRINUSE' && puerto < PUERTO_BASE + PUERTOS_A_PROBAR - 1) probar(puerto + 1);
        else reject(e);
      });
      s.listen(puerto, HOST, () => resolve({ servidor: s, puerto }));
    };
    probar(PUERTO_BASE);
  });
}

async function apagar(motivo) {
  await registrar(`Servidor detenido (${motivo})`);
  await unlink(FICHERO_INSTANCIA).catch(() => {});
  servidor?.close();
  process.exit(0);
}

// ---------- arranque ----------

async function main() {
  await mkdir(DIR_DATOS, { recursive: true });

  if (process.argv.includes('--apagar')) {
    await apagarInstancia();
    return;
  }

  const existente = await instanciaViva();
  if (existente) {
    await registrar('Ya había un servidor en marcha: se abre el navegador');
    abrirNavegador(urlDe(existente));
    return;
  }

  const token = crypto.randomBytes(24).toString('hex');
  const r = await escuchar(token);
  servidor = r.servidor;
  await writeFile(FICHERO_INSTANCIA, JSON.stringify({ puerto: r.puerto, token, pid: process.pid }));
  await registrar(`Servidor ${VERSION} en http://${HOST}:${r.puerto} (Node ${process.version})`);
  console.log('Esta ventana es el servidor. Al cerrarla se detiene la prueba.');
  abrirNavegador(urlDe({ puerto: r.puerto, token }));

  setInterval(() => {
    if (Date.now() - ultimoLatido > SIN_LATIDO_MS) apagar('ninguna pestaña abierta');
  }, 15000).unref();
  process.on('SIGINT', () => apagar('Ctrl+C'));
}

main().catch(async (e) => {
  await registrar(`Error al arrancar: ${e.stack ?? e.message}`);
  console.error('\nNo se pudo arrancar el servidor. Pulsa Intro para cerrar.');
  process.stdin.once('data', () => process.exit(1));
});
