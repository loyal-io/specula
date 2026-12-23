use crate::node::REQUIRED;

fn required_node() -> String {
    format!("{}.{}", REQUIRED.0, REQUIRED.1)
}

/// Erros da casca. Cada um tem um código estável; o texto livre só vem do próprio server.
#[derive(Debug, PartialEq, Eq)]
pub enum ShellError {
    FolderInvalid,
    /// O server não está onde deveria (o `.exe` foi separado dos outros arquivos).
    FilesMissing,
    NodeMissing,
    /// Leva a versão encontrada.
    NodeOutdated(String),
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
            Self::FilesMissing => "FILES_MISSING",
            Self::NodeMissing => "NODE_MISSING",
            Self::NodeOutdated(_) => "NODE_OUTDATED",
            Self::NodeSpawn => "NODE_SPAWN_FAILED",
            Self::ReadyInvalid => "READY_INVALID",
            Self::WindowFailed => "WINDOW_FAILED",
            Self::ServerCrashed => "SERVER_CRASHED",
            Self::ServerExited(_) => "SERVER_EXITED",
        }
    }

    pub fn title(&self) -> &'static str {
        match self {
            Self::FilesMissing => "Arquivos do Specula não encontrados",
            Self::NodeMissing => "Node.js não encontrado",
            Self::NodeOutdated(_) => "Versão do Node.js não compatível",
            _ => "Não foi possível abrir",
        }
    }

    /// Sem Node, tentar de novo não adianta: o app aberto não enxerga um Node instalado depois.
    pub fn can_retry(&self) -> bool {
        *self != Self::NodeMissing
    }

    /// Texto mostrado na janela. Nunca inclui caminho completo.
    pub fn message(&self) -> String {
        match self {
            Self::FolderInvalid => "A pasta escolhida não existe ou não é uma pasta.".into(),
            Self::FilesMissing => "O executável deve permanecer na pasta original, junto com os \
                demais arquivos. Restaure a pasta ou baixe o Specula novamente."
                .into(),
            Self::NodeMissing => format!(
                "O Specula requer o Node.js {} ou superior. Instale-o em nodejs.org e reinicie o \
                 Specula.",
                required_node()
            ),
            Self::NodeOutdated(found) => format!(
                "Versão instalada: {found}. Versão mínima: {}. Atualize o Node.js em nodejs.org e \
                 tente novamente.",
                required_node()
            ),
            Self::NodeSpawn => "Não foi possível iniciar o Node.js.".into(),
            Self::ReadyInvalid => "O servidor retornou uma resposta inválida.".into(),
            Self::WindowFailed => "Não foi possível abrir a janela.".into(),
            Self::ServerCrashed => "O servidor foi interrompido repetidas vezes.".into(),
            Self::ServerExited(text) if text.is_empty() => {
                "O servidor foi encerrado durante a inicialização.".into()
            }
            Self::ServerExited(text) => text.clone(),
        }
    }
}
