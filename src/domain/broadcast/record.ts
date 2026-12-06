// Una entrada del registro de difusión: lo que salió, o no pudo salir, en una
// red. Las claves son las del contrato de mistorias-contenido
// (docs/registro-de-difusion.md), que solo admite `difundido` y `fallido`.

import type { Network } from "../proposal/proposal.ts";

export type RecordedPost = {
  readonly network: Network;
  // Nombra a Buffer, aunque el resto del dominio no lo haga, porque es la clave
  // del contrato de mistorias-contenido y mistorias-web la valida en
  // src/lib/content/story-broadcast.ts. Renombrarla pide cambiar los tres
  // repos a la vez y migrar los `difusion.json` ya escritos; no se hizo al
  // sacar a Buffer de los mensajes de la aplicación para no cambiar el
  // contrato por un nombre.
  readonly bufferId: string;
  readonly status: "difundido" | "fallido";
  readonly scheduledAt: string;
  // `null` si el post falló.
  readonly publishedAt: string | null;
  // El texto releído de Buffer, que es el que salió (ADR 0003, paso 6).
  readonly text: string;
  readonly url: string;
};

// Las redes donde la historia ya salió: ahí no se vuelve a difundir (ADR
// 0003, paso 7). Un `fallido` no cuenta: el equipo puede decidir reintentarlo.
export const broadcastNetworks = (
  posts: readonly RecordedPost[],
): readonly Network[] => [
  ...new Set(
    posts
      .filter(({ status }) => status === "difundido")
      .map(({ network }) => network),
  ),
];
