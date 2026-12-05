// Una entrada del registro de difusión: lo que salió, o no pudo salir, en una
// red. Las claves son las del contrato de mistorias-contenido
// (docs/registro-de-difusion.md), que solo admite `difundido` y `fallido`.

import type { Network } from "../proposal/proposal.ts";

export type RecordedPost = {
  readonly network: Network;
  readonly bufferId: string;
  readonly status: "difundido" | "fallido";
  readonly scheduledAt: string;
  // `null` si el post falló.
  readonly publishedAt: string | null;
  // El texto releído de Buffer, que es el que salió (ADR 0003, paso 6).
  readonly text: string;
  readonly url: string;
};
