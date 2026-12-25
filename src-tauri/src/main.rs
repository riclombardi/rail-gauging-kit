// Desktop side of Rail Gauging Kit (SPEC.md, section 5): a thin layer without calculation logic. It reads and writes files (writing is atomic and
// retries if OneDrive or the antivirus lock the file for a moment), opens the native dialogs through tauri-plugin-dialog and keeps a single
// instance: if the application is already open, a second launch brings the existing window to the front. Errors are codes, which the interface
// translates. No console on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use std::{fs, io, path::PathBuf, thread, time::Duration};
use tauri::Manager;

#[derive(Serialize)]
struct FileError {
    code: &'static str,
    detail: String,
}

fn error(code: &'static str, e: &io::Error) -> FileError {
    FileError { code, detail: e.to_string() }
}

/// A momentary lock (OneDrive, antivirus) is worth retrying; other errors are not.
fn is_lock(e: &io::Error) -> bool {
    e.kind() == io::ErrorKind::PermissionDenied || matches!(e.raw_os_error(), Some(5 | 32 | 33))
}

/// Writes to a temporary file next to the target and renames it, retrying if another process locks the file.
fn write_atomic(path: &PathBuf, content: &str) -> Result<(), FileError> {
    let stamp = format!(
        "{}.{}",
        std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0)
    );
    let temporary = PathBuf::from(format!("{}.{stamp}.tmp", path.display()));
    fs::write(&temporary, content).map_err(|e| error("write", &e))?;
    for attempt in 1..=6u64 {
        match fs::rename(&temporary, path) {
            Ok(()) => return Ok(()),
            Err(e) if is_lock(&e) && attempt < 6 => thread::sleep(Duration::from_millis(250 * attempt)),
            Err(e) => {
                let _ = fs::remove_file(&temporary);
                return Err(error("write", &e));
            }
        }
    }
    unreachable!()
}

#[tauri::command]
fn read_file(file_path: String) -> Result<String, FileError> {
    fs::read_to_string(&file_path).map_err(|e| error("read", &e))
}

#[tauri::command]
fn file_exists(file_path: String) -> Result<bool, FileError> {
    fs::exists(&file_path).map_err(|e| error("read", &e))
}

#[tauri::command]
fn write_file(file_path: String, content: String) -> Result<(), FileError> {
    write_atomic(&PathBuf::from(file_path), &content)
}

fn main() {
    tauri::Builder::default()
        // It must be the first plugin: a second launch brings the existing window to the front and exits.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        // Looks for new versions, checks their signature and installs them; the interface decides when.
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![read_file, file_exists, write_file])
        .run(tauri::generate_context!())
        .expect("the application could not start");
}
