// Página de la prueba con Tauri. Usa la API global de Tauri (withGlobalTauri en tauri.conf.json).
const { invoke } = window.__TAURI__.core;
const { save, open } = window.__TAURI__.dialog;
const { listen } = window.__TAURI__.event;

const EXTENSION = 'galprueba';
const FILTROS = [{ name: 'Proyecto de prueba', extensions: [EXTENSION] }];
const TEXTO_ACENTOS = 'Acentos y eñes: áéíóú ñ Ñ ü';
const resultados = {};
const lineasDialogos = [];
let segundasInstancias = 0;

function marcar(id, estado, texto, detalle) {
  const s = document.getElementById(id);
  const chip = s.querySelector('.estado');
  chip.className = 'estado ' + estado;
  chip.textContent = texto;
  if (detalle !== undefined) s.querySelector('.detalle').textContent = detalle;
  resultados[id] = { estado: texto, detalle: detalle ?? resultados[id]?.detalle ?? '' };
}

async function probarApp() {
  try {
    const i = await invoke('info');
    marcar('p-app', 'ok', 'correcto',
      `Versión de la prueba: ${i.version}\nWebView2: ${i.webview}\nSistema: ${i.sistema}\nEjecutable: ${i.ejecutable}`);
  } catch (e) {
    marcar('p-app', 'mal', 'fallo', String(e));
  }
}

function anotar(linea) {
  lineasDialogos.push(linea);
  const fallos = lineasDialogos.some((l) => l.startsWith('MAL'));
  const bien = lineasDialogos.some((l) => l.startsWith('OK'));
  marcar('p-dialogos', fallos ? (bien ? 'aviso' : 'mal') : 'ok',
         fallos ? 'con fallos' : `correcto (${lineasDialogos.length})`, lineasDialogos.join('\n'));
}

function contenidoPrueba() {
  return JSON.stringify({ prueba: 'gálibos', marca: crypto.randomUUID(), fecha: new Date().toISOString(),
                          texto: TEXTO_ACENTOS }, null, 2);
}

async function guardar() {
  const ruta = await save({ title: 'Guardar proyecto de prueba', defaultPath: `prueba.${EXTENSION}`, filters: FILTROS });
  if (!ruta) return anotar('--   guardar: cancelado');
  const w = await invoke('escribir', { ruta, contenido: contenidoPrueba() });
  anotar(`${w.verificado ? 'OK ' : 'MAL'}  guardar  ${w.ruta_abreviada}` + (w.intentos > 1 ? ` (${w.intentos} intentos)` : ''));
}

async function abrir() {
  const ruta = await open({ title: 'Abrir proyecto de prueba', multiple: false, directory: false, filters: FILTROS });
  if (!ruta) return anotar('--   abrir: cancelado');
  const l = await invoke('leer', { ruta });
  const ok = JSON.parse(l.contenido).texto === TEXTO_ACENTOS;
  anotar(`${ok ? 'OK ' : 'MAL'}  abrir    ${l.ruta_abreviada}${ok ? '' : ' (acentos alterados)'}`);
}

async function usarDialogo(boton, accion) {
  const botones = document.querySelectorAll('#p-dialogos button');
  botones.forEach((b) => (b.disabled = true));
  try {
    await accion();
  } catch (e) {
    anotar(`MAL  ${boton.dataset.accion}: ${e}`);
  } finally {
    botones.forEach((b) => (b.disabled = false));
  }
}

function respuesta(nombre) {
  return document.querySelector(`input[name="${nombre}"]:checked`)?.value ?? 'sin responder';
}

function construirInforme() {
  const titulos = { 'p-app': '1. Aplicación', 'p-dialogos': '2. Diálogos', 'p-instancia': '3. Instancia única' };
  const lineas = ['PRUEBA CON TAURI · GÁLIBOS', ''];
  for (const [id, titulo] of Object.entries(titulos)) {
    const r = resultados[id];
    lineas.push(`${titulo}: ${r?.estado ?? 'no realizada'}`);
    if (r?.detalle) lineas.push(r.detalle.split('\n').map((l) => '    ' + l).join('\n'));
  }
  lineas.push('',
    `Diálogo: ${respuesta('vista')}`,
    `Rapidez la primera vez: ${respuesta('rapidez-primera')}`,
    `Rapidez las siguientes: ${respuesta('rapidez-siguientes')}`,
    `"Guardar como" del Bloc de notas: ${respuesta('bloc')}`,
    `Ventana nueva al reabrir: ${respuesta('nueva-ventana')}`,
    `SmartScreen: ${respuesta('smartscreen')}`,
    `Antivirus: ${respuesta('antivirus')}`,
    `Arranque de la ventana: ${respuesta('arranque')}`);
  const notas = document.getElementById('notas').value.trim();
  if (notas) lineas.push('', 'Notas:', notas);
  return lineas.join('\n');
}

async function informe() {
  const caja = document.getElementById('informe');
  const texto = construirInforme();
  try {
    await navigator.clipboard.writeText(texto);
    caja.textContent = '✔ Copiado al portapapeles\n\n' + texto;
  } catch {
    caja.textContent = 'No se pudo copiar: selecciona el texto y cópialo a mano.\n\n' + texto;
  }
}

const acciones = {
  guardar: (b) => usarDialogo(b, guardar),
  abrir: (b) => usarDialogo(b, abrir),
  informe,
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-accion]');
  if (b) acciones[b.dataset.accion](b);
});

listen('segunda-instancia', () => {
  segundasInstancias++;
  marcar('p-instancia', 'ok', 'correcto',
    `Arranques con la aplicación ya abierta: ${segundasInstancias} (no se abrió otra ventana)`);
});

probarApp();
