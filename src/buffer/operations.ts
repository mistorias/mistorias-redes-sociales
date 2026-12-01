// Las operaciones GraphQL que este repo le pide a Buffer. Son datos puros:
// ninguna toca la red. La lista es cerrada (ADR 0004): no existe un
// constructor para publicar ya, para el próximo hueco de la cola ni para
// agendar sin hora fija, así que ningún llamador puede pedirlos.

export type Operation = {
  readonly kind: "query" | "mutation";
  readonly name: string;
  readonly query: string;
  readonly variables: Readonly<Record<string, unknown>>;
};

export type Service = "twitter" | "facebook" | "instagram";

export type PostImage = { readonly url: string; readonly altText: string };

export class UnsafeOperationError extends Error {}

// Lo que el código lee de un post; pedir menos hace más corto lo que Buffer
// devuelve y lo que hay que validar.
const POST_FIELDS =
  "id status text dueAt sentAt channelId channelService error { message }";

const MUTATION_ERROR = "... on MutationError { message }";

export const listOrganizations = (): Operation => ({
  kind: "query",
  name: "ListOrganizations",
  query: "query ListOrganizations { account { organizations { id name } } }",
  variables: {},
});

export const listChannels = (organizationId: string): Operation => ({
  kind: "query",
  name: "ListChannels",
  query: `query ListChannels($input: ChannelsInput!) {
  channels(input: $input) { id service isDisconnected isLocked linkShortening { isEnabled } }
}`,
  variables: { input: { organizationId } },
});

export const getPost = (id: string): Operation => ({
  kind: "query",
  name: "GetPost",
  query: `query GetPost($input: PostInput!) { post(input: $input) { ${POST_FIELDS} } }`,
  variables: { input: { id } },
});

// Facebook e Instagram exigen el tipo de post en `metadata`; X no pide nada,
// pero su clave debe existir para que Buffer sepa a qué red pertenece.
const metadataFor = (service: Service): Record<string, unknown> => {
  switch (service) {
    case "twitter":
      return { twitter: {} };
    case "facebook":
      return { facebook: { type: "post" } };
    case "instagram":
      return { instagram: { type: "post", shouldShareToFeed: true } };
  }
};

export const createDraft = (draft: {
  readonly channelId: string;
  readonly service: Service;
  readonly text: string;
  readonly dueAt: string;
  readonly image: PostImage;
}): Operation => ({
  kind: "mutation",
  name: "CreateDraft",
  query: `mutation CreateDraft($input: CreatePostInput!) {
  createPost(input: $input) { ... on PostActionSuccess { post { ${POST_FIELDS} } } ${MUTATION_ERROR} }
}`,
  variables: {
    input: {
      channelId: draft.channelId,
      text: draft.text,
      schedulingType: "automatic",
      mode: "customScheduled",
      dueAt: draft.dueAt,
      saveToDraft: true,
      assets: [
        {
          image: {
            url: draft.image.url,
            metadata: { altText: draft.image.altText },
          },
        },
      ],
      metadata: metadataFor(draft.service),
    },
  },
});

// Un borrador pasa a agendado con `editPost` y conserva su id (issue #13).
export const scheduleDraft = (draft: {
  readonly id: string;
  readonly text: string;
  readonly dueAt: string;
}): Operation => ({
  kind: "mutation",
  name: "ScheduleDraft",
  query: `mutation ScheduleDraft($input: EditPostInput!) {
  editPost(input: $input) { ... on PostActionSuccess { post { ${POST_FIELDS} } } ${MUTATION_ERROR} }
}`,
  variables: {
    input: {
      id: draft.id,
      text: draft.text,
      schedulingType: "automatic",
      mode: "customScheduled",
      dueAt: draft.dueAt,
      saveToDraft: false,
    },
  },
});

export const deletePost = (id: string): Operation => ({
  kind: "mutation",
  name: "DeletePost",
  query: `mutation DeletePost($input: DeletePostInput!) {
  deletePost(input: $input) { ... on DeletePostSuccess { id } ... on VoidMutationError { message } }
}`,
  variables: { input: { id } },
});

const ALLOWED: Readonly<Record<string, Operation["kind"]>> = {
  ListOrganizations: "query",
  ListChannels: "query",
  GetPost: "query",
  CreateDraft: "mutation",
  ScheduleDraft: "mutation",
  DeletePost: "mutation",
};

const FORBIDDEN_MODES: ReadonlySet<unknown> = new Set([
  "shareNow",
  "shareNext",
  "addToQueue",
]);

const hasOwn = (value: object, key: string) =>
  Object.prototype.hasOwnProperty.call(value, key);

// Segunda barrera, en el borde: aunque los constructores de arriba ya no
// pueden producir una operación peligrosa, el cliente verifica cada una antes
// de enviarla. Así una operación armada a mano, o un cambio descuidado en un
// constructor, no llega a Buffer.
export const assertAllowed = (operation: Operation): void => {
  if (
    !hasOwn(ALLOWED, operation.name) ||
    ALLOWED[operation.name] !== operation.kind
  ) {
    throw new UnsafeOperationError(`Operation not allowed: ${operation.name}`);
  }
  const input = operation.variables["input"];
  if (typeof input !== "object" || input === null || !("mode" in input)) {
    return;
  }
  if (FORBIDDEN_MODES.has(input.mode)) {
    throw new UnsafeOperationError(`Mode not allowed: ${String(input.mode)}`);
  }
  if (!("dueAt" in input) || typeof input.dueAt !== "string") {
    throw new UnsafeOperationError("A scheduled post needs a dueAt");
  }
};
