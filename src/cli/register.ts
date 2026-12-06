// Punto de entrada del job `registrar` (ADR 0003, paso 6). Recibe la ruta de
// la propuesta difundida, `difusiones/<slug>.json`, y lee el resultado que
// dejó `difundir`. Solo arma las piezas: la lógica y sus tests están en
// src/application/register.ts.

import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { registerBroadcast } from "../application/register.ts";
import { parseBroadcastRecord } from "../infrastructure/content/broadcast-record.ts";
import { createGitHubClient } from "../infrastructure/github/client.ts";
import { required, type Env } from "./env.ts";

type RegisterCliOptions = {
  readonly proposalPath: string | undefined;
  readonly env: Env;
};

// Sin resultado, la difusión falló antes de crear algo en Buffer, o no llegó
// a escribirlo: no hay nada que registrar.
const readResult = async (path: string): Promise<string | null> => {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
};

// Arma las piezas con lo que recibe y devuelve el resultado sin tocarlo: lo
// escribe quien la llama, al final del archivo.
async function main({ proposalPath, env }: RegisterCliOptions) {
  if (!proposalPath) throw new Error("Usage: pnpm register <proposal file>");
  const story = basename(proposalPath, ".json");

  const resultPath = env.BROADCAST_RESULT_PATH || "broadcast-result.json";
  const content = await readResult(resultPath);
  if (content === null) return { story, registered: null };

  // El resultado trae los posts con la misma forma que el registro: se valida
  // con el mismo contrato.
  const posts = parseBroadcastRecord(content, resultPath, story);
  const registered = await registerBroadcast({
    result: { story, posts },
    github: createGitHubClient({
      apiUrl: env.GITHUB_API_URL || "https://api.github.com",
      token: required(env, "GH_TOKEN"),
      repository: "mistorias/mistorias-contenido",
    }),
    parseRecord: parseBroadcastRecord,
  });
  return { story, registered };
}

main({ proposalPath: process.argv[2], env: process.env })
  .then(({ story, registered }) => {
    if (registered === null) {
      console.log(`No broadcast result for ${story}: nothing to register.`);
    } else if (registered.pull === null) {
      console.log(`The record of ${story} already has every post.`);
    } else {
      console.log(
        `Registered ${registered.added.length} post(s) of ${story}: ${registered.pull.url}`,
      );
    }
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
