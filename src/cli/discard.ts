// Punto de entrada del paso `if: cancelled()` del job `difundir` (ADR 0003,
// paso 4): borra los borradores anotados en drafts.json.

import { discardLoggedDrafts } from "../application/discard.ts";
import { createBufferClient } from "../infrastructure/buffer/client.ts";
import { createBufferPostingPlatform } from "../infrastructure/buffer/posting-platform.ts";
import { createDraftsFile } from "../infrastructure/drafts/drafts-file.ts";
import { DEFAULT_BUFFER_API_URL, required } from "./env.ts";

const { discarded, failed } = await discardLoggedDrafts({
  platform: await createBufferPostingPlatform({
    client: createBufferClient({
      apiUrl: process.env.BUFFER_API_URL || DEFAULT_BUFFER_API_URL,
      apiKey: required("BUFFER_API_KEY"),
    }),
    organizationId: required("BUFFER_ORGANIZATION_ID"),
    now: () => new Date(),
  }),
  draftLog: createDraftsFile(
    process.env.BROADCAST_DRAFTS_PATH || "drafts.json",
  ),
});

for (const { network, reference } of discarded) {
  console.log(`Discarded the ${network} draft ${reference}`);
}
if (discarded.length + failed.length === 0) {
  console.log("There were no drafts to discard.");
}
// Un borrador que queda no se publica solo, pero hay que borrarlo a mano.
for (const { draft, error } of failed) {
  console.error(
    `::error title=Draft not deleted::${draft.network} ${draft.reference}: ${error}`,
  );
}
if (failed.length > 0) process.exitCode = 1;
