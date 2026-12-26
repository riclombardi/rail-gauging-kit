// Desktop side of Rail Gauging Kit (SPEC.md, section 5): a thin layer without calculation logic. It reads and writes files (writing is atomic and
// retries if OneDrive or the antivirus lock the file for a moment), opens the native dialogs through tauri-plugin-dialog and keeps a single
// instance: if the application is already open, a second launch brings the existing window to the front. Errors are codes, which the interface
// translates. No console on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use std::{
    fs, io,
    path::{Path, PathBuf},
    thread,
    time::Duration,
};
use tauri::{Manager, WebviewWindowBuilder};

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

/// Of a file or a folder. Outside the main thread, because a disconnected network drive takes a while to answer.
#[tauri::command(async)]
fn file_exists(file_path: String) -> Result<bool, FileError> {
    fs::exists(&file_path).map_err(|e| error("read", &e))
}

#[tauri::command]
fn write_file(file_path: String, content: String) -> Result<(), FileError> {
    write_atomic(&PathBuf::from(file_path), &content)
}

/// The folder of the application, the only one it uses: the program, the default files (`defaultdata`), what belongs to the person
/// (`UserData`: the options and their collections) and the internal files of the window (`EBWebView`).
fn program_folder() -> io::Result<PathBuf> {
    let program = std::env::current_exe()?;
    program.parent().map(Path::to_path_buf).ok_or_else(|| io::ErrorKind::NotFound.into())
}

/// Folder of what belongs to the person. The installer and the updates do not touch the collections saved in it.
fn user_data() -> io::Result<PathBuf> {
    Ok(program_folder()?.join("UserData"))
}

/// The files the interface can ask for by name.
#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum ProgramFile {
    Settings,
    DefaultSettings,
    DefaultGauges,
    DefaultTrack,
}

impl ProgramFile {
    fn path(&self) -> io::Result<PathBuf> {
        let folder = program_folder()?;
        Ok(match self {
            Self::Settings => user_data()?.join("settings.json"),
            Self::DefaultSettings => folder.join("defaultdata").join("default.settings.json"),
            Self::DefaultGauges => folder.join("defaultdata").join("default.gauge.json"),
            Self::DefaultTrack => folder.join("defaultdata").join("default.track.json"),
        })
    }
}

/// None if the file does not exist.
#[tauri::command]
fn read_program_file(file: ProgramFile) -> Result<Option<String>, FileError> {
    match file.path().and_then(fs::read_to_string) {
        Ok(content) => Ok(Some(content)),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(error("read", &e)),
    }
}

/// The path of `UserData`, which is created if it does not exist.
#[tauri::command]
fn user_data_folder() -> Result<PathBuf, FileError> {
    let folder = user_data().map_err(|e| error("write", &e))?;
    fs::create_dir_all(&folder).map_err(|e| error("write", &e))?;
    Ok(folder)
}

#[tauri::command]
fn write_settings(content: String) -> Result<(), FileError> {
    user_data_folder()?;
    let path = ProgramFile::Settings.path().map_err(|e| error("write", &e))?;
    write_atomic(&path, &content)
}

/// The folder that is given to the window, where WebView2 creates `EBWebView` for its files: that of the application. None, the one Tauri would use,
/// if it cannot be written in.
fn webview_folder() -> Option<PathBuf> {
    let folder = program_folder().ok()?;
    let probe = folder.join(".probe");
    fs::write(&probe, "").ok()?;
    let _ = fs::remove_file(&probe);
    Some(folder)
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
        .invoke_handler(tauri::generate_handler![
            read_file,
            file_exists,
            write_file,
            read_program_file,
            user_data_folder,
            write_settings
        ])
        // The window is created here, and not by the configuration, to choose where its files go.
        .setup(|app| {
            let config = app.config().app.windows.first().cloned().ok_or("the configuration has no window")?;
            let mut window = WebviewWindowBuilder::from_config(app.handle(), &config)?;
            if let Some(folder) = webview_folder() {
                window = window.data_directory(folder);
            }
            window.build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("the application could not start");
}
