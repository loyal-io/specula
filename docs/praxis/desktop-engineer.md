# Specula: regras do Engenheiro Desktop

Arquivo do projeto (contrato da skill `desktop-engineer`). Lido da spec `docs/specs/001-leitor.md` e do `CLAUDE.md` em 2026-12-08. Vale este arquivo se divergir da skill. Antes de mexer em qualquer coisa: ler a `LICENSE` do repositório.

## 1. Pilha

- Tauri 2.13.0 (crate e CLI), `tauri-build` 2.8.0, `tauri-plugin-dialog` 2.9.0 (segundo a spec; conferir no `Cargo.lock` quando existir).
- Alvo: Windows, WebView2. Compilar exige Rust (MSVC) e C++ Build Tools, só na máquina de desenvolvimento.
- Pacote `apps/desktop` (`@specula/desktop`); Rust, o mínimo possível.

## 2. Camadas e imports

- O `desktop` é Rust e NÃO importa nenhum pacote TypeScript. Fala com o server só pelo processo (stdout) e a tela só por HTTP em `127.0.0.1`.
- O server (Node) é o coração do produto; o app é uma casca fina: janela, liga e desliga o server.

## 3. Erros

- Erro em Rust vira código estável (sem texto livre). Se o server sair antes de ficar pronto, a janela mostra a mensagem de erro dele. Contrato de códigos: a definir com o software-architect (lacuna).

## 4. Permissões e capabilities

- SEM ponte com o Rust: a tela não usa a API do Tauri; nenhuma permissão concedida à página.
- Qualquer permissão nova, command novo ou janela com URL remota = pergunta ao mantenedor (nunca sozinho).
- A janela só navega para o endereço `127.0.0.1` anunciado pelo server.

## 5. Arquivos e SO

- Fluxo da spec: recebe a pasta (já conferida pelo comando `specula`) ou, aberto pelo ícone, mostra "Selecionar pasta" (dialog usado só pelo Rust; cancelou: o app fecha). Abre janela com página local de espera "Abrindo…", título `Specula · <nome da pasta>`.
- Liga `node <...>/packages/server/src/main.ts <pasta> --app` sem janela de console; lê o stdout até `specula:ready` e leva a janela ao endereço. Fechou a janela: desliga o server. Uma janela (e um server) por pasta.
- O Specula só lê e NUNCA altera arquivos do usuário.
- Observar mudanças em tempo real hoje é do SERVIDOR (`fs.watch` recursivo, lote de 100 ms, aviso por SSE). A casca não vigia pastas, salvo decisão nova do mantenedor.
- Fase B (depois): o server empacotado como sidecar, Node embutido, instalador.

## 6. Privacidade e logs

- O conteúdo dos arquivos do usuário e os caminhos completos nunca vão para log da casca. Nada sai da máquina.

## 7. Verificação

- `pnpm lint:rust` (`cargo fmt --check` e `cargo clippy -- -D warnings`), `cargo test`, `pnpm desktop:build`. Quem roda: o mantenedor.
- Hooks do Claude rodam checagem Rust quando um `.rs` muda.

## 8. Decisões do mantenedor

- 2026-12-07: Specula é produto único, leve; nunca comparar nem definir por outras ferramentas (nada disso em README/docs); tom profissional.
- 2026-12-07: GitHub público com proteções: nenhuma mudança sem aprovação do mantenedor; licença que proíbe copiar/vender/distribuir (forks para uso pessoal permitidos).
- Leveza (Tauri) é diferencial a MEDIR antes de prometer.

## 9. Pendências conhecidas

- Meta de memória: medir a RAM atual (casca + WebView2 + server Node) e propor a meta; só depois entra em README.
- Pesquisa do que devs sentem falta e outras funções: pendente.
- Leitor de Markdown renderizado: definido em `docs/specs/001-leitor.md`, seção "Arquivos Markdown" (passo 5b da `0.1.0`); não é da casca.
- Contrato de códigos de erro da casca; ciclo de vida do processo filho (fechar janela e server travado).
- Divergência a confirmar: o pedido do mantenedor citava "observar mudanças em pasta" na casca; a spec põe isso no server Node.
