// Punto de entrada del job `difundir` (ADR 0003, pasos 3 a 6). Recibe la ruta
// de la propuesta aprobada, `difusiones/<slug>.json`. Solo lee el entorno y
// arma las piezas: la lógica y sus tests están en src/application/.

import { appendFile, writeFile } from "node:fs/promises";
import {
  resultSummary,
  runBroadcast,
  windowSummary,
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
import { DEFAULT_BUFFER_API_URL, required } from "./env.ts";

const proposalPath = process.argv[2];
if (!proposalPath) throw new Error("Usage: pnpm broadcast <proposal file>");

// Primero lo que puede fallar sin tocar Buffer (ADR 0003, paso 4).
const cancelWindowSeconds = parseCancelWindowSeconds(
  process.env.BROADCAST_CANCEL_WINDOW_SECONDS,
);
const proposal = await readProposalFile(proposalPath);
const record = await readBroadcastRecord(
  process.env.CONTENT_URL || DEFAULT_CONTENT_URL,
  proposal.story,
);

const now = () => new Date();
const platform = await createBufferPostingPlatform({
  client: createBufferClient({
    apiUrl: process.env.BUFFER_API_URL || DEFAULT_BUFFER_API_URL,
    apiKey: required("BUFFER_API_KEY"),
  }),
  organizationId: required("BUFFER_ORGANIZATION_ID"),
  now,
});

// El resumen de la ejecución en Actions, si corre ahí.
const summarize = async (markdown: string) => {
  console.log(markdown);
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) await appendFile(summary, `${markdown}\n\n`);
};

const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID } = process.env;
const runUrl = GITHUB_RUN_ID
  ? `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`
  : undefined;

const result = await runBroadcast({
  proposal,
  record,
  platform,
  draftLog: createDraftsFile(
    process.env.BROADCAST_DRAFTS_PATH || "drafts.json",
  ),
  cancelWindowSeconds,
  now,
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  announce: ({ drafts, closesAt }) =>
    summarize(
      windowSummary({ story: proposal.story, drafts, closesAt, runUrl }),
    ),
});

await writeFile(
  process.env.BROADCAST_RESULT_PATH || "broadcast-result.json",
  `${JSON.stringify(result, null, 2)}\n`,
);
await summarize(resultSummary(result));

// Lo que quedó sin resolver no se registra: queda en Buffer y se cierra con
// el `workflow_dispatch` de `registrar`.
if (result.unresolved.length > 0) {
  console.error(
    `::error title=Unconfirmed broadcast::${result.unresolved.length} post(s) still scheduled in Buffer`,
  );
  process.exitCode = 1;
}
