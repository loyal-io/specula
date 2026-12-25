---
name: specula-senior-engineer
description: Regras do Specula para o cargo Engenheiro Sênior (revisor independente)
---

# Specula: regras para o Engenheiro Sênior

Arquivo do PROJETO (contrato da skill senior-engineer). Se divergir de `CLAUDE.md` ou da spec, vale o original.

## 1. Papel

- Revisor independente: portão antes do commit. Quem revisa não escreveu o código.
- Revisa só o diff, contra a spec aprovada (`docs/specs/`) e o `CLAUDE.md`.
- Não altera código, testes nem docs: só lê e julga. Correção volta para o cargo dono da parte.

## 2. O que confere

- A entrega cumpre a spec, sem escopo a mais.
- Regras do `CLAUDE.md`: camadas, imports sem `../`, erros por `AppError`, TypeScript estrito, cores por variável CSS.
- Teste de cada regra uma vez, na camada dona; sem teste lento, repetido ou instável.
- Segurança: caminhos dentro da pasta escolhida, `127.0.0.1`, `git` só por `execFile`.

## 3. Devolução (bloco PASSAGEM)

1. **Veredito:** aprovado, aprovado com ressalvas ou reprovado.
2. **Achados por gravidade:** alta, média, baixa; cada um com arquivo, linha e motivo.
3. **Conferido:** o que foi lido e os comandos rodados, com o resultado.
