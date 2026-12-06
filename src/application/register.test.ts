import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import type { RecordedPost } from "../domain/broadcast/record.ts";
import { parseBroadcastRecord } from "../infrastructure/content/broadcast-record.ts";
import { createGitHubClient } from "../infrastructure/github/client.ts";
import { registerBroadcast } from "./register.ts";
import {
  startFakeServer,
  type FakeResponse,
  type FakeServer,
  type RecordedRequest,
} from "../../tests/support/fake-server.ts";

const fixture = (path: string): unknown =>
  JSON.parse(
    readFileSync(
      new URL(`../../tests/fixtures/${path}`, import.meta.url),
      "utf8",
    ),
  ) as unknown;

const SLUG = "2026-12-03-jhair-tiene-clases";
const REPO = "/repos/mistorias/mistorias-contenido";
const BRANCH = `registro/${SLUG}`;
const FILE = `stories/${SLUG}/difusion.json`;
const SHA = "b1f2a3c4d5e6f708192a3b4c5d6e7f8091a2b3c4";

const [INSTAGRAM, X] = (
  fixture("content/difusion.json") as {
    posts: RecordedPost[];
  }
).posts as [RecordedPost, RecordedPost];
const FACEBOOK: RecordedPost = {
  network: "facebook",
  bufferId: "6710a1000000000000000003",
  status: "difundido",
  scheduledAt: "2026-12-05T10:03:00-05:00",
  publishedAt: "2026-12-05T10:03:09-05:00",
  text: "Texto de Facebook",
  url: `https://mistorias.pe/historias/${SLUG}/?utm_source=facebook`,
};

// El archivo como lo devuelve la API de contenidos: el registro en base64.
const contentFile = (story: string, posts: readonly RecordedPost[]) => ({
  ...(fixture("github/content-file.json") as object),
  content: Buffer.from(JSON.stringify({ story, posts })).toString("base64"),
});

type GitHubState = {
  // Lo que ya está registrado en la rama que se lee; sin él, no hay archivo.
  recorded?: readonly RecordedPost[];
  openPull?: boolean;
  // La historia que dice el registro, si no es la que se difundió.
  recordStory?: string;
};

// Imita las rutas de la API REST de GitHub que usa `registrar`.
const gitHubHandler =
  ({ recorded, openPull, recordStory = SLUG }: GitHubState) =>
  ({ method, path }: RecordedRequest): FakeResponse => {
    const route = `${method} ${decodeURIComponent(path)}`;
    switch (route) {
      case `GET ${REPO}/pulls?state=open&head=mistorias:${BRANCH}`:
        return { body: openPull ? fixture("github/pulls-open.json") : [] };
      case `GET ${REPO}/contents/${FILE}?ref=${openPull ? BRANCH : "main"}`:
        return recorded
          ? { body: contentFile(recordStory, recorded) }
          : { status: 404, body: fixture("github/not-found.json") };
      case `GET ${REPO}/git/ref/heads/main`:
        return { body: fixture("github/ref-main.json") };
      case `POST ${REPO}/git/refs`:
        return { status: 201, body: fixture("github/ref-main.json") };
      case `PUT ${REPO}/contents/${FILE}`:
        return { status: 201, body: fixture("github/content-created.json") };
      case `POST ${REPO}/pulls`:
        return { status: 201, body: fixture("github/pull-created.json") };
      default:
        return { status: 404, body: fixture("github/not-found.json") };
    }
  };

let server: FakeServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

const register = async (
  posts: readonly RecordedPost[],
  state: GitHubState = {},
) => {
  server = await startFakeServer(gitHubHandler(state));
  const result = await registerBroadcast({
    result: { story: SLUG, posts },
    github: createGitHubClient({
      apiUrl: server.url,
      token: "ghs_token-de-prueba",
      repository: "mistorias/mistorias-contenido",
    }),
    parseRecord: parseBroadcastRecord,
  });
  return { result, github: server };
};

const calls = (github: FakeServer) =>
  github.requests.map((r) => `${r.method} ${decodeURIComponent(r.path)}`);

const written = (github: FakeServer) => {
  const put = github.requests.find(({ method }) => method === "PUT")?.body as {
    branch: string;
    message: string;
    sha?: string;
    content: string;
  };
  return {
    ...put,
    content: JSON.parse(
      Buffer.from(put.content, "base64").toString("utf8"),
    ) as unknown,
  };
};

