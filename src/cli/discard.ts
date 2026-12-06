// Punto de entrada del paso `if: cancelled()` del job `difundir` (ADR 0003,
// paso 4): borra los borradores anotados en drafts.json.

import { discardDrafts } from "../application/discard.ts";
import { createBufferClient } from "../infrastructure/buffer/client.ts";
import { createBufferPostingPlatform } from "../infrastructure/buffer/posting-platform.ts";
import { createDraftsFile } from "../infrastructure/drafts/drafts-file.ts";
import { DEFAULT_BUFFER_API_URL, required, type Env } from "./env.ts";

// Arma las piezas con lo que recibe y devuelve el resultado sin imprimir
// nada: la salida la decide quien la llama, al final del archivo.
async function main({ env, now }: { env: Env; now: () => Date }) {
  return discardDrafts({
    platform: await createBufferPostingPlatform({
      client: createBufferClient({
        apiUrl: env.BUFFER_API_URL || DEFAULT_BUFFER_API_URL,
        apiKey: required(env, "BUFFER_API_KEY"),
      }),
      organizationId: required(env, "BUFFER_ORGANIZATION_ID"),
      now,
    }),
    draftLog: createDraftsFile(env.BROADCAST_DRAFTS_PATH || "drafts.json"),
  });
}

main({ env: process.env, now: () => new Date() })
  .then(({ discarded, failed }) => {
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
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
