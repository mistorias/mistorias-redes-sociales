import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createDraftsFile } from "../src/infrastructure/drafts/drafts-file.ts";

const freshPath = () =>
  join(mkdtempSync(join(tmpdir(), "borradores-")), "drafts.json");

describe("createDraftsFile", () => {
  it("lee una lista vacía si el archivo no existe", async () => {
    expect(await createDraftsFile(freshPath()).read()).toEqual([]);
  });

  it("guarda los borradores como JSON y los vuelve a leer", async () => {
    const path = freshPath();
    const drafts = createDraftsFile(path);

    await drafts.write([{ network: "x", reference: "post-1", text: "Hola" }]);

    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual([
      { network: "x", reference: "post-1", text: "Hola" },
    ]);
    expect(await drafts.read()).toEqual([
      { network: "x", reference: "post-1", text: "Hola" },
    ]);
  });

  it("rechaza un archivo que no tiene la forma de una lista de borradores", async () => {
    const path = freshPath();
    writeFileSync(path, JSON.stringify([{ network: "tiktok" }]));

    await expect(createDraftsFile(path).read()).rejects.toThrow(path);
  });
});
