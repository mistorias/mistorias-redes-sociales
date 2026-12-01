// Lo que el resto del repo ve del cliente de Buffer: su configuración y lo
// que puede hacer. El cliente de solo lectura es el del smoke test (ADR 0004)
// y no expone ninguna mutación.

import type { z } from "zod";
import type { BufferChannel, BufferOrganization } from "./account.ts";
import type { DraftSchedule, NewDraft } from "./draft.ts";
import type { Operation } from "./graphql-operation.ts";
import type { BufferPost } from "./post.ts";
import type { RateLimitPolicy } from "./rate-limit.ts";

export type BufferConfig = {
  readonly apiUrl: string;
  readonly apiKey: string;
  readonly rateLimit?: RateLimitPolicy;
};

export type Transport = {
  readonly send: <T>(operation: Operation, schema: z.ZodType<T>) => Promise<T>;
};

export type ReadOnlyBufferClient = {
  listOrganizations: () => Promise<readonly BufferOrganization[]>;
  listChannels: (organizationId: string) => Promise<readonly BufferChannel[]>;
  getPost: (id: string) => Promise<BufferPost>;
};

export type BufferClient = ReadOnlyBufferClient & {
  createDraft: (draft: NewDraft) => Promise<BufferPost>;
  scheduleDraft: (draft: DraftSchedule) => Promise<BufferPost>;
  deletePost: (id: string) => Promise<void>;
};
