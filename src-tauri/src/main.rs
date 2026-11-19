// Parte de escritorio de free-rail-gauging (SPEC.md, sección 5): una capa fina sin lógica de cálculo.
// Lee y escribe ficheros (la escritura es atómica y reintenta si OneDrive o el antivirus bloquean el
// fichero un instante), abre los diálogos nativos mediante tauri-plugin-dialog y mantiene una sola
// instancia: si la aplicación ya está abierta, un segundo arranque trae al frente la ventana existente.
// Los errores son códigos, que traduce la interfaz. Sin consola en Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use std::{fs, io, path::PathBuf, thread, time::Duration};
use tauri::Manager;

#[derive(Serialize)]
struct ErrorFichero {
    codigo: &'static str,
    detalle: String,
}

fn error(codigo: &'static str, e: &io::Error) -> ErrorFichero {
    ErrorFichero { codigo, detalle: e.to_string() }
}

/// Un bloqueo momentáneo (OneDrive, antivirus) merece reintentar; otros errores, no.
fn es_bloqueo(e: &io::Error) -> bool {
    e.kind() == io::ErrorKind::PermissionDenied || matches!(e.raw_os_error(), Some(5 | 32 | 33))
}

/// Escribe en un temporal junto al destino y lo renombra, reintentando si otro proceso bloquea el fichero.
fn escribir_atomico(ruta: &PathBuf, contenido: &str) -> Result<(), ErrorFichero> {
    let marca = format!(
        "{}.{}",
        std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0)
    );
    let temporal = PathBuf::from(format!("{}.{marca}.tmp", ruta.display()));
    fs::write(&temporal, contenido).map_err(|e| error("escritura", &e))?;
    for intento in 1..=6u64 {
        match fs::rename(&temporal, ruta) {
            Ok(()) => return Ok(()),
            Err(e) if es_bloqueo(&e) && intento < 6 => thread::sleep(Duration::from_millis(250 * intento)),
            Err(e) => {
                let _ = fs::remove_file(&temporal);
                return Err(error("escritura", &e));
            }
        }
    }
    unreachable!()
}

#[tauri::command]
fn leer_fichero(ruta: String) -> Result<String, ErrorFichero> {
    fs::read_to_string(&ruta).map_err(|e| error("lectura", &e))
}

#[tauri::command]
fn escribir_fichero(ruta: String, contenido: String) -> Result<(), ErrorFichero> {
    escribir_atomico(&PathBuf::from(ruta), &contenido)
}

fn main() {
    tauri::Builder::default()
        // Debe ser el primer plugin: un segundo arranque trae al frente la ventana existente y termina.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(ventana) = app.get_webview_window("main") {
                let _ = ventana.unminimize();
                let _ = ventana.show();
                let _ = ventana.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![leer_fichero, escribir_fichero])
        .run(tauri::generate_context!())
        .expect("no se pudo arrancar la aplicación");
}
