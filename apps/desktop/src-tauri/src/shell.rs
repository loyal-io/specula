use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use tauri::webview::PageLoadEvent;
use tauri::{
    AppHandle, Manager, RunEvent, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_dialog::DialogExt;

use crate::error::ShellError;
use crate::node;
use crate::root::find_server;
use crate::server::{self, ServerProcess};
use crate::supervisor::{Decision, Supervisor, MAX_RESTARTS};

const WINDOW_LABEL: &str = "main";
/// Menor janela que a tela aguenta sem apertar a barra do arquivo e a busca (UX, seção 1).
const MIN_WINDOW_WIDTH: f64 = 720.0;
const MIN_WINDOW_HEIGHT: f64 = 480.0;
/// Espera máxima pelo server ao fechar, antes de encerrá-lo à força.
const STOP_GRACE: Duration = Duration::from_secs(3);
/// De quanto em quanto tempo o vigia confere se o server ainda vive.
const WATCH_INTERVAL: Duration = Duration::from_millis(250);
/// Links da página local (botões da tela de erro). Só valem vindos dela.
const RETRY_SCHEME: &str = "specula-retry";
const CLOSE_SCHEME: &str = "specula-close";

#[derive(Default)]
struct Shell {
    server: Mutex<Option<ServerProcess>>,
    /// Pasta aberta, para religar o server.
    folder: Mutex<Option<PathBuf>>,
    /// Endereço da página local ("Abrindo…"), para chegar às telas de encerramento e erro.
    app_url: Mutex<Option<Url>>,
    /// Endereço do server atual: a única origem de rede para onde a janela pode ir.
    server_url: Mutex<Option<Url>>,
    supervisor: Mutex<Supervisor>,
    /// Há uma religação ou "tentar de novo" em andamento (só uma por vez).
    busy: AtomicBool,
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
        if create_window(app, &folder).is_ok() {
            show_error(app, &ShellError::FolderInvalid);
        }
        return;
    }
    if create_window(app, &folder).is_err() {
        app.exit(1);
        return;
    }
    *lock(&app.state::<Shell>().folder) = Some(folder);
    let watcher = app.clone();
    thread::spawn(move || watch(&watcher));
    launch(app);
}

/// Liga o server e leva a janela a ele; em caso de erro, mostra a tela de erro.
fn launch(app: &AppHandle) {
    match start_server(app) {
        Ok((process, url)) => adopt(app, process, &url),
        Err(error) => show_error(app, &error),
    }
}

/// Guarda o server que ficou pronto e navega a janela até ele.
fn adopt(app: &AppHandle, process: ServerProcess, url: &str) {
    let shell = app.state::<Shell>();
    let parsed = Url::parse(url).ok();
    {
        // `closing` é conferido com o espaço do server já tomado: `stop_server` também o toma,
        // então o processo novo ou entra antes (e é desligado por ele) ou vê `closing` e se desliga.
        let mut slot = lock(&shell.server);
        if shell.closing.load(Ordering::SeqCst) {
            drop(slot);
            process.shutdown(STOP_GRACE);
            return;
        }
        *slot = Some(process);
        // Antes de navegar: a janela só pode ir ao endereço que o server anunciou.
        *lock(&shell.server_url) = parsed.clone();
    }
    match parsed {
        Some(parsed) => {
            if let Some(window) = app.get_webview_window(WINDOW_LABEL) {
                let _ = window.navigate(parsed);
            }
        }
        None => show_error(app, &ShellError::ReadyInvalid),
    }
}

/// Pasta do primeiro argumento (já conferida pelo comando `specula`) ou diálogo do Windows.
fn pick_folder(app: &AppHandle) -> Option<PathBuf> {
    let argument = std::env::args()
        .skip(1)
        .find(|value| !value.starts_with("--"));
    if let Some(value) = argument {
        // Caminho completo: o server liga em outra pasta, e `.` lá seria a pasta errada.
        let folder = PathBuf::from(value);
        return Some(std::path::absolute(&folder).unwrap_or(folder));
    }
    app.dialog()
        .file()
        .blocking_pick_folder()
        .and_then(|path| path.into_path().ok())
}

