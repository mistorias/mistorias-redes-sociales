// La nota de borradores como archivo JSON (`drafts.json`). El job la escribe
// en su carpeta de trabajo y el paso `if: cancelled()` la lee desde ahí.

import { readFile, writeFile } from "node:fs/promises";
import { z } from "zod";
import type { DraftLog } from "../../application/ports.ts";
import type { Draft } from "../../domain/broadcast/draft.ts";

const DraftsSchema = z.array(
  z.object({
    network: z.enum(["facebook", "instagram", "x"]),
    reference: z.string().min(1),
    text: z.string(),
  }),
  // Si `Network` o `Draft` cambian, el compilador avisa que el esquema quedó
  // atrás.
) satisfies z.ZodType<Draft[]>;

const isMissing = (error: unknown) =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

export const createDraftsFile = (path: string): DraftLog => ({
  read: async () => {
    let content: string;
    try {
      content = await readFile(path, "utf8");
    } catch (error) {
      // Sin archivo, la corrida no llegó a crear ningún borrador.
      if (isMissing(error)) return [];
      throw error;
    }
    let json: unknown;
    try {
      json = JSON.parse(content);
    } catch {
      throw new Error(`${path} is not JSON`);
    }
    const drafts = DraftsSchema.safeParse(json);
    if (!drafts.success) {
      throw new Error(
        `${path} is not a list of drafts: ${z.prettifyError(drafts.error)}`,
      );
    }
    return drafts.data;
  },
  write: (drafts) => writeFile(path, `${JSON.stringify(drafts, null, 2)}\n`),
});