describe("registerBroadcast", () => {
  it("abre un PR con el registro nuevo si la historia no tenía uno", async () => {
    const { result, github } = await register([INSTAGRAM, X]);

    expect(result).toEqual({
      added: [INSTAGRAM, X],
      pull: {
        number: 22,
        url: "https://github.com/mistorias/mistorias-redes-sociales/pull/22",
      },
    });
    expect(calls(github)).toEqual([
      `GET ${REPO}/pulls?state=open&head=mistorias:${BRANCH}`,
      `GET ${REPO}/contents/${FILE}?ref=main`,
      `GET ${REPO}/git/ref/heads/main`,
      `POST ${REPO}/git/refs`,
      `PUT ${REPO}/contents/${FILE}`,
      `POST ${REPO}/pulls`,
    ]);
    expect(written(github)).toEqual({
      branch: BRANCH,
      message: `chore(historias): se registra la difusión de ${SLUG}`,
      content: { story: SLUG, posts: [INSTAGRAM, X] },
    });
  });

  it("agrega al final solo los posts que el registro de main no tiene", async () => {
    const retried = { ...X, bufferId: "6710a1000000000000000004" };

    const { result, github } = await register([INSTAGRAM, FACEBOOK, retried], {
      recorded: [INSTAGRAM, X],
    });

    expect(result.added).toEqual([FACEBOOK, retried]);
    expect(written(github)).toMatchObject({
      sha: SHA,
      content: { story: SLUG, posts: [INSTAGRAM, X, FACEBOOK, retried] },
    });
  });

  it("si ya hay un PR de registro abierto, suma a su rama y no abre otro", async () => {
    const { result, github } = await register([INSTAGRAM, FACEBOOK], {
      recorded: [INSTAGRAM],
      openPull: true,
    });

    expect(result).toEqual({
      added: [FACEBOOK],
      pull: {
        number: 21,
        url: "https://github.com/mistorias/mistorias-redes-sociales/pull/21",
      },
    });
    expect(calls(github)).toEqual([
      `GET ${REPO}/pulls?state=open&head=mistorias:${BRANCH}`,
      `GET ${REPO}/contents/${FILE}?ref=${BRANCH}`,
      `PUT ${REPO}/contents/${FILE}`,
    ]);
    expect(written(github)).toMatchObject({
      branch: BRANCH,
      sha: SHA,
      content: { story: SLUG, posts: [INSTAGRAM, FACEBOOK] },
    });
  });

  it("no escribe nada si todo ya está registrado", async () => {
    const { result, github } = await register([INSTAGRAM], {
      recorded: [INSTAGRAM, X],
    });

    expect(result).toEqual({ added: [], pull: null });
    expect(calls(github)).toEqual([
      `GET ${REPO}/pulls?state=open&head=mistorias:${BRANCH}`,
      `GET ${REPO}/contents/${FILE}?ref=main`,
    ]);
  });

  it("no llama a GitHub si la difusión no dejó posts", async () => {
    const { result, github } = await register([]);

    expect(result).toEqual({ added: [], pull: null });
    expect(github.requests).toEqual([]);
  });

  it("abre el PR contra main, con un título y una descripción de lo registrado", async () => {
    const { github } = await register([INSTAGRAM, X]);

    expect(github.requests.at(-1)?.body).toEqual({
      title: `chore(historias): se registra la difusión de ${SLUG}`,
      head: BRANCH,
      base: "main",
      body: [
        "## Qué",
        "",
        `Registro de la difusión de la historia \`${SLUG}\` en \`${FILE}\`.`,
        "",
        "- instagram: difundido (2026-12-05T10:03:12-05:00)",
        "- x: fallido",
        "",
        "Lo abrió el job `registrar` de mistorias-redes-sociales al terminar " +
          "la difusión. Revisa las entradas y hazlo disponible.",
      ].join("\n"),
      maintainer_can_modify: true,
    });
  });

  it("falla si el registro que encuentra es de otra historia", async () => {
    await expect(
      register([INSTAGRAM], { recorded: [], recordStory: "2026-11-19-otra" }),
    ).rejects.toThrow('belongs to "2026-11-19-otra"');
  });
});
