// El post de una red mientras se difunde: primero un borrador, luego agendado
// y, al final, difundido o fallido (ver CONTEXT.md).

import type { Network } from "../proposal/proposal.ts";

// `reference` es el identificador que la plataforma le dio al post; para el
// dominio es opaco, solo sirve para volver a pedirlo.
export type Draft = {
  readonly network: Network;
  readonly reference: string;
  readonly text: string;
};

// Los valores de dominio se escriben en castellano (docs/IDIOMA.md). `agendado`
// es el post que está en la cola y todavía no tiene confirmación;
// `desconocido`, el que la plataforma da en un estado que no lleva a ninguno
// de los otros, como un post que volvió a borrador.
type PostState = "agendado" | "difundido" | "fallido" | "desconocido";

export type PostOutcome = {
  readonly state: PostState;
  readonly text: string;
  // Cuándo salió, en ISO 8601; `null` mientras no haya salido.
  readonly publishedAt: string | null;
  readonly error: string | null;
  // El estado tal como lo da la plataforma, para que el equipo lo revise.
  readonly platformStatus: string;
};
