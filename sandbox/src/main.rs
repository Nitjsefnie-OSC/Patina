//! Starts a program inside the operating system's sandbox.
//!
//! No sandbox exists yet, so this refuses to run anything. It must never fall
//! back to running a program without protection.

use std::process::ExitCode;

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match respond(&args) {
        Ok(message) => {
            println!("{message}");
            ExitCode::SUCCESS
        }
        Err(message) => {
            eprintln!("{message}");
            ExitCode::from(2)
        }
    }
}

fn respond(args: &[String]) -> Result<String, String> {
    match args {
        [flag] if flag == "--version" => {
            Ok(format!("patina-sandbox {}", env!("CARGO_PKG_VERSION")))
        }
        _ => Err("Refusing to run: the sandbox is not built yet. Only --version works.".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prints_its_version() {
        assert_eq!(
            respond(&["--version".into()]).unwrap(),
            "patina-sandbox 0.0.0"
        );
    }

    #[test]
    fn refuses_to_run_programs_unprotected() {
        assert!(respond(&["/bin/ls".into()]).is_err());
        assert!(respond(&[]).is_err());
    }
}
