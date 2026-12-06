// El registro de difusión de una historia, en mistorias-contenido
// (`stories/<slug>/difusion.json`). El repositorio es público: se lee sin
// credencial, desde el contenido crudo de main y de la rama del PR de registro
// abierto.

import { z } from "zod";
import { recordBranch } from "../../application/register.ts";
import type { RecordedPost } from "../../domain/broadcast/record.ts";

// Sin rama: cada lectura dice de cuál lee.
export const DEFAULT_CONTENT_URL =
  "https://raw.githubusercontent.com/mistorias/mistorias-contenido";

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

const readAt = async (
  contentUrl: string,
  branch: string,
  slug: string,
): Promise<readonly RecordedPost[]> => {
  const url = `${contentUrl.replace(/\/$/, "")}/refs/heads/${branch}/stories/${slug}/difusion.json`;
  const response = await fetch(url);
  // Sin archivo, o sin la rama, no hay nada registrado ahí.
  if (response.status === 404) return [];
  if (!response.ok) {
    throw new Error(
      `The broadcast record ${url} answered HTTP ${response.status}`,
    );
  }
  return parseBroadcastRecord(await response.text(), url, slug);
};

// Lo registrado en main más lo que espera en un PR de registro sin fusionar:
// lo que ya salió cuenta aunque su registro no esté fusionado, para que otra
// corrida no lo vuelva a publicar (ADR 0003, paso 7).
export const readBroadcastRecord = async (
  contentUrl: string,
  slug: string,
): Promise<readonly RecordedPost[]> => {
  const [merged, pending] = await Promise.all([
    readAt(contentUrl, "main", slug),
    readAt(contentUrl, recordBranch(slug), slug),
  ]);
  const known = new Set(merged.map(({ bufferId }) => bufferId));
  return [...merged, ...pending.filter(({ bufferId }) => !known.has(bufferId))];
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
