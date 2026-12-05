// La propuesta de difusión aprobada, `difusiones/<slug>.json`. Se valida al
// leerla porque se puede editar a mano en su PR antes de hacerla disponible.

import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { z } from "zod";
import type { Proposal } from "../../domain/proposal/proposal.ts";

const ProposalSchema = z.object({
  story: z.string().min(1),
  image: z.object({ url: z.url(), altText: z.string().min(1) }),
  posts: z
    .array(
      z.object({
        network: z.enum(["facebook", "instagram", "x"]),
        text: z.string().min(1),
        url: z.url(),
      }),
    )
    // Una propuesta sin posts no difunde nada: es un error de edición.
    .min(1),
}) satisfies z.ZodType<Proposal>;

export const readProposalFile = async (path: string): Promise<Proposal> => {
  const content = await readFile(path, "utf8");
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    throw new Error(`${path} is not JSON`);
  }
  const parsed = ProposalSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(
      `${path} is not a broadcast proposal: ${z.prettifyError(parsed.error)}`,
    );
  }
  const proposal = parsed.data;
  // Dos posts de la misma red serían dos difusiones en ella.
  const networks = proposal.posts.map(({ network }) => network);
  const repeated = networks.find((n, i) => networks.indexOf(n) !== i);
  if (repeated) {
    throw new Error(`${path}: the network ${repeated} appears twice`);
  }
  if (basename(path, ".json") !== proposal.story) {
    throw new Error(`${path} belongs to "${proposal.story}"`);
  }
  return proposal;
};
