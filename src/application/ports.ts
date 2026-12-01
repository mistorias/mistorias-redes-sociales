// Lo que el caso de uso necesita del mundo exterior. La aplicación define
// estos tipos y la infraestructura los implementa, así que las dependencias
// apuntan hacia adentro (docs/STANDARDS.md).

import type { Story } from "../domain/story.ts";

// De dónde salen las historias publicadas.
export type StoryFeed = () => Promise<readonly Story[]>;

export type PullRequest = { readonly number: number; readonly url: string };

export type GitHubClient = {
  readonly owner: string;
  fileExists: (path: string, ref: string) => Promise<boolean>;
  hasOpenPullRequest: (branch: string) => Promise<boolean>;
  branchSha: (branch: string) => Promise<string>;
  createOrResetBranch: (branch: string, sha: string) => Promise<void>;
  createFile: (file: {
    path: string;
    branch: string;
    content: string;
    message: string;
  }) => Promise<void>;
  createPullRequest: (pull: {
    title: string;
    head: string;
    base: string;
    body: string;
  }) => Promise<PullRequest>;
};
