// Lo que el caso de uso necesita del mundo exterior. La aplicación define
// estos tipos y la infraestructura los implementa, así que las dependencias
// apuntan hacia adentro (docs/STANDARDS.md).

import type { Draft, PostOutcome } from "../domain/broadcast/draft.ts";
import type { Network } from "../domain/proposal/proposal.ts";
import type { Story } from "../domain/story.ts";

// De dónde salen las historias publicadas.
export type StoryFeed = () => Promise<readonly Story[]>;

export type PullRequest = { readonly number: number; readonly url: string };

export type GitHubClient = {
  readonly owner: string;
  fileExists: (path: string, ref: string) => Promise<boolean>;
  // El contenido del archivo en `ref` y su sha, o `null` si no existe.
  readFile: (
    path: string,
    ref: string,
  ) => Promise<{ content: string; sha: string } | null>;
  // El PR abierto desde la rama, o `null` si no hay ninguno.
  openPullRequest: (branch: string) => Promise<PullRequest | null>;
  branchSha: (branch: string) => Promise<string>;
  createOrResetBranch: (branch: string, sha: string) => Promise<void>;
  writeFile: (file: {
    path: string;
    branch: string;
    content: string;
    message: string;
    // El sha del archivo que se reemplaza; sin él, se crea.
    sha?: string;
  }) => Promise<void>;
  createPullRequest: (pull: {
    title: string;
    head: string;
    base: string;
    body: string;
  }) => Promise<PullRequest>;
};

type DraftRequest = {
  readonly network: Network;
  readonly text: string;
  readonly image: { readonly url: string; readonly altText: string };
};

// La plataforma donde viven los posts mientras se difunde (hoy, Buffer). Habla
// en el vocabulario del dominio: quien la implementa traduce a su API.
export type PostingPlatform = {
  // Como la conoce el equipo, para los mensajes: la aplicación no la nombra.
  readonly name: string;
  // Las redes que la plataforma puede usar ahora: las desconectadas o
  // bloqueadas no aparecen.
  readonly connectedNetworks: readonly Network[];
  createDraft: (request: DraftRequest) => Promise<Draft>;
  // Vuelve a pedir el borrador, por si alguien editó su texto en la plataforma.
  readDraft: (draft: Draft) => Promise<Draft>;
  // Pasa el borrador a agendado para la hora dada (ISO 8601).
  schedule: (draft: Draft, scheduledFor: string) => Promise<void>;
  discard: (draft: Draft) => Promise<void>;
  readOutcome: (draft: Draft) => Promise<PostOutcome>;
};

// La nota de los borradores que existen en la plataforma y todavía no se
// agendaron. La lee el paso que corre al cancelar la ejecución (ADR 0003, paso
// 4), cuando el proceso que los creó ya no está para borrarlos.
export type DraftLog = {
  read: () => Promise<readonly Draft[]>;
  // Reemplaza la nota entera: una lista vacía dice que no queda nada que
  // borrar.
  write: (drafts: readonly Draft[]) => Promise<void>;
};
