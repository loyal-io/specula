//! Escolhe e confere o Node antes de ligar o server: o `node.exe` ao lado do app (instalado)
//! ou, sem ele (desenvolvimento), o `node` da máquina.

use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use crate::error::ShellError;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

/// Sem janela de console no Windows.
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Menor versão que serve (maior, menor). A mesma do `engines` do `package.json` da raiz.
pub const REQUIRED: (u32, u32) = (24, 15);

const BUNDLED: &str = "node.exe";

/// O `node.exe` ao lado do app, se existir; senão o `node` do PATH.
fn pick(app_dir: Option<&Path>, exists: impl Fn(&Path) -> bool) -> PathBuf {
    app_dir
        .map(|dir| dir.join(BUNDLED))
        .filter(|path| exists(path))
        .unwrap_or_else(|| PathBuf::from("node"))
}

fn program() -> PathBuf {
    let exe = std::env::current_exe().ok();
    pick(exe.as_deref().and_then(Path::parent), |path| path.is_file())
}

/// O Node escolhido, sempre sem janela de console.
pub fn command() -> Command {
    #[allow(unused_mut)]
    let mut command = Command::new(program());
    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);
    command
}

/// Pergunta a versão ao Node instalado. Bloqueia por alguns milissegundos.
pub fn check() -> Result<(), ShellError> {
    let output = command()
        .arg("--version")
        .stdin(Stdio::null())
        .output()
        .map_err(|_| ShellError::NodeMissing)?;
    check_version(&String::from_utf8_lossy(&output.stdout))
}

/// `text`: o que o `node --version` escreveu (`v24.15.0`).
fn check_version(text: &str) -> Result<(), ShellError> {
    let version = text.trim().trim_start_matches('v');
    let mut parts = version.split('.').map(|part| part.parse::<u32>().ok());
    let (Some(Some(major)), Some(Some(minor))) = (parts.next(), parts.next()) else {
        return Err(ShellError::NodeMissing);
    };
    if (major, minor) < REQUIRED {
        return Err(ShellError::NodeOutdated(version.to_string()));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{check_version, pick, REQUIRED};
    use crate::error::ShellError;
    use std::path::{Path, PathBuf};

    #[test]
    fn uses_the_node_next_to_the_app_when_it_exists() {
        let dir = Path::new("app");
        let chosen = pick(Some(dir), |path| path == dir.join("node.exe"));
        assert_eq!(chosen, dir.join("node.exe"));
    }

    #[test]
    fn falls_back_to_the_machine_node_without_the_bundled_one() {
        assert_eq!(
            pick(Some(Path::new("app")), |_| false),
            PathBuf::from("node")
        );
        assert_eq!(pick(None, |_| true), PathBuf::from("node"));
    }

    #[test]
    fn accepts_the_required_version_and_newer() {
        for text in ["v24.15.0\r\n", "v24.23.0", "v25.0.0"] {
            assert_eq!(check_version(text), Ok(()), "{text}");
        }
    }

    #[test]
    fn older_version_is_refused_with_its_number() {
        for (text, found) in [("v24.14.9", "24.14.9"), ("v22.20.0\n", "22.20.0")] {
            assert_eq!(
                check_version(text),
                Err(ShellError::NodeOutdated(found.into()))
            );
        }
    }

    #[test]
    fn something_that_is_not_a_node_version_counts_as_missing() {
        for text in ["", "abc", "v24"] {
            assert_eq!(check_version(text), Err(ShellError::NodeMissing), "{text}");
        }
    }

    #[test]
    fn required_version_matches_package_json() {
        let manifest: serde_json::Value =
            serde_json::from_str(include_str!("../../../../package.json")).expect("valid json");
        let expected = format!(">={}.{}.0", REQUIRED.0, REQUIRED.1);
        assert_eq!(manifest["engines"]["node"], expected);
    }
}