fn start_server(app: &AppHandle) -> Result<(ServerProcess, String), ShellError> {
    let folder = lock(&app.state::<Shell>().folder)
        .clone()
        .ok_or(ShellError::FolderInvalid)?;
    let exe = std::env::current_exe().map_err(|_| ShellError::FilesMissing)?;
    let entry = find_server(&exe, cfg!(debug_assertions)).ok_or(ShellError::FilesMissing)?;
    node::check()?;
    server::start(&entry, &folder)
}

fn create_window(app: &AppHandle, folder: &std::path::Path) -> Result<WebviewWindow, ShellError> {
    let name = folder
        .file_name()
        .map(|value| value.to_string_lossy().into_owned())
        .unwrap_or_default();
    let handle = app.clone();
    let window = WebviewWindowBuilder::new(app, WINDOW_LABEL, WebviewUrl::App("index.html".into()))
        .title(format!("Specula · {name}"))
        .inner_size(1280.0, 800.0)
        .min_inner_size(MIN_WINDOW_WIDTH, MIN_WINDOW_HEIGHT)
        .on_navigation(move |url| allow_navigation(&handle, url))
        .on_page_load(|window, payload| {
            // `window.url()` logo após criar ainda é `about:blank`: o endereço real só chega aqui.
            if payload.event() == PageLoadEvent::Finished && is_app_page(payload.url()) {
                let shell = window.app_handle().state::<Shell>();
                lock(&shell.app_url).get_or_insert_with(|| payload.url().clone());
            }
        })
        .build()
        .map_err(|_| ShellError::WindowFailed)?;
    Ok(window)
}

/// Lista permitida: a página local, o server anunciado (`127.0.0.1` na porta dele) e os dois
/// esquemas de ação. Qualquer outro destino é bloqueado.
/// Os links `specula-retry:` e `specula-close:` nunca navegam: viram ação, e só se a janela
/// estiver na página local (a tela do server, com conteúdo do usuário, não pode acioná-los).
fn allow_navigation(app: &AppHandle, url: &Url) -> bool {
    let scheme = url.scheme();
    if scheme == RETRY_SCHEME || scheme == CLOSE_SCHEME {
        if on_local_page(app) {
            let handle = app.clone();
            if scheme == RETRY_SCHEME {
                thread::spawn(move || retry(&handle));
            } else {
                thread::spawn(move || begin_close(handle));
            }
        }
        return false;
    }
    if is_app_page(url) {
        return true;
    }
    let server = lock(&app.state::<Shell>().server_url).clone();
    server.is_some_and(|server| is_server_page(&server, url))
}

/// Mesmo esquema, `127.0.0.1` e a mesma porta do server anunciado.
fn is_server_page(server: &Url, url: &Url) -> bool {
    url.scheme() == "http"
        && url.host_str() == Some("127.0.0.1")
        && server.host_str() == Some("127.0.0.1")
        && url.port_or_known_default() == server.port_or_known_default()
}

fn on_local_page(app: &AppHandle) -> bool {
    let current = app
        .get_webview_window(WINDOW_LABEL)
        .and_then(|window| window.url().ok());
    let local = lock(&app.state::<Shell>().app_url).clone();
    // `origin()` de `tauri://` é opaca (nunca igual) em qualquer sistema; só no Windows a
    // página local é `http://tauri.localhost`, de origem comparável. O app é só Windows por ora.
    matches!((current, local), (Some(c), Some(l)) if c.origin() == l.origin())
}

/// Página embutida do app (não a do server): `tauri://` ou `*.tauri.localhost` no Windows.
fn is_app_page(url: &Url) -> bool {
    url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost")
}

