// Desktop side of Rail Gauging Kit (SPEC.md, section 5): a thin layer without calculation logic. It reads and writes files (writing is atomic and
// retries if OneDrive or the antivirus lock the file for a moment), opens the native dialogs through tauri-plugin-dialog and keeps a single
// instance: if the application is already open, a second launch brings the existing window to the front. Errors are codes, which the interface
// translates. No console on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use std::{
    fs, io,
    path::{Path, PathBuf},
    process::Command,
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

#[tauri::command]
fn file_exists(file_path: String) -> Result<bool, FileError> {
    fs::exists(&file_path).map_err(|e| error("read", &e))
}

#[tauri::command]
fn write_file(file_path: String, content: String) -> Result<(), FileError> {
    write_atomic(&PathBuf::from(file_path), &content)
}

/// The folder of the application, the only one it uses: the program, its options, the default collections (`data`) and the internal files of the
/// window (`webview`).
fn program_folder() -> io::Result<PathBuf> {
    let program = std::env::current_exe()?;
    program.parent().map(Path::to_path_buf).ok_or_else(|| io::ErrorKind::NotFound.into())
}

/// The files the interface can ask for by name.
#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum ProgramFile {
    Settings,
    DefaultGauges,
    DefaultTrack,
}

impl ProgramFile {
    fn path(&self) -> io::Result<PathBuf> {
        let folder = program_folder()?;
        Ok(match self {
            Self::Settings => folder.join("settings.json"),
            Self::DefaultGauges => folder.join("data").join("default.gauge.json"),
            Self::DefaultTrack => folder.join("data").join("default.track.json"),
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

#[tauri::command]
fn write_settings(content: String) -> Result<(), FileError> {
    let path = ProgramFile::Settings.path().map_err(|e| error("write", &e))?;
    write_atomic(&path, &content)
}

#[tauri::command]
fn open_program_folder() -> Result<(), FileError> {
    let explorer = if cfg!(windows) { "explorer.exe" } else { "xdg-open" };
    let folder = program_folder().map_err(|e| error("read", &e))?;
    Command::new(explorer).arg(folder).spawn().map(|_| ()).map_err(|e| error("read", &e))
}

/// Folder where WebView2 keeps its files, inside whichever it is given.
const WEBVIEW_FILES: &str = "EBWebView";

/// Moves the files of the window from the folder of earlier versions (up to 0.2.12), named after the identifier of the application, because the
/// options are in them. After an update, the processes of the previous window may take a moment to release them.
fn move_old_webview(old: &Path, fresh: &Path) -> io::Result<()> {
    let mut attempt = 0;
    loop {
        match fs::rename(old.join(WEBVIEW_FILES), fresh.join(WEBVIEW_FILES)) {
            Ok(()) => break,
            Err(e) if is_lock(&e) && attempt < 12 => {
                attempt += 1;
                thread::sleep(Duration::from_millis(250));
            }
            Err(e) => return Err(e),
        }
    }
    // only if nothing else is left in it
    let _ = fs::remove_dir(old);
    Ok(())
}

/// The folder of the window files. None, the one Tauri would use, if that of the application cannot be written in or while the old one cannot be
/// moved: it is tried again at the next startup.
fn webview_folder(old: Option<PathBuf>) -> Option<PathBuf> {
    let folder = program_folder().ok()?.join("webview");
    fs::create_dir_all(&folder).ok()?;
    let probe = folder.join(".probe");
    fs::write(&probe, "").ok()?;
    let _ = fs::remove_file(&probe);
    match old {
        Some(old) if old.join(WEBVIEW_FILES).is_dir() && !folder.join(WEBVIEW_FILES).exists() => move_old_webview(&old, &folder).ok()?,
        _ => {}
    }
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
            write_settings,
            open_program_folder
        ])
        // The window is created here, and not by the configuration, to choose where its files go.
        .setup(|app| {
            let config = app.config().app.windows.first().cloned().ok_or("the configuration has no window")?;
            let mut window = WebviewWindowBuilder::from_config(app.handle(), &config)?;
            if let Some(folder) = webview_folder(app.path().app_local_data_dir().ok()) {
                window = window.data_directory(folder);
            }
            window.build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("the application could not start");
}
