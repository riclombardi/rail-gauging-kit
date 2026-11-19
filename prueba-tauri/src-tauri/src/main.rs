// Prueba mínima de Tauri para free-rail-gauging: comprueba en el equipo corporativo los diálogos
// nativos de abrir y guardar (que la propia ventana abre delante y nítidos) y la instancia única.
// Sin consola en Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use std::{fs, io, path::PathBuf, thread, time::Duration};
use tauri::{Emitter, Manager};

const EXTENSION: &str = "galprueba";

/// Sustituye las carpetas del usuario por variables, para no mostrar el nombre de usuario.
fn abreviar(ruta: &str) -> String {
    for nombre in ["LOCALAPPDATA", "APPDATA", "OneDrive", "USERPROFILE"] {
        if let Ok(valor) = std::env::var(nombre) {
            if !valor.is_empty() && ruta.to_lowercase().starts_with(&valor.to_lowercase()) {
                return format!("%{nombre}%{}", &ruta[valor.len()..]);
            }
        }
    }
    ruta.to_string()
}

fn comprobar_ruta(ruta: &str) -> Result<PathBuf, String> {
    let p = PathBuf::from(ruta);
    if !p.is_absolute() {
        return Err("Ruta no válida".into());
    }
    let extension_correcta = p
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case(EXTENSION));
    if !extension_correcta {
        return Err(format!("En esta prueba solo se usan ficheros .{EXTENSION}"));
    }
    Ok(p)
}

/// Un bloqueo momentáneo (OneDrive, antivirus) merece reintentar; otros errores, no.
fn es_bloqueo(e: &io::Error) -> bool {
    e.kind() == io::ErrorKind::PermissionDenied || matches!(e.raw_os_error(), Some(5 | 32 | 33))
}

/// Escribe en un temporal y lo renombra, reintentando si otro proceso bloquea el fichero.
fn escribir_atomico(ruta: &PathBuf, contenido: &str) -> Result<u32, String> {
    let marca = format!("{}.{}", std::process::id(), std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0));
    let temporal = PathBuf::from(format!("{}.{marca}.tmp", ruta.display()));
    fs::write(&temporal, contenido).map_err(|e| e.to_string())?;
    for intento in 1..=6u32 {
        match fs::rename(&temporal, ruta) {
            Ok(()) => return Ok(intento),
            Err(e) if es_bloqueo(&e) && intento < 6 => {
                thread::sleep(Duration::from_millis(250 * u64::from(intento)))
            }
            Err(e) => {
                let _ = fs::remove_file(&temporal);
                return Err(e.to_string());
            }
        }
    }
    unreachable!()
}

#[derive(Serialize)]
struct Escritura {
    intentos: u32,
    verificado: bool,
    ruta_abreviada: String,
}

#[tauri::command]
fn escribir(ruta: String, contenido: String) -> Result<Escritura, String> {
    let p = comprobar_ruta(&ruta)?;
    let intentos = escribir_atomico(&p, &contenido)?;
    let leido = fs::read_to_string(&p).map_err(|e| e.to_string())?;
    Ok(Escritura { intentos, verificado: leido == contenido, ruta_abreviada: abreviar(&ruta) })
}

#[derive(Serialize)]
struct Lectura {
    contenido: String,
    ruta_abreviada: String,
}

#[tauri::command]
fn leer(ruta: String) -> Result<Lectura, String> {
    let p = comprobar_ruta(&ruta)?;
    let contenido = fs::read_to_string(&p).map_err(|e| e.to_string())?;
    Ok(Lectura { contenido, ruta_abreviada: abreviar(&ruta) })
}

#[derive(Serialize)]
struct Info {
    version: String,
    webview: String,
    sistema: String,
    ejecutable: String,
}

#[tauri::command]
fn info() -> Info {
    Info {
        version: env!("CARGO_PKG_VERSION").into(),
        webview: tauri::webview_version().unwrap_or_else(|e| format!("desconocida ({e})")),
        sistema: format!("{} {}", std::env::consts::OS, std::env::consts::ARCH),
        ejecutable: std::env::current_exe()
            .map(|p| abreviar(&p.display().to_string()))
            .unwrap_or_default(),
    }
}

fn main() {
    tauri::Builder::default()
        // Debe ser el primer plugin: si la app ya está abierta, el segundo arranque trae al frente
        // la ventana existente, avisa a la página y termina.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(ventana) = app.get_webview_window("main") {
                let _ = ventana.unminimize();
                let _ = ventana.show();
                let _ = ventana.set_focus();
            }
            let _ = app.emit("segunda-instancia", ());
        }))
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![escribir, leer, info])
        .run(tauri::generate_context!())
        .expect("no se pudo arrancar la aplicación");
}
