// Borra los borradores de una difusión que no llegó a agendarse: al cancelar
// la ejecución (ADR 0003, paso 4) o cuando `difundir` falla a medio camino.

import type { Draft } from "../domain/broadcast/draft.ts";
import type { DraftLog, PostingPlatform } from "./ports.ts";

export type DiscardResult = {
  readonly discarded: readonly Draft[];
  readonly failed: readonly { draft: Draft; error: string }[];
};

// Intenta todos aunque alguno falle: cada borrador que queda es uno que alguien
// tendría que borrar a mano.
export const discardEach = async (
  platform: PostingPlatform,
  drafts: readonly Draft[],
): Promise<DiscardResult> => {
  const discarded: Draft[] = [];
  const failed: { draft: Draft; error: string }[] = [];
  for (const draft of drafts) {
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
  return { discarded, failed };
};

// Solo quedan anotados los que no se pudieron borrar, para volver a intentarlo.
export const discardLoggedDrafts = async ({
  platform,
  draftLog,
}: {
  readonly platform: PostingPlatform;
  readonly draftLog: DraftLog;
}): Promise<DiscardResult> => {
  const result = await discardEach(platform, await draftLog.read());
  await draftLog.write(result.failed.map(({ draft }) => draft));
  return result;
};
