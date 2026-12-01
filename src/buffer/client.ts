// Cliente de la API GraphQL de Buffer. Arma las operaciones con funciones
// puras (`operations.ts`), valida la respuesta en runtime con Zod y deja la
// llave solo en la cabecera: nunca aparece en un error (ADR 0004).

import { z } from "zod";
import {
  UnsafeOperationError,
  assertAllowed,
  createDraft,
  deletePost,
  getPost,
  listChannels,
  listOrganizations,
  scheduleDraft,
  type Operation,
  type PostImage,
  type Service,
} from "./operations.ts";

export type BufferConfig = {
  readonly apiUrl: string;
  readonly apiKey: string;
};

export class BufferError extends Error {}

const PostStatus = z.enum([
  "draft",
  "scheduled",
  "sending",
  "sent",
  "error",
  "needs_approval",
]);

const PostSchema = z
  .object({
    id: z.string().min(1),
    status: PostStatus,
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

const OrganizationsSchema = z.object({
  account: z.object({
    organizations: z.array(z.object({ id: z.string(), name: z.string() })),
  }),
});

const ChannelsSchema = z.object({
  channels: z.array(
    z.object({
      id: z.string(),
      service: z.string(),
      isDisconnected: z.boolean(),
      isLocked: z.boolean(),
    }),
  ),
});

export type BufferOrganization = z.output<
  typeof OrganizationsSchema
>["account"]["organizations"][number];

export type BufferChannel = z.output<typeof ChannelsSchema>["channels"][number];

// Las mutaciones de posts devuelven el post, o un objeto con el mensaje de
// Buffer cuando las rechaza.
const rejection = z.object({ message: z.string() });
const CreatePostSchema = z.object({
  createPost: z.union([z.object({ post: PostSchema }), rejection]),
});
const EditPostSchema = z.object({
  editPost: z.union([z.object({ post: PostSchema }), rejection]),
});

const GetPostSchema = z.object({ post: PostSchema });
const DeletePostSchema = z.object({
  deletePost: z.union([z.object({ id: z.string() }), rejection]),
});

const BodySchema = z.object({
  data: z.unknown().optional(),
  errors: z.array(z.object({ message: z.string() })).optional(),
});

type Transport = {
  readonly send: <T>(operation: Operation, schema: z.ZodType<T>) => Promise<T>;
};

export const createTransport = ({
  apiUrl,
  apiKey,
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
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        query: operation.query,
        variables: operation.variables,
      }),
    });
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

type Rejection = { readonly message: string };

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

export type ReadOnlyBufferClient = {
  listOrganizations: () => Promise<readonly BufferOrganization[]>;
  listChannels: (organizationId: string) => Promise<readonly BufferChannel[]>;
  getPost: (id: string) => Promise<BufferPost>;
};

export type BufferClient = ReadOnlyBufferClient & {
  createDraft: (draft: {
    channelId: string;
    service: Service;
    text: string;
    dueAt: string;
    image: PostImage;
  }) => Promise<BufferPost>;
  scheduleDraft: (draft: {
    id: string;
    text: string;
    dueAt: string;
  }) => Promise<BufferPost>;
  deletePost: (id: string) => Promise<void>;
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
