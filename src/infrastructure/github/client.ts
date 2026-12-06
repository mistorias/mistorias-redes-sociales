// Cliente mínimo de la API REST de GitHub: solo lo que necesitan `proponer`,
// que abre el PR de propuesta en este repo, y `registrar`, que abre el de
// registro en mistorias-contenido. El token es el de la App de cada job (ADR
// 0004); nunca aparece en un error.

import { z } from "zod";
import type { GitHubClient, PullRequest } from "../../application/ports.ts";

export type GitHubConfig = {
  readonly apiUrl: string;
  readonly token: string;
  // `owner/repo`, como lo da `GITHUB_REPOSITORY` en Actions.
  readonly repository: string;
};

export class GitHubError extends Error {}

// GitHub manda el contenido en base64, cortado en líneas.
const FileSchema = z.object({
  encoding: z.literal("base64"),
  content: z.string(),
  sha: z.string().min(1),
});
const RefSchema = z.object({ object: z.object({ sha: z.string().min(1) }) });
const PullSchema = z.object({ number: z.number(), html_url: z.url() });
const PullsSchema = z.array(PullSchema);

export const createGitHubClient = (config: GitHubConfig): GitHubClient => {
  const [owner, repo] = config.repository.split("/");
  if (!owner || !repo) {
    throw new GitHubError(
      `The repository must be owner/repo, got "${config.repository}"`,
    );
  }
  const base = `${config.apiUrl.replace(/\/$/, "")}/repos/${owner}/${repo}`;

  const request = async (
    method: string,
    path: string,
    body?: unknown,
  ): Promise<Response> =>
    fetch(`${base}${path}`, {
      method,
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${config.token}`,
        "x-github-api-version": "2022-11-28",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  const fail = (method: string, path: string, response: Response) =>
    new GitHubError(
      `GitHub answered HTTP ${response.status} to ${method} ${path}`,
    );

  const json = async <T>(
    method: string,
    path: string,
    schema: z.ZodType<T>,
    body?: unknown,
  ): Promise<T> => {
    const response = await request(method, path, body);
    if (!response.ok) throw fail(method, path, response);
    const parsed = schema.safeParse(await response.json());
    if (!parsed.success) {
      throw new GitHubError(
        `GitHub answered ${method} ${path} with an unexpected shape: ${z.prettifyError(parsed.error)}`,
      );
    }
    return parsed.data;
  };

  const expectOk = async (method: string, path: string, body: unknown) => {
    const response = await request(method, path, body);
    if (!response.ok) throw fail(method, path, response);
  };

  const encode = encodeURIComponent;

  return {
    owner,

    fileExists: async (path, ref) => {
      const route = `/contents/${path}?ref=${encode(ref)}`;
      const response = await request("GET", route);
      if (response.status === 404) return false;
      if (!response.ok) throw fail("GET", route, response);
      return true;
    },

    readFile: async (path, ref) => {
      const route = `/contents/${path}?ref=${encode(ref)}`;
      const response = await request("GET", route);
      if (response.status === 404) return null;
      if (!response.ok) throw fail("GET", route, response);
      const parsed = FileSchema.safeParse(await response.json());
      if (!parsed.success) {
        throw new GitHubError(
          `GitHub answered GET ${route} with an unexpected shape: ${z.prettifyError(parsed.error)}`,
        );
      }
      return {
        content: Buffer.from(parsed.data.content, "base64").toString("utf8"),
        sha: parsed.data.sha,
      };
    },

    openPullRequest: async (branch) => {
      const [pull] = await json(
        "GET",
        `/pulls?state=open&head=${encode(`${owner}:${branch}`)}`,
        PullsSchema,
      );
      return pull ? { number: pull.number, url: pull.html_url } : null;
    },

    branchSha: async (branch) =>
      (await json("GET", `/git/ref/heads/${branch}`, RefSchema)).object.sha,

    // La rama es del bot. Si quedó de una propuesta cerrada sin merge, se
    // reinicia desde main en lugar de fallar.
    createOrResetBranch: async (branch, sha) => {
      const route = "/git/refs";
      const response = await request("POST", route, {
        ref: `refs/heads/${branch}`,
        sha,
      });
      if (response.status === 422) {
        await expectOk("PATCH", `/git/refs/heads/${branch}`, {
          sha,
          force: true,
        });
        return;
      }
      if (!response.ok) throw fail("POST", route, response);
    },

    // Sin `sha` crea el archivo; con el `sha` del actual, lo reemplaza.
    writeFile: async ({ path, branch, content, message, sha }) =>
      expectOk("PUT", `/contents/${path}`, {
        message,
        branch,
        content: Buffer.from(content, "utf8").toString("base64"),
        ...(sha === undefined ? {} : { sha }),
      }),

    createPullRequest: async (pull) => {
      const created = await json("POST", "/pulls", PullSchema, {
        ...pull,
        maintainer_can_modify: true,
      });
      return { number: created.number, url: created.html_url };
    },
  };
};
