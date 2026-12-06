// Borra los borradores de una difusión que no llegó a agendarse: al cancelar
// la ejecución (ADR 0003, paso 4) o cuando `difundir` falla a medio camino.

import type { Draft } from "../domain/broadcast/draft.ts";
import type { DraftLog, PostingPlatform } from "./ports.ts";

type DiscardResult = {
  readonly discarded: readonly Draft[];
  readonly failed: readonly { draft: Draft; error: string }[];
};

// Borra los borradores dados o, si no se dan, los de la nota. Intenta todos
// aunque alguno falle, y en la nota quedan solo los que no pudo borrar: cada
// uno es un borrador que alguien tendría que borrar a mano.
export const discardDrafts = async ({
  platform,
  draftLog,
  drafts,
}: {
  readonly platform: PostingPlatform;
  readonly draftLog: DraftLog;
  readonly drafts?: readonly Draft[];
}): Promise<DiscardResult> => {
  const discarded: Draft[] = [];
  const failed: { draft: Draft; error: string }[] = [];
  for (const draft of drafts ?? (await draftLog.read())) {
    try {
      await platform.discard(draft);
      discarded.push(draft);
    } catch (error) {
      failed.push({
        draft,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  await draftLog.write(failed.map(({ draft }) => draft));
  return { discarded, failed };
};
