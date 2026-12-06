// Punto de entrada del job `difundir` (ADR 0003, pasos 3 a 6). Recibe la ruta
// de la propuesta aprobada, `difusiones/<slug>.json`. Solo arma las piezas: la
// lógica y sus tests están en src/application/.

import { appendFile, writeFile } from "node:fs/promises";
import {
  resultSummary,
  runBroadcast,
  windowNotice,
} from "../application/broadcast-job.ts";
import { parseCancelWindowSeconds } from "../domain/broadcast/cancel-window.ts";
import { createBufferClient } from "../infrastructure/buffer/client.ts";
import { createBufferPostingPlatform } from "../infrastructure/buffer/posting-platform.ts";
import {
  DEFAULT_CONTENT_URL,
  readBroadcastRecord,
} from "../infrastructure/content/broadcast-record.ts";
import { createDraftsFile } from "../infrastructure/drafts/drafts-file.ts";
import { readProposalFile } from "../infrastructure/proposal/proposal-file.ts";
import { DEFAULT_BUFFER_API_URL, required, type Env } from "./env.ts";

type BroadcastCliOptions = {
  readonly proposalPath: string | undefined;
  readonly env: Env;
  readonly now: () => Date;
  readonly wait: (ms: number) => Promise<void>;
  readonly log: (message: string) => void;
};

// Arma las piezas con lo que recibe y devuelve el resultado sin tocarlo: lo
// escribe quien la llama, al final del archivo.
async function main({
  proposalPath,
  env,
  now,
  wait,
  log,
}: BroadcastCliOptions) {
  if (!proposalPath) throw new Error("Usage: pnpm broadcast <proposal file>");

  // Primero lo que puede fallar sin tocar Buffer (ADR 0003, paso 4).
  const cancelWindowSeconds = parseCancelWindowSeconds(
    env.BROADCAST_CANCEL_WINDOW_SECONDS,
  );
  const proposal = await readProposalFile(proposalPath);
  const record = await readBroadcastRecord(
    env.CONTENT_URL || DEFAULT_CONTENT_URL,
    proposal.story,
  );

  const platform = await createBufferPostingPlatform({
    client: createBufferClient({
      apiUrl: env.BUFFER_API_URL || DEFAULT_BUFFER_API_URL,
      apiKey: required(env, "BUFFER_API_KEY"),
    }),
    organizationId: required(env, "BUFFER_ORGANIZATION_ID"),
    now,
  });

  const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID } = env;
  const runUrl = GITHUB_RUN_ID
    ? `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`
    : undefined;

  return runBroadcast({
    proposal,
    record,
    platform,
    draftLog: createDraftsFile(env.BROADCAST_DRAFTS_PATH || "drafts.json"),
    cancelWindowSeconds,
    now,
    wait,
    // La ventana va al log en vivo: es lo único que se ve mientras el job
    // corre. GitHub muestra el resumen del job cuando el job termina, con la
    // ventana ya cerrada.
    announce: async ({ drafts, closesAt }) => {
      log(
        windowNotice({
          story: proposal.story,
          platform: platform.name,
          drafts,
          closesAt,
          runUrl,
        }),
      );
    },
  });
}

const env = process.env;
main({
  proposalPath: process.argv[2],
  env,
  now: () => new Date(),
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  log: console.log,
})
  .then(async (result) => {
    await writeFile(
      env.BROADCAST_RESULT_PATH || "broadcast-result.json",
      `${JSON.stringify(result, null, 2)}\n`,
    );
    // El resumen de la ejecución en Actions, si corre ahí.
    const summary = resultSummary(result);
    console.log(summary);
    const summaryPath = env.GITHUB_STEP_SUMMARY;
    if (summaryPath) await appendFile(summaryPath, `${summary}\n`);

    // Lo que quedó sin estado final no se registra: queda en Buffer, y el
    // job falla para que el equipo lo revise.
    if (result.unresolved.length > 0) {
      console.error(
        `::error title=Unconfirmed broadcast::${result.unresolved.length} post(s) without a final state in ${result.platform}`,
      );
      process.exitCode = 1;
    }
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
