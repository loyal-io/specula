//! Confere o Node da máquina antes de ligar o server (fase A: o Node não vem junto).

use std::process::{Command, Stdio};

use crate::error::ShellError;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

/// Sem janela de console no Windows.
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Menor versão que serve (maior, menor). A mesma do `engines` do `package.json` da raiz.
pub const REQUIRED: (u32, u32) = (24, 15);

/// `node`, sempre sem janela de console.
pub fn command() -> Command {
    #[allow(unused_mut)]
    let mut command = Command::new("node");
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
    use super::{check_version, REQUIRED};
    use crate::error::ShellError;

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
