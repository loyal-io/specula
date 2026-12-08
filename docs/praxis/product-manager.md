---
name: specula-product-manager
description: Visão, público, roteiro e pendências de produto do Specula
---

# Specula: regras para o Gerente de Produto

Arquivo do PROJETO (contrato em `core/project-file-contract.md` da skill product-manager). Fontes: `CLAUDE.md` (lido em 2026-12-08) e decisões do mantenedor repassadas na mesma data; docs/specs NÃO relidos aqui: conferir antes de decidir. Se divergir, vale o original.

## 1. Pilha

- Aplicativo desktop (Tauri) da Loyal; monorepo com server local, client Vue e shared; só leitura nesta fase.

## 2. Objetivo e meta

- Produto único, sem integração de IA limitada, para quem trabalha com IA sem editor. Precisa validar se os devs o enxergam como o projeto o define.

## 3. Público e problema

- Devs experientes com Engenharia Aplicada em IA. Tom profissional, de empresa.
- Leveza é diferencial a MEDIR antes de prometer em README.
- REGRA: nunca comparar nem definir o Specula por outras ferramentas, em nenhum texto do projeto.

## 4. Roteiro e escopo atual

- v0.1.0: abrir pasta de projeto, navegar nos arquivos, atualizar em tempo real. Também ler arquivos .md renderizados (decisão do mantenedor; ver `docs/specs/001-leitor.md`, seção "Arquivos Markdown" (passo 5b da `0.1.0`)).
- v0.2.0: mostrar o que a IA mudou (diff).
- Chat com IA: dificuldade desconhecida, avaliar depois. Outras funções: planejar depois.
- Mudar o escopo de uma versão é decisão do mantenedor.

## 5. Aquisição e validação

- Nada validado ainda. Pendente: pesquisa de mercado sobre o que devs sentem falta e pesquisa do que mais o Specula pode ter (research-analyst); medir a RAM atual e propor meta de memória.
- Repositório público no GitHub com proteções e licença que proíbe copiar/vender/distribuir; forks pessoais permitidos. Ler a LICENSE antes de mexer.

## 6. Métricas

- A definir após a pesquisa. Candidata: uso de memória (medido) e pessoas que usam toda semana.

## 7. Verificação

- Critério da v0.1.0: abrir um projeto real, navegar e ver mudanças ao vivo com uso de memória dentro da meta (a definir após medir).

## 8. Decisões do mantenedor

- 2026-12-07: Roteiro v0.1.0 e v0.2.0 como acima. 2026-12-08: precisa visualizar .md.

## 9. Pendências conhecidas

- Pesquisa de mercado; medir RAM; README já reescrito (não prometer leveza sem medir).
