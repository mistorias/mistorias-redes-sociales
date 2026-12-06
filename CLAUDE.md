# CLAUDE.md

Guía para Claude Code (claude.ai/code) al trabajar en este repo.

## Estándares y marca

Antes de escribir código, commits o PRs, consulta:

- **[docs/STANDARDS.md](docs/STANDARDS.md)** — principios de código (SOLID,
  programación funcional, código limpio, TDD), convenciones de commits
  (conventional commits, atómicos, preemptive) y estándares de PR.
- **[docs/IDIOMA.md](docs/IDIOMA.md)** — qué idioma va en cada cosa.
- **[CONTEXT.md](CONTEXT.md)** — vocabulario del dominio.
- **[Mistorias Esencia de Marca](https://github.com/mistorias/mistorias-esencia-de-marca)**
  — empatía, transparencia, empoderamiento y claridad guían todo el trabajo.

Claude Code debe commitear de forma atómica en este repo: cada commit es un
punto seguro al que se puede volver. Ver
[docs/STANDARDS.md](docs/STANDARDS.md#atomic-commits).

## Comandos

Ver [CONTRIBUTING.md](CONTRIBUTING.md). Los de código son `pnpm typecheck`,
`pnpm lint:code`, `pnpm lint:exports`, `pnpm test`, `pnpm test:coverage` y
`pnpm mutation-test`.

## Hooks

`.claude/settings.json` configura hooks que corren **solo dentro de sesiones de
Claude Code**, no con el `git` de tu terminal:

- Tras cada `git commit`: tipos, formato, exports sin uso (knip), tests con
  cobertura y lint de markdown, lo mismo que corre la CI salvo el mutation
  testing, que tarda demasiado para cada commit. Si algo falla, el commit existe
  pero no debe subirse hasta corregirlo.
- Antes de cada `git push`: se bloquea si el destino es `main` o `master`. Se
  juzga por adónde va de verdad el push (destino explícito, `cd`, `git -C`), no
  por la rama de la sesión, y solo se rechaza esa llamada, sin detener la
  sesión. La lógica está en `.claude/hooks/block-push-to-main.mjs`, con tests en
  `tests/block-push-to-main.test.ts`. El trabajo va por PR.

Si un hook estorba, `git commit --no-verify` lo salta. Úsalo poco: lo que atrapa
lo atraparía CI después, con más costo.

## Revisión de estándares (antes de commitear)

Tras modificar código y **antes** de `git commit`, corre el subagente
`revisor-de-estandares` (`.claude/agents/revisor-de-estandares.md`) sobre el
diff y corrige lo que reporte. Solo lee: nunca edita. Las reglas que aplica
viven en los documentos de arriba y en ningún otro lado. Un renombre que pida va
en su propio commit.
