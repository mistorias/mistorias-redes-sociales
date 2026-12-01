// Cliente de la API GraphQL de Buffer. Arma las operaciones con funciones
// puras (`operations.ts`), valida la respuesta en runtime con Zod y deja la
// llave solo en la cabecera: nunca aparece en un error (ADR 0004).

import { z } from "zod";
import { ChannelsSchema, OrganizationsSchema } from "./account.ts";
import type {
  BufferClient,
  BufferConfig,
  ReadOnlyBufferClient,
  Transport,
} from "./client-contract.ts";
import {
  BufferError,
  RateLimitedError,
  UnsafeOperationError,
} from "./errors.ts";
import {
  assertAllowed,
  createDraft,
  deletePost,
  getPost,
  listChannels,
  listOrganizations,
  scheduleDraft,
} from "./operations.ts";
import type { BufferPost } from "./post.ts";
import { DEFAULT_RATE_LIMIT, parseRetryAfter } from "./rate-limit.ts";
import {
  CreatePostSchema,
  DeletePostSchema,
  EditPostSchema,
  GetPostSchema,
  type Rejection,
} from "./responses.ts";

const BodySchema = z.object({
  data: z.unknown().optional(),
  errors: z.array(z.object({ message: z.string() })).optional(),
});

export const createTransport = ({
  apiUrl,
  apiKey,
  rateLimit = DEFAULT_RATE_LIMIT,
  readOnly,
}: BufferConfig & { readonly readOnly: boolean }): Transport => ({
  send: async (operation, schema) => {
    assertAllowed(operation);
    if (readOnly && operation.kind === "mutation") {
      throw new UnsafeOperationError(
        `A read-only client cannot send ${operation.name}: it is a mutation`,
      );
    }
    const name = operation.name;
    const requestBody = JSON.stringify({
      query: operation.query,
      variables: operation.variables,
    });
    const post = () =>
      fetch(apiUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${apiKey}`,
        },
        body: requestBody,
      });
    // Un 429 es un rechazo antes de ejecutar nada, así que reintentar una
    // mutación no la duplica.
    const attempt = async (retriesLeft: number): Promise<Response> => {
      const answer = await post();
      if (answer.status !== 429) return answer;
      const retryAfter = parseRetryAfter(answer.headers.get("retry-after"));
      if (
        retryAfter === null ||
        retryAfter > rateLimit.maxWaitSeconds ||
        retriesLeft === 0
      ) {
        throw new RateLimitedError(name, retryAfter);
      }
      await rateLimit.sleep(retryAfter * 1000);
      return attempt(retriesLeft - 1);
    };
    const response = await attempt(rateLimit.maxRetries);
    if (!response.ok) {
      throw new BufferError(
        `Buffer answered HTTP ${response.status} to ${name}`,
      );
    }
    const text = await response.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new BufferError(
        `Buffer answered ${name} with a body that is not JSON`,
      );
    }
    const body = BodySchema.safeParse(json);
    if (body.success && body.data.errors && body.data.errors.length > 0) {
      const messages = body.data.errors.map(({ message }) => message);
      throw new BufferError(
        `Buffer answered ${name} with errors: ${messages.join("; ")}`,
      );
    }
    const data = schema.safeParse(body.success ? body.data.data : undefined);
    if (!data.success) {
      throw new BufferError(
        `Buffer answered ${name} with an unexpected shape: ${z.prettifyError(data.error)}`,
      );
    }
    return data.data;
  },
});

// Si Buffer rechaza la mutación, el mensaje es el suyo.
const rejected = (name: string, { message }: Rejection) =>
  new BufferError(`Buffer rejected ${name}: ${message}`);

const postOrReject = (
  name: string,
  result: { readonly post: BufferPost } | Rejection,
): BufferPost => {
  if ("post" in result) return result.post;
  throw rejected(name, result);
};

const readsWith = ({ send }: Transport): ReadOnlyBufferClient => ({
  listOrganizations: async () =>
    (await send(listOrganizations(), OrganizationsSchema)).account
      .organizations,
  listChannels: async (organizationId) =>
    (await send(listChannels(organizationId), ChannelsSchema)).channels,
  getPost: async (id) => (await send(getPost(id), GetPostSchema)).post,
});

// El cliente de solo lectura es el del smoke test (ADR 0004): no expone
// ninguna mutación, y su transporte rechaza una que se le cuele.
export const createReadOnlyBufferClient = (
  config: BufferConfig,
): ReadOnlyBufferClient =>
  readsWith(createTransport({ ...config, readOnly: true }));

export const createBufferClient = (config: BufferConfig): BufferClient => {
  const transport = createTransport({ ...config, readOnly: false });
  const { send } = transport;
  return {
    ...readsWith(transport),
    createDraft: async (draft) =>
      postOrReject(
        "CreateDraft",
        (await send(createDraft(draft), CreatePostSchema)).createPost,
      ),
    scheduleDraft: async (draft) =>
      postOrReject(
        "ScheduleDraft",
        (await send(scheduleDraft(draft), EditPostSchema)).editPost,
      ),
    deletePost: async (id) => {
      const { deletePost: result } = await send(
        deletePost(id),
        DeletePostSchema,
      );
      if ("message" in result) throw rejected("DeletePost", result);
    },
  };
};
