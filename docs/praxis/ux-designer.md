---
name: specula-ux-designer
description: Público, fluxo, tom e decisões do Specula para o cargo Designer de UX
---

# Specula: regras para o Designer de UX

Arquivo do PROJETO (contrato em `core/project-file-contract.md` da skill ux-designer). Fonte: `CLAUDE.md` (lido em 2026-12-08); `docs/specs/001-leitor.md` NÃO relida aqui: conferir antes de decidir. Se divergir, vale o original.

## 1. Pilha

- Aplicativo desktop (Tauri); tela em Vue no pacote `client`, código com Shiki. Só leitura nesta fase.

## 2. Camadas e imports

- Texto de tela vive no `client` (componentes); mensagens de erro em `app-error.ts` (`@specula/shared`). O UX escreve; o frontend-engineer implementa.

## 3. Erros

- Erro vem como código; a tela mostra `getErrorMessage(error)`. Mensagem em 2 frases (o que houve + o que fazer), tom formal e impessoal ("Não foi possível…", "tente novamente"), sem coloquialismo e sem culpar.

## 4. Biblioteca de UI

- Definida pela spec/CLAUDE.md do projeto: conferir antes de indicar componente; nunca criar do zero sem perguntar.

## 5. Telas e rotas

- Fluxo da v0.1.0: abrir pasta → navegar pelos arquivos → ver atualização ao vivo. Arquivos .md aparecem renderizados.
- Mudar fluxo aprovado = pergunta primeiro.

## 6. Texto e público

- Público: devs experientes que trabalham com Engenharia Aplicada em IA. Tom profissional, direto, sem enfeite e sem jargão de marketing.
- Dark e light com o mesmo capricho; toda cor vem de variável com par claro/escuro (regra do CLAUDE.md); mudar cores = nunca sozinho.
- Nunca comparar o Specula com outra ferramenta em nenhum texto.
- Texto em tela precisa de acessibilidade por teclado (público técnico usa muito).

## 7. Verificação

- Checklist de `core/accessibility-wcag.md` em claro e escuro; foco visível; navegação por teclado na árvore de arquivos.

## 8. Decisões do mantenedor

- 2026-12-07: roteiro v0.1.0 (navegar) e v0.2.0 (diff). 2026-12-08: o Specula precisa mostrar .md renderizado.

## 9. Pendências conhecidas

- Leitor de .md: versão e comportamento definidos em `docs/specs/001-leitor.md`, seção "Arquivos Markdown" (passo 5b da `0.1.0`).
- Estados da árvore de arquivos (pasta vazia, arquivo grande, sem permissão): definir com a spec.
- Nível de acessibilidade alvo (A ou AA).
