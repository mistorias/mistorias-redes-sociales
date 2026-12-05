// El registro de difusión de una historia, en mistorias-contenido
// (`stories/<slug>/difusion.json`). El repositorio es público: se lee sin
// credencial, desde el contenido crudo de su rama principal.

import { z } from "zod";
import type { RecordedPost } from "../../domain/broadcast/record.ts";

export const DEFAULT_CONTENT_URL =
  "https://raw.githubusercontent.com/mistorias/mistorias-contenido/main";

// El contrato de docs/registro-de-difusion.md de mistorias-contenido.
const RecordSchema = z.object({
  story: z.string(),
  posts: z.array(
    z.object({
      network: z.enum(["facebook", "instagram", "x"]),
      bufferId: z.string().min(1),
      status: z.enum(["difundido", "fallido"]),
      scheduledAt: z.string(),
      publishedAt: z.string().nullable(),
      text: z.string(),
      url: z.string(),
    }) satisfies z.ZodType<RecordedPost>,
  ),
});

export const readBroadcastRecord = async (
  contentUrl: string,
  slug: string,
): Promise<readonly RecordedPost[]> => {
  const url = `${contentUrl.replace(/\/$/, "")}/stories/${slug}/difusion.json`;
  const response = await fetch(url);
  // Sin archivo, la historia todavía no se difundió en ninguna red.
  if (response.status === 404) return [];
  if (!response.ok) {
    throw new Error(
      `The broadcast record ${url} answered HTTP ${response.status}`,
    );
  }
  const parsed = RecordSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error(
      `The broadcast record ${url} has an unexpected shape: ${z.prettifyError(parsed.error)}`,
    );
  }
  if (parsed.data.story !== slug) {
    throw new Error(
      `The broadcast record ${url} belongs to "${parsed.data.story}"`,
    );
  }
  return parsed.data.posts;
};
