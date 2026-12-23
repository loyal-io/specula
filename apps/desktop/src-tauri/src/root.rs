use std::path::{Path, PathBuf};

/// Server no código do repositório, a partir da raiz.
const SOURCE_ENTRY: &str = "packages/server/src/main.ts";
/// Server do `pnpm build`, na mesma pasta do `.exe`.
const BUILT_ENTRY: &str = "server.mjs";

/// Onde está o server. Em desenvolvimento, sobe a partir do `.exe` até a raiz do repositório;
/// no app final, só ao lado do `.exe` (nunca pega código de outra pasta por engano).
pub fn find_server(exe: &Path, development: bool) -> Option<PathBuf> {
    if development {
        return exe
            .ancestors()
            .map(|dir| dir.join(SOURCE_ENTRY))
            .find(|entry| entry.is_file());
    }
    Some(exe.parent()?.join(BUILT_ENTRY)).filter(|entry| entry.is_file())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    /// Pasta com o server do código e, se pedido, o do build ao lado do `.exe`.
    fn setup(name: &str, built: bool) -> (PathBuf, PathBuf) {
        let base = std::env::temp_dir().join(format!("specula-{name}-{}", std::process::id()));
        let source = base.join(SOURCE_ENTRY);
        let exe = base.join("apps/desktop/target/specula-desktop.exe");
        fs::create_dir_all(source.parent().expect("has parent")).expect("create server dir");
        fs::create_dir_all(exe.parent().expect("has parent")).expect("create exe dir");
        fs::write(&source, "").expect("write source");
        if built {
            fs::write(exe.with_file_name(BUILT_ENTRY), "").expect("write built");
        }
        (base, exe)
    }

    #[test]
    fn development_uses_the_source_code() {
        let (base, exe) = setup("dev", true);
        assert_eq!(find_server(&exe, true), Some(base.join(SOURCE_ENTRY)));
        fs::remove_dir_all(&base).expect("cleanup");
    }

    #[test]
    fn final_app_uses_the_server_beside_it() {
        let (base, exe) = setup("built", true);
        let expected = exe.with_file_name(BUILT_ENTRY);
        assert_eq!(find_server(&exe, false), Some(expected));
        fs::remove_dir_all(&base).expect("cleanup");
    }

    #[test]
    fn final_app_never_falls_back_to_the_source_code() {
        let (base, exe) = setup("alone", false);
        assert_eq!(find_server(&exe, false), None);
        fs::remove_dir_all(&base).expect("cleanup");
    }
}
