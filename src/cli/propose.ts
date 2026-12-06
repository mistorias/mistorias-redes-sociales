// Punto de entrada del job `proponer`. Solo arma las piezas y llama al job;
// la lógica y sus tests están en src/application/propose.ts.

import {
  DEFAULT_STORY_FEED_URL,
  readStoryFeed,
} from "../infrastructure/feed/story-feed.ts";
import { createGitHubClient } from "../infrastructure/github/client.ts";
import { BROADCAST_SINCE, proposeBroadcasts } from "../application/propose.ts";
import { required, type Env } from "./env.ts";

// Arma las piezas con lo que recibe y devuelve el resultado sin imprimir
// nada: la salida la decide quien la llama, al final del archivo.
async function main({ env }: { env: Env }) {
  return proposeBroadcasts({
    readStories: () =>
      readStoryFeed(env.SITE_FEED_URL || DEFAULT_STORY_FEED_URL),
    since: BROADCAST_SINCE,
    github: createGitHubClient({
      apiUrl: env.GITHUB_API_URL || "https://api.github.com",
      token: required(env, "GH_TOKEN"),
      repository: required(env, "GITHUB_REPOSITORY"),
    }),
  });
}

main({ env: process.env })
  .then(({ opened, skipped, failed }) => {
    for (const { slug, url } of opened) console.log(`Opened ${slug}: ${url}`);
    for (const { slug, reason } of skipped) {
      console.log(`Skipped ${slug}: ${reason}`);
    }
    for (const { slug, error } of failed) {
      console.error(`::error title=${slug}::${error}`);
    }
    if (opened.length + skipped.length + failed.length === 0) {
      console.log(`No stories published since ${BROADCAST_SINCE}.`);
    }
    if (failed.length > 0) process.exitCode = 1;
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