/// A página local só tem endereço depois de carregada; espera um pouco por ele.
fn app_url(app: &AppHandle) -> Option<Url> {
    for _ in 0..100 {
        if let Some(url) = lock(&app.state::<Shell>().app_url).clone() {
            return Some(url);
        }
        thread::sleep(Duration::from_millis(50));
    }
    None
}

/// Leva a janela à página local com o estado na URL (lida por `opening.js`).
/// Nunca troca a tela de "Encerrando…": erro e "Reconectando…" passam todos por aqui.
fn show_local(app: &AppHandle, query: &[(&str, &str)]) {
    if app.state::<Shell>().closing.load(Ordering::SeqCst) {
        return;
    }
    let Some(window) = app.get_webview_window(WINDOW_LABEL) else {
        return;
    };
    let page = app_url(app).and_then(|url| url.join("index.html").ok());
    let Some(mut page) = page else {
        return;
    };
    if !query.is_empty() {
        page.query_pairs_mut().extend_pairs(query);
    }
    let _ = window.navigate(page);
}

fn show_error(app: &AppHandle, error: &ShellError) {
    show_local(
        app,
        &[
            ("error", error.code()),
            ("title", error.title()),
            ("message", &error.message()),
            ("retry", if error.can_retry() { "1" } else { "0" }),
        ],
    );
}

fn show_reconnecting(app: &AppHandle, attempt: u32) {
    show_local(
        app,
        &[
            ("reconnecting", &attempt.to_string()),
            ("max", &MAX_RESTARTS.to_string()),
        ],
    );
}

/// Vigia: se o server cair com a janela aberta, religa (até o teto do supervisor).
fn watch(app: &AppHandle) {
    let shell = app.state::<Shell>();
    while !shell.closing.load(Ordering::SeqCst) {
        thread::sleep(WATCH_INTERVAL);
        let crashed = lock(&shell.server)
            .as_mut()
            .is_some_and(ServerProcess::has_exited);
        // Só tira o server morto do espaço depois de assumir `busy`: se uma religação está em
        // andamento, a queda continua no espaço e é vista no próximo ciclo (não se perde).
        if crashed
            && shell
                .busy
                .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
                .is_ok()
        {
            let dead = lock(&shell.server).take();
            // Se outra religação já trocou o processo, o novo não pode ser descartado.
            if let Some(mut process) = dead {
                if process.has_exited() {
                    recover(app);
                } else {
                    *lock(&shell.server) = Some(process);
                }
            }
            shell.busy.store(false, Ordering::SeqCst);
        }
    }
}

/// Religa o server com espera crescente. Cada religação usa porta nova (o server pede ao sistema).
fn recover(app: &AppHandle) {
    let shell = app.state::<Shell>();
    loop {
        let (decision, attempt) = {
            let mut supervisor = lock(&shell.supervisor);
            let decision = supervisor.on_exit(Instant::now());
            (decision, supervisor.attempts())
        };
        let Decision::Restart(delay) = decision else {
            show_error(app, &ShellError::ServerCrashed);
            return;
        };
        show_reconnecting(app, attempt);
        thread::sleep(delay);
        if shell.closing.load(Ordering::SeqCst) {
            return;
        }
        // Falhou ao ligar: volta ao supervisor, que conta como mais uma queda.
        if let Ok((process, url)) = start_server(app) {
            adopt(app, process, &url);
            return;
        }
    }
}

/// Botão "Tentar novamente": o histórico de quedas recomeça e o server liga de novo.
fn retry(app: &AppHandle) {
    let shell = app.state::<Shell>();
    if shell.closing.load(Ordering::SeqCst) || shell.busy.swap(true, Ordering::SeqCst) {
        return;
    }
    lock(&shell.supervisor).reset();
    show_local(app, &[]);
    launch(app);
    shell.busy.store(false, Ordering::SeqCst);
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
