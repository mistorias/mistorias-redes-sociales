// El registro de difusión de una historia, en mistorias-contenido
// (`stories/<slug>/difusion.json`). El repositorio es público: se lee sin
// credencial, desde el contenido crudo de su rama principal.

import { z } from "zod";
import type { RecordedPost } from "../../domain/broadcast/record.ts";

export const DEFAULT_CONTENT_URL =
  "https://raw.githubusercontent.com/mistorias/mistorias-contenido/main";

// El contrato de docs/registro-de-difusion.md de mistorias-contenido, con las
// reglas con que lo valida mistorias-web (src/lib/content/story-broadcast.ts),
// salvo una: la web rechaza claves de más y aquí se descartan, porque este
// esquema también valida el resultado de `difundir`, que trae `skipped` y
// `unresolved`. Lo que se escribe sale de lo validado, sin claves de más, así
// que cumple también el esquema estricto de la web.
const RecordSchema = z.object({
  story: z.string().min(1),
  posts: z.array(
    z.object({
      network: z.enum(["facebook", "instagram", "x"]),
      bufferId: z.string().min(1),
      status: z.enum(["difundido", "fallido"]),
      scheduledAt: z.iso.datetime({ offset: true }),
      publishedAt: z.iso.datetime({ offset: true }).nullable(),
      text: z.string().min(1),
      url: z.url(),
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
  return parseBroadcastRecord(await response.text(), url, slug);
};

// Valida el registro contra el contrato. `source` dice de dónde salió, para
// los mensajes de error. Lo usan esta lectura y el job `registrar`.
export const parseBroadcastRecord = (
  content: string,
  source: string,
  slug: string,
): readonly RecordedPost[] => {
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    throw new Error(`The broadcast record ${source} is not valid JSON`);
  }
  const parsed = RecordSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(
      `The broadcast record ${source} has an unexpected shape: ${z.prettifyError(parsed.error)}`,
    );
  }
  if (parsed.data.story !== slug) {
    throw new Error(
      `The broadcast record ${source} belongs to "${parsed.data.story}"`,
    );
  }
  return parsed.data.posts;
};
