use std::path::{Path, PathBuf};

/// Arquivo do server, a partir da raiz do repositório.
pub const SERVER_ENTRY: &str = "packages/server/src/main.ts";

/// Só em desenvolvimento: sobe a partir de `start` até achar a raiz do repositório.
pub fn find_root(start: &Path) -> Option<PathBuf> {
    start
        .ancestors()
        .find(|dir| dir.join(SERVER_ENTRY).is_file())
        .map(Path::to_path_buf)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn finds_the_root_from_a_nested_folder() {
        let base = std::env::temp_dir().join(format!("specula-root-{}", std::process::id()));
        let entry = base.join(SERVER_ENTRY);
        let nested = base.join("apps/desktop/src-tauri/target/debug");
        fs::create_dir_all(entry.parent().expect("has parent")).expect("create server dir");
        fs::create_dir_all(&nested).expect("create nested dir");
        fs::write(&entry, "").expect("write entry");

        assert_eq!(find_root(&nested), Some(base.clone()));
        fs::remove_dir_all(&base).expect("cleanup");
    }

    #[test]
    fn returns_none_when_there_is_no_root() {
        let empty = std::env::temp_dir().join(format!("specula-noroot-{}", std::process::id()));
        fs::create_dir_all(&empty).expect("create dir");
        assert_eq!(find_root(&empty), None);
        fs::remove_dir_all(&empty).expect("cleanup");
    }
}
