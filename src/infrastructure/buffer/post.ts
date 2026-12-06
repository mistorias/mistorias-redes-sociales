// Un post de Buffer como lo lee este repo: solo los campos que el código usa,
// validados en runtime (docs/STANDARDS.md).

import { z } from "zod";

export const PostSchema = z
  .object({
    id: z.string().min(1),
    // Cualquier texto: un estado que Buffer agregue no debe tumbar la
    // confirmación. Los que se conocen se traducen en posting-platform.ts.
    status: z.string().min(1),
    text: z.string(),
    dueAt: z.string().nullable(),
    sentAt: z.string().nullable(),
    error: z.object({ message: z.string() }).nullable(),
    channelId: z.string().min(1),
    channelService: z.string(),
  })
  .transform(({ error, ...post }) => ({
    ...post,
    errorMessage: error?.message ?? null,
  }));

export type BufferPost = z.output<typeof PostSchema>;
