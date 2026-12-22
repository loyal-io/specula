/// Erros da casca. Cada um tem um código estável; o texto livre só vem do próprio server.
#[derive(Debug, PartialEq, Eq)]
pub enum ShellError {
    FolderInvalid,
    RootNotFound,
    NodeSpawn,
    ReadyInvalid,
    WindowFailed,
    /// O server caiu mais vezes que o teto de religações.
    ServerCrashed,
    /// O server saiu antes de ficar pronto; leva a mensagem de erro dele.
    ServerExited(String),
}

impl ShellError {
    pub fn code(&self) -> &'static str {
        match self {
            Self::FolderInvalid => "FOLDER_INVALID",
            Self::RootNotFound => "ROOT_NOT_FOUND",
            Self::NodeSpawn => "NODE_SPAWN_FAILED",
            Self::ReadyInvalid => "READY_INVALID",
            Self::WindowFailed => "WINDOW_FAILED",
            Self::ServerCrashed => "SERVER_CRASHED",
            Self::ServerExited(_) => "SERVER_EXITED",
        }
    }

    /// Texto mostrado na janela. Nunca inclui caminho completo.
    pub fn message(&self) -> String {
        match self {
            Self::FolderInvalid => "A pasta escolhida não existe ou não é uma pasta.".into(),
            Self::RootNotFound => "Não encontrei os arquivos do Specula.".into(),
            Self::NodeSpawn => "Não consegui ligar o Node.".into(),
            Self::ReadyInvalid => "O servidor respondeu de um jeito inesperado.".into(),
            Self::WindowFailed => "Não consegui abrir a janela.".into(),
            Self::ServerCrashed => "O servidor parou várias vezes seguidas.".into(),
            Self::ServerExited(text) if text.is_empty() => {
                "O servidor fechou antes de ficar pronto.".into()
            }
            Self::ServerExited(text) => text.clone(),
        }
    }
}
