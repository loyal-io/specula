//! Casca do Specula: janela, diálogo de pasta e o processo do server.
//! A lógica de leitura e de localização fica em módulos puros, testáveis sem janela.

mod error;
mod node;
mod ready;
mod root;
mod server;
mod shell;
mod supervisor;

pub fn run() {
    shell::run();
}
