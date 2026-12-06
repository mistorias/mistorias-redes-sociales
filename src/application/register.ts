// Job `registrar` (ADR 0003, paso 6): lleva lo que salió en la difusión al
// registro de la historia en mistorias-contenido, siempre por PR
// (docs/registro-de-difusion.md de ese repo).

import type { RecordedPost } from "../domain/broadcast/record.ts";
import type { BroadcastResult } from "./broadcast-job.ts";
import type { GitHubClient, PullRequest } from "./ports.ts";

const BASE_BRANCH = "main";

export type RegisterOptions = {
  readonly result: Pick<BroadcastResult, "story" | "posts">;
  // El GitHub de mistorias-contenido.
  readonly github: GitHubClient;
  // Valida el registro leído; `source` solo sirve para los errores.
  readonly parseRecord: (
    content: string,
    source: string,
    slug: string,
  ) => readonly RecordedPost[];
};

export type RegisterResult = {
  readonly added: readonly RecordedPost[];
  // El PR con el registro, o `null` si no había nada que agregar.
  readonly pull: PullRequest | null;
};

// La rama del PR de registro de una historia. La lee también `difundir`, para
// no volver a publicar lo que espera ahí sin fusionar.
export const recordBranch = (slug: string) => `registro/${slug}`;

const recordPath = (slug: string) => `stories/${slug}/difusion.json`;

// `chore` y no `feat`: el registro no cambia nada que el lector vea (la web
// lo valida, pero no lo muestra). Lo nuevo es la historia, no su difusión.
const title = (slug: string) =>
  `chore(historias): se registra la difusión de ${slug}`;

const pullRequestBody = (
  slug: string,
  added: readonly RecordedPost[],
): string =>
  [
    "## Qué",
    "",
    `Registro de la difusión de la historia \`${slug}\` en ` +
      `\`${recordPath(slug)}\`.`,
    "",
    ...added.map(({ network, status, publishedAt }) =>
      publishedAt === null
        ? `- ${network}: ${status}`
        : `- ${network}: ${status} (${publishedAt})`,
    ),
    "",
    "Lo abrió el job `registrar` de mistorias-redes-sociales al terminar " +
      "la difusión. Revisa las entradas y hazlo disponible.",
  ].join("\n");

export const registerBroadcast = async ({
  result: { story, posts },
  github,
  parseRecord,
}: RegisterOptions): Promise<RegisterResult> => {
  if (posts.length === 0) return { added: [], pull: null };

  const path = recordPath(story);
  const branch = recordBranch(story);
  // Un PR de registro sin fusionar ya tiene entradas que main no tiene: se
  // suma a ese.
  const open = await github.openPullRequest(branch);
  const file = await github.readFile(path, open ? branch : BASE_BRANCH);
  const existing = file ? parseRecord(file.content, path, story) : [];

  // Un reintento agrega una entrada nueva y conserva la anterior: el
  // bufferId es lo que distingue una de otra.
  const known = new Set(existing.map(({ bufferId }) => bufferId));
  const added = posts.filter(({ bufferId }) => !known.has(bufferId));
  if (added.length === 0) return { added, pull: null };

  if (!open) {
    await github.createOrResetBranch(
      branch,
      await github.branchSha(BASE_BRANCH),
    );
  }
  await github.writeFile({
    path,
    branch,
    content: `${JSON.stringify({ story, posts: [...existing, ...added] }, null, 2)}\n`,
    message: title(story),
    ...(file ? { sha: file.sha } : {}),
  });
  const pull =
    open ??
    (await github.createPullRequest({
      title: title(story),
      head: branch,
      base: BASE_BRANCH,
      body: pullRequestBody(story, added),
    }));
  return { added, pull };
};
