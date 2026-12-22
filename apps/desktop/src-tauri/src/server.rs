use std::io::{BufRead, BufReader, Read};
use std::path::Path;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use crate::error::ShellError;
use crate::ready::parse_ready;
use crate::root::SERVER_ENTRY;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

/// Sem janela de console no Windows.
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const STDERR_LIMIT: u64 = 4096;

/// O processo do server e a entrada padrão que o app segura aberta.
/// Soltar a entrada pede ao server que saia (ele chama o `stop()`).
pub struct ServerProcess {
    child: Child,
    stdin: Option<ChildStdin>,
}

impl ServerProcess {
    /// O processo já saiu (ou não dá mais para saber): o vigia trata como queda.
    /// Se não deu para saber, encerra à força antes: soltar o `Child` não o mata.
    pub fn has_exited(&mut self) -> bool {
        match self.child.try_wait() {
            Ok(None) => false,
            Ok(Some(_)) => true,
            Err(_) => {
                let _ = self.child.kill();
                let _ = self.child.wait();
                true
            }
        }
    }

    /// Fecha a entrada, espera até `grace` e, se o server não sair, encerra à força.
    pub fn shutdown(mut self, grace: Duration) {
        self.stdin.take();
        let deadline = Instant::now() + grace;
        while Instant::now() < deadline {
            if matches!(self.child.try_wait(), Ok(Some(_))) {
                return;
            }
            thread::sleep(Duration::from_millis(50));
        }
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// Liga `node <raiz>/packages/server/src/main.ts <pasta> --app` e espera a linha `specula:ready`.
/// Bloqueia: nunca chamar na thread da janela.
pub fn start(root: &Path, folder: &Path) -> Result<(ServerProcess, String), ShellError> {
    let mut command = Command::new("node");
    command
        .arg(root.join(SERVER_ENTRY))
        .arg(folder)
        .arg("--app")
        .current_dir(root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);

    let mut child = command.spawn().map_err(|_| ShellError::NodeSpawn)?;
    let (Some(stdin), Some(stdout), Some(mut stderr)) =
        (child.stdin.take(), child.stdout.take(), child.stderr.take())
    else {
        let _ = child.kill();
        return Err(ShellError::NodeSpawn);
    };

    let mut reader = BufReader::new(stdout);
    let mut line = String::new();
    loop {
        line.clear();
        match reader.read_line(&mut line) {
            Ok(0) | Err(_) => {
                let _ = child.wait();
                return Err(ShellError::ServerExited(read_stderr(&mut stderr)));
            }
            Ok(_) => match parse_ready(line.trim_end()) {
                None => {}
                Some(Ok(url)) => {
                    // Depois de pronto, esvazia as saídas para o server nunca travar num pipe cheio.
                    drain(reader);
                    drain(stderr);
                    return Ok((
                        ServerProcess {
                            child,
                            stdin: Some(stdin),
                        },
                        url,
                    ));
                }
                Some(Err(error)) => {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err(error);
                }
            },
        }
    }
}

fn read_stderr(stderr: &mut impl Read) -> String {
    let mut bytes = Vec::new();
    let _ = stderr.take(STDERR_LIMIT).read_to_end(&mut bytes);
    first_line(&String::from_utf8_lossy(&bytes))
}

/// Só a primeira linha não vazia: o resto (pilha, caminhos) não vai para a janela.
fn first_line(text: &str) -> String {
    text.lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or_default()
        .to_string()
}

fn drain(mut source: impl Read + Send + 'static) {
    thread::spawn(move || {
        let _ = std::io::copy(&mut source, &mut std::io::sink());
    });
}

#[cfg(test)]
mod tests {
    use super::first_line;

    #[test]
    fn keeps_only_the_first_non_empty_line() {
        assert_eq!(
            first_line("\n  Porta em uso  \n    at x (y)\n"),
            "Porta em uso"
        );
    }

    #[test]
    fn empty_text_gives_empty_line() {
        assert_eq!(first_line(" \n\n"), "");
    }
}
