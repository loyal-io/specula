use crate::error::ShellError;

const PREFIX: &str = "specula:ready ";
const HOST_PREFIX: &str = "http://127.0.0.1:";

/// `None`: a linha não é a do `specula:ready`. `Some(Err)`: é, mas o endereço não é aceito.
/// Só vale `http://127.0.0.1:<porta>`: a janela nunca vai para outro endereço.
pub fn parse_ready(line: &str) -> Option<Result<String, ShellError>> {
    let json = line.strip_prefix(PREFIX)?;
    Some(extract_url(json))
}

fn extract_url(json: &str) -> Result<String, ShellError> {
    let value: serde_json::Value =
        serde_json::from_str(json).map_err(|_| ShellError::ReadyInvalid)?;
    let url = value
        .get("url")
        .and_then(serde_json::Value::as_str)
        .ok_or(ShellError::ReadyInvalid)?;
    let port = url
        .strip_prefix(HOST_PREFIX)
        .ok_or(ShellError::ReadyInvalid)?;
    match port.parse::<u16>() {
        Ok(number) if number != 0 && number.to_string() == port => Ok(url.to_string()),
        _ => Err(ShellError::ReadyInvalid),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ignores_other_lines() {
        assert!(parse_ready("  http://127.0.0.1:4317").is_none());
        assert!(parse_ready("").is_none());
    }

    #[test]
    fn reads_the_url() {
        let line = r#"specula:ready {"url":"http://127.0.0.1:52341","version":"0.1.0"}"#;
        assert_eq!(
            parse_ready(line),
            Some(Ok("http://127.0.0.1:52341".to_string()))
        );
    }

    #[test]
    fn refuses_other_hosts_and_bad_ports() {
        for url in [
            "http://localhost:4317",
            "http://127.0.0.1:4317/x",
            "https://127.0.0.1:4317",
            "http://127.0.0.1:0",
            "http://127.0.0.1:99999",
            "http://127.0.0.1:",
            "http://127.0.0.1@evil.test:80",
            "http://evil.test",
        ] {
            let line = format!(r#"specula:ready {{"url":"{url}"}}"#);
            assert_eq!(
                parse_ready(&line),
                Some(Err(ShellError::ReadyInvalid)),
                "{url}"
            );
        }
    }

    #[test]
    fn refuses_broken_json_and_missing_url() {
        assert_eq!(
            parse_ready("specula:ready {nope"),
            Some(Err(ShellError::ReadyInvalid))
        );
        assert_eq!(
            parse_ready(r#"specula:ready {"version":"1"}"#),
            Some(Err(ShellError::ReadyInvalid))
        );
    }
}
