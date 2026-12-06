// Punto de entrada del smoke test de Buffer (ADR 0004): comprueba la llave y
// los canales sin escribir nada. Se lanza a mano desde Actions; ver
// docs/configuracion-inicial.md.

import { appendFile } from "node:fs/promises";
import { createReadOnlyBufferClient } from "../infrastructure/buffer/client.ts";
import {
  checkChannels,
  smokeTestSummary,
} from "../infrastructure/buffer/smoke-test.ts";
import { DEFAULT_BUFFER_API_URL, required, type Env } from "./env.ts";

// Arma las piezas con lo que recibe y devuelve el resultado sin imprimir
// nada: la salida la decide quien la llama, al final del archivo.
async function main({ env }: { env: Env }) {
  return checkChannels({
    client: createReadOnlyBufferClient({
      apiUrl: env.BUFFER_API_URL || DEFAULT_BUFFER_API_URL,
      apiKey: required(env, "BUFFER_API_KEY"),
    }),
    organizationId: required(env, "BUFFER_ORGANIZATION_ID"),
  });
}

const env = process.env;
main({ env })
  .then(async (checks) => {
    const summary = smokeTestSummary(checks);
    console.log(summary);
    if (env.GITHUB_STEP_SUMMARY) {
      await appendFile(env.GITHUB_STEP_SUMMARY, `${summary}\n`);
    }
    // Una red sin canal listo haría fallar la próxima difusión.
    const notReady = checks.filter(({ state }) => state !== "ready");
    for (const { network, state } of notReady) {
      console.error(`::error title=Channel not ready::${network} is ${state}`);
    }
    if (notReady.length > 0) process.exitCode = 1;
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
