use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use tauri::{
    AppHandle, Manager, RunEvent, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_dialog::DialogExt;

use crate::error::ShellError;
use crate::root::find_root;
use crate::server::{self, ServerProcess};

const WINDOW_LABEL: &str = "main";
/// Espera máxima pelo server ao fechar, antes de encerrá-lo à força.
const STOP_GRACE: Duration = Duration::from_secs(3);

#[derive(Default)]
struct Shell {
    server: Mutex<Option<ServerProcess>>,
    /// Endereço da página local ("Abrindo…"), para chegar à tela de encerramento.
    app_url: Mutex<Option<Url>>,
    closing: AtomicBool,
}

pub fn run() {
    let built = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Shell::default())
        .setup(|app| {
            let handle = app.handle().clone();
            // Diálogo e espera pelo server nunca rodam na thread da janela.
            thread::spawn(move || open(&handle));
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                begin_close(window.app_handle().clone());
            }
        })
        .build(tauri::generate_context!());

    match built {
        Ok(app) => app.run(|handle, event| {
            if matches!(event, RunEvent::Exit) {
                stop_server(handle);
            }
        }),
        Err(_) => std::process::exit(1),
    }
}

fn open(app: &AppHandle) {
    let Some(folder) = pick_folder(app) else {
        app.exit(0);
        return;
    };
    if !folder.is_dir() {
        // Sem janela ainda: abre uma só para mostrar o erro.
        if let Ok(window) = create_window(app, &folder) {
            show_error(&window, &ShellError::FolderInvalid);
        }
        return;
    }
    let window = match create_window(app, &folder) {
        Ok(window) => window,
        Err(_) => {
            app.exit(1);
            return;
        }
    };
    match start_server(&folder) {
        Ok((process, url)) => {
            let shell = app.state::<Shell>();
            if shell.closing.load(Ordering::SeqCst) {
                process.shutdown(STOP_GRACE);
                return;
            }
            *lock(&shell.server) = Some(process);
            match Url::parse(&url) {
                Ok(parsed) => {
                    let _ = window.navigate(parsed);
                }
                Err(_) => show_error(&window, &ShellError::ReadyInvalid),
            }
        }
        Err(error) => show_error(&window, &error),
    }
}

/// Pasta do primeiro argumento (já conferida pelo comando `specula`) ou diálogo do Windows.
fn pick_folder(app: &AppHandle) -> Option<PathBuf> {
    let argument = std::env::args()
        .skip(1)
        .find(|value| !value.starts_with("--"));
    if let Some(value) = argument {
        return Some(PathBuf::from(value));
    }
    app.dialog()
        .file()
        .blocking_pick_folder()
        .and_then(|path| path.into_path().ok())
}

fn start_server(folder: &std::path::Path) -> Result<(ServerProcess, String), ShellError> {
    let exe = std::env::current_exe().map_err(|_| ShellError::RootNotFound)?;
    let root = find_root(&exe).ok_or(ShellError::RootNotFound)?;
    server::start(&root, folder)
}

fn create_window(app: &AppHandle, folder: &std::path::Path) -> Result<WebviewWindow, ShellError> {
    let name = folder
        .file_name()
        .map(|value| value.to_string_lossy().into_owned())
        .unwrap_or_default();
    let window = WebviewWindowBuilder::new(app, WINDOW_LABEL, WebviewUrl::App("index.html".into()))
        .title(format!("Specula · {name}"))
        .inner_size(1280.0, 800.0)
        .build()
        .map_err(|_| ShellError::WindowFailed)?;
    if let Ok(url) = window.url() {
        *lock(&app.state::<Shell>().app_url) = Some(url);
    }
    Ok(window)
}

/// Mostra o erro na página local "Abrindo…". O código vai num atributo; o texto, como texto puro.
fn show_error(window: &WebviewWindow, error: &ShellError) {
    let code = serde_json::to_string(error.code()).unwrap_or_default();
    let message = serde_json::to_string(&error.message()).unwrap_or_default();
    let _ = window.eval(format!("window.speculaShowError({code}, {message})"));
}

/// Fechar a janela: mostra a tela de encerramento, desliga o server (até 3 s) e sai.
fn begin_close(app: AppHandle) {
    let shell = app.state::<Shell>();
    if shell.closing.swap(true, Ordering::SeqCst) {
        return;
    }
    if let Some(window) = app.get_webview_window(WINDOW_LABEL) {
        let closing_page = lock(&shell.app_url)
            .as_ref()
            .and_then(|url| url.join("closing.html").ok());
        if let Some(page) = closing_page {
            let _ = window.navigate(page);
        }
    }
    thread::spawn(move || {
        stop_server(&app);
        app.exit(0);
    });
}

fn stop_server(app: &AppHandle) {
    let process = lock(&app.state::<Shell>().server).take();
    if let Some(process) = process {
        process.shutdown(STOP_GRACE);
    }
}

/// Um `Mutex` envenenado não derruba a casca: o dado continua válido.
fn lock<T>(mutex: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    mutex
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
}
