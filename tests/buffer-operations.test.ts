import { describe, expect, it } from "vitest";
import {
  assertAllowed,
  createDraft,
  deletePost,
  getPost,
  listChannels,
  listOrganizations,
  scheduleDraft,
} from "../src/infrastructure/buffer/operations.ts";
import { UnsafeOperationError } from "../src/infrastructure/buffer/errors.ts";
import type { Operation } from "../src/infrastructure/buffer/graphql-operation.ts";

const DUE_AT = "2026-12-01T15:02:00.000Z";

describe("las operaciones de lectura", () => {
  it("listan las organizaciones de la cuenta", () => {
    const operation = listOrganizations();

    expect(operation.kind).toBe("query");
    expect(operation.name).toBe("ListOrganizations");
    expect(operation.variables).toEqual({});
  });

  it("listan los canales de una organización", () => {
    const operation = listChannels("org-1");

    expect(operation.kind).toBe("query");
    expect(operation.variables).toEqual({ input: { organizationId: "org-1" } });
  });

  it("piden de cada canal solo lo que el cliente lee", () => {
    expect(listChannels("org-1").query).toContain(
      "channels(input: $input) { id service isDisconnected isLocked }",
    );
  });

  it("releen un post por su id", () => {
    const operation = getPost("post-1");

    expect(operation.kind).toBe("query");
    expect(operation.variables).toEqual({ input: { id: "post-1" } });
  });
});

describe("crear un borrador", () => {
  const operation = createDraft({
    channelId: "canal-1",
    service: "twitter",
    text: "Hola",
    dueAt: DUE_AT,
    image: { url: "https://example.com/p.jpg", altText: "Una plaza" },
  });

  it("es una mutación que guarda el post como borrador", () => {
    expect(operation.kind).toBe("mutation");
    expect(operation.variables).toEqual({
      input: {
        channelId: "canal-1",
        text: "Hola",
        schedulingType: "automatic",
        mode: "customScheduled",
        dueAt: DUE_AT,
        saveToDraft: true,
        assets: [
          {
            image: {
              url: "https://example.com/p.jpg",
              metadata: { altText: "Una plaza" },
            },
          },
        ],
        metadata: { twitter: {} },
      },
    });
  });

  it("pide el tipo de post que exigen Facebook e Instagram", () => {
    const base = {
      channelId: "canal-1",
      text: "Hola",
      dueAt: DUE_AT,
      image: { url: "https://example.com/p.jpg", altText: "Una plaza" },
    };

    const facebook = createDraft({ ...base, service: "facebook" });
    const instagram = createDraft({ ...base, service: "instagram" });

    expect(facebook.variables).toMatchObject({
      input: { metadata: { facebook: { type: "post" } } },
    });
    expect(instagram.variables).toMatchObject({
      input: {
        metadata: { instagram: { type: "post", shouldShareToFeed: true } },
      },
    });
  });
});

describe("pasar un borrador a agendado", () => {
  it("edita el mismo post, con la hora fija y sin guardarlo como borrador", () => {
    const operation = scheduleDraft({
      id: "post-1",
      text: "Texto releído",
      dueAt: DUE_AT,
    });

    expect(operation.kind).toBe("mutation");
    expect(operation.variables).toEqual({
      input: {
        id: "post-1",
        text: "Texto releído",
        schedulingType: "automatic",
        mode: "customScheduled",
        dueAt: DUE_AT,
        saveToDraft: false,
      },
    });
  });
});

describe("borrar un post", () => {
  it("es una mutación con el id del post", () => {
    const operation = deletePost("post-1");

    expect(operation.kind).toBe("mutation");
    expect(operation.variables).toEqual({ input: { id: "post-1" } });
  });
});

describe("assertAllowed", () => {
  const allowed: readonly Operation[] = [
    listOrganizations(),
    listChannels("org-1"),
    getPost("post-1"),
    createDraft({
      channelId: "c",
      service: "twitter",
      text: "t",
      dueAt: DUE_AT,
      image: { url: "https://example.com/p.jpg", altText: "a" },
    }),
    scheduleDraft({ id: "p", text: "t", dueAt: DUE_AT }),
    deletePost("p"),
  ];

  it.each(allowed.map((operation) => [operation.name, operation] as const))(
    "deja pasar %s",
    (_name, operation) => {
      expect(() => assertAllowed(operation)).not.toThrow();
    },
  );

  it("rechaza una operación que no está en la lista blanca", () => {
    const forged: Operation = {
      kind: "mutation",
      name: "PublishNow",
      query: "mutation PublishNow { shareNow }",
      variables: {},
    };

    expect(() => assertAllowed(forged)).toThrow(
      new UnsafeOperationError("Operation not allowed: PublishNow"),
    );
  });

  it("rechaza una operación cuyo tipo no es el de la lista blanca", () => {
    const forged: Operation = { ...getPost("post-1"), kind: "mutation" };

    expect(() => assertAllowed(forged)).toThrow(
      new UnsafeOperationError("Operation not allowed: GetPost"),
    );
  });

  it.each(["shareNow", "shareNext", "addToQueue"])(
    "rechaza una operación permitida que pide el modo %s",
    (mode) => {
      const forged: Operation = {
        ...scheduleDraft({ id: "p", text: "t", dueAt: DUE_AT }),
        variables: { input: { id: "p", mode } },
      };

      expect(() => assertAllowed(forged)).toThrow(
        new UnsafeOperationError(`Mode not allowed: ${mode}`),
      );
    },
  );

  it("rechaza agendar o crear sin hora fija", () => {
    const forged: Operation = {
      ...scheduleDraft({ id: "p", text: "t", dueAt: DUE_AT }),
      variables: { input: { id: "p", mode: "customScheduled" } },
    };

    expect(() => assertAllowed(forged)).toThrow(
      new UnsafeOperationError("A scheduled post needs a dueAt"),
    );
  });
});
