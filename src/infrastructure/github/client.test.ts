import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { GitHubError, createGitHubClient } from "./client.ts";
import {
  startFakeServer,
  type FakeResponse,
  type FakeServer,
  type RecordedRequest,
} from "../../../tests/support/fake-server.ts";

// Una respuesta por archivo, con el nombre de lo que devuelve GitHub.
const githubFixture = (name: string): unknown =>
  JSON.parse(
    readFileSync(
      new URL(`../../../tests/fixtures/github/${name}.json`, import.meta.url),
      "utf8",
    ),
  ) as unknown;

const TOKEN = "ghs_token-de-prueba";

let server: FakeServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

const clientFor = async (
  handler: (request: RecordedRequest) => FakeResponse,
) => {
  server = await startFakeServer(handler);
  return createGitHubClient({
    apiUrl: server.url,
    token: TOKEN,
    repository: "mistorias/mistorias-redes-sociales",
  });
};

const only = (status: number, body: unknown) => () => ({ status, body });

const lastRequest = () => {
  const request = server?.requests.at(-1);
  return {
    route: `${request?.method} ${decodeURIComponent(request?.path ?? "")}`,
    body: request?.body,
  };
};

describe("createGitHubClient", () => {
  it("rechaza un repositorio que no es owner/repo", () => {
    expect(() =>
      createGitHubClient({
        apiUrl: "http://x",
        token: "t",
        repository: "solo",
      }),
    ).toThrow(new GitHubError('The repository must be owner/repo, got "solo"'));
  });

  it("expone el dueño del repositorio", async () => {
    const github = await clientFor(only(200, {}));

    expect(github.owner).toBe("mistorias");
  });

  it("envía el token como Bearer y nunca lo devuelve en un error", async () => {
    const github = await clientFor(only(401, githubFixture("bad-credentials")));

    const error = await github.branchSha("main").catch((e: unknown) => e);

    expect(server?.requests[0]?.headers.authorization).toBe(
      "Bearer ghs_token-de-prueba",
    );
    expect(String(error)).toBe(
      "Error: GitHub answered HTTP 401 to GET /git/ref/heads/main",
    );
    expect(String(error)).not.toContain("ghs_token-de-prueba");
  });

  describe("fileExists", () => {
    it("es true si GitHub devuelve el archivo", async () => {
      const github = await clientFor(only(200, githubFixture("content")));

      expect(await github.fileExists("difusiones/a.json", "main")).toBe(true);
      expect(lastRequest().route).toBe(
        "GET /repos/mistorias/mistorias-redes-sociales/contents/difusiones/a.json?ref=main",
      );
    });

    it("es false si GitHub responde 404", async () => {
      const github = await clientFor(only(404, githubFixture("not-found")));

      expect(await github.fileExists("difusiones/a.json", "main")).toBe(false);
    });

    it("falla con cualquier otro código", async () => {
      const github = await clientFor(only(500, {}));

      await expect(
        github.fileExists("difusiones/a.json", "main"),
      ).rejects.toThrow(
        "GitHub answered HTTP 500 to GET /contents/difusiones/a.json?ref=main",
      );
    });
  });

  describe("readFile", () => {
    it("devuelve el contenido del archivo y su sha", async () => {
      const github = await clientFor(only(200, githubFixture("content-file")));

      expect(
        await github.readFile("stories/a/difusion.json", "registro/a"),
      ).toEqual({
        content:
          '{\n  "story": "2026-12-03-jhair-tiene-clases",\n  "posts": []\n}\n',
        sha: "b1f2a3c4d5e6f708192a3b4c5d6e7f8091a2b3c4",
      });
      expect(lastRequest().route).toBe(
        "GET /repos/mistorias/mistorias-redes-sociales/contents/stories/a/difusion.json?ref=registro/a",
      );
    });

    it("es null si GitHub responde 404", async () => {
      const github = await clientFor(only(404, githubFixture("not-found")));

      expect(await github.readFile("stories/a/difusion.json", "main")).toBe(
        null,
      );
    });

    it("falla con cualquier otro código", async () => {
      const github = await clientFor(only(500, {}));

      await expect(
        github.readFile("stories/a/difusion.json", "main"),
      ).rejects.toThrow(
        "GitHub answered HTTP 500 to GET /contents/stories/a/difusion.json?ref=main",
      );
    });
  });

  describe("openPullRequest", () => {
    it("devuelve el PR abierto de la rama del dueño", async () => {
      const github = await clientFor(only(200, githubFixture("pulls-open")));

      expect(await github.openPullRequest("difusion/a")).toEqual({
        number: 21,
        url: "https://github.com/mistorias/mistorias-redes-sociales/pull/21",
      });
      expect(lastRequest().route).toBe(
        "GET /repos/mistorias/mistorias-redes-sociales/pulls?state=open&head=mistorias:difusion/a",
      );
    });

    it("es null si no hay ninguno", async () => {
      const github = await clientFor(only(200, []));

      expect(await github.openPullRequest("difusion/a")).toBeNull();
    });
  });

  describe("branchSha", () => {
    it("devuelve el sha de la rama", async () => {
      const github = await clientFor(only(200, githubFixture("ref-main")));

      expect(await github.branchSha("main")).toBe(
        "ef809d5c0f2b6d6a1d1f0b1f6b5b9c1e3a2d4f60",
      );
    });

    it("falla con un mensaje claro si GitHub responde con otra forma", async () => {
      const github = await clientFor(only(200, { object: {} }));

      await expect(github.branchSha("main")).rejects.toThrow(
        "GitHub answered GET /git/ref/heads/main with an unexpected shape",
      );
    });
  });

  describe("createOrResetBranch", () => {
    it("crea la rama en el sha dado", async () => {
      const github = await clientFor(only(201, githubFixture("ref-main")));

      await github.createOrResetBranch("difusion/a", "abc");

      expect(lastRequest()).toEqual({
        route: "POST /repos/mistorias/mistorias-redes-sociales/git/refs",
        body: { ref: "refs/heads/difusion/a", sha: "abc" },
      });
    });

    it("si la rama ya existe, la reinicia en el sha dado", async () => {
      const github = await clientFor(({ method }) =>
        method === "POST"
          ? { status: 422, body: githubFixture("ref-exists") }
          : { body: githubFixture("ref-main") },
      );

      await github.createOrResetBranch("difusion/a", "abc");

      expect(lastRequest()).toEqual({
        route:
          "PATCH /repos/mistorias/mistorias-redes-sociales/git/refs/heads/difusion/a",
        body: { sha: "abc", force: true },
      });
    });

    it("falla con cualquier otro código", async () => {
      const github = await clientFor(only(403, {}));

      await expect(
        github.createOrResetBranch("difusion/a", "abc"),
      ).rejects.toThrow("GitHub answered HTTP 403 to POST /git/refs");
    });
  });

  it("writeFile reemplaza el archivo si recibe el sha del actual", async () => {
    const github = await clientFor(only(200, githubFixture("content-created")));

    await github.writeFile({
      path: "stories/a/difusion.json",
      branch: "registro/a",
      content: "{}\n",
      message: "mensaje",
      sha: "b1f2a3c4",
    });

    expect(lastRequest().body).toEqual({
      message: "mensaje",
      branch: "registro/a",
      content: "e30K",
      sha: "b1f2a3c4",
    });
  });

  it("writeFile sube el contenido en base64 a la rama", async () => {
    const github = await clientFor(only(201, githubFixture("content-created")));

    await github.writeFile({
      path: "difusiones/a.json",
      branch: "difusion/a",
      content: "{}\n",
      message: "mensaje",
    });

    expect(lastRequest()).toEqual({
      route:
        "PUT /repos/mistorias/mistorias-redes-sociales/contents/difusiones/a.json",
      body: { message: "mensaje", branch: "difusion/a", content: "e30K" },
    });
  });

  it("createPullRequest abre el PR y devuelve su número y enlace", async () => {
    const github = await clientFor(only(201, githubFixture("pull-created")));

    const pull = await github.createPullRequest({
      title: "título",
      head: "difusion/a",
      base: "main",
      body: "cuerpo",
    });

    expect(pull).toEqual({
      number: 22,
      url: "https://github.com/mistorias/mistorias-redes-sociales/pull/22",
    });
    expect(lastRequest().body).toEqual({
      title: "título",
      head: "difusion/a",
      base: "main",
      body: "cuerpo",
      maintainer_can_modify: true,
    });
  });
});
