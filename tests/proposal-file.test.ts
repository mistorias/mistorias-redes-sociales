import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readProposalFile } from "../src/infrastructure/proposal/proposal-file.ts";

const SLUG = "2026-12-03-jhair-tiene-clases";
const PAGE = `https://mistorias.pe/historias/${SLUG}/`;

const PROPOSAL = {
  story: SLUG,
  image: { url: "https://mistorias.pe/_astro/p.jpg", altText: "Un muchacho" },
  posts: [{ network: "x", text: "Texto de X", url: `${PAGE}?utm_source=x` }],
};

const fileWith = (name: string, content: unknown): string => {
  const path = join(mkdtempSync(join(tmpdir(), "propuesta-")), name);
  writeFileSync(path, JSON.stringify(content));
  return path;
};

describe("readProposalFile", () => {
  it("lee la propuesta de difusión aprobada", async () => {
    expect(await readProposalFile(fileWith(`${SLUG}.json`, PROPOSAL))).toEqual(
      PROPOSAL,
    );
  });

  it("rechaza una propuesta sin la forma esperada", async () => {
    const path = fileWith(`${SLUG}.json`, { ...PROPOSAL, posts: [{}] });

    await expect(readProposalFile(path)).rejects.toThrow(
      `${path} is not a broadcast proposal`,
    );
  });

  it("rechaza una propuesta sin posts", async () => {
    const path = fileWith(`${SLUG}.json`, { ...PROPOSAL, posts: [] });

    await expect(readProposalFile(path)).rejects.toThrow(
      `${path} is not a broadcast proposal`,
    );
  });

  it("dice qué archivo no es JSON", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "propuesta-")), "a.json");
    writeFileSync(path, "{ no es json");

    await expect(readProposalFile(path)).rejects.toThrow(`${path} is not JSON`);
  });

  it("rechaza una propuesta con una red repetida", async () => {
    const path = fileWith(`${SLUG}.json`, {
      ...PROPOSAL,
      posts: [...PROPOSAL.posts, ...PROPOSAL.posts],
    });

    await expect(readProposalFile(path)).rejects.toThrow("x appears twice");
  });

  it("rechaza una propuesta cuyo nombre de archivo no es su historia", async () => {
    const path = fileWith("2026-11-19-otra.json", PROPOSAL);

    await expect(readProposalFile(path)).rejects.toThrow(
      `belongs to "${SLUG}"`,
    );
  });
});
