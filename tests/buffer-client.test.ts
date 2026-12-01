import { readFileSync } from "node:fs";
import { z } from "zod";
import { afterEach, describe, expect, it } from "vitest";
import {
  BufferError,
  RateLimitedError,
} from "../src/infrastructure/buffer/errors.ts";
import {
  createBufferClient,
  createReadOnlyBufferClient,
  createTransport,
} from "../src/infrastructure/buffer/client.ts";
import { UnsafeOperationError } from "../src/infrastructure/buffer/errors.ts";
import { deletePost } from "../src/infrastructure/buffer/operations.ts";
import {
  startFakeServer,
  type FakeResponse,
  type FakeServer,
  type RecordedRequest,
} from "./support/fake-server.ts";

// Una respuesta por archivo, con la forma que devolvió Buffer.
const bufferFixture = (name: string): unknown =>
  JSON.parse(
    readFileSync(
      new URL(`fixtures/buffer/${name}.json`, import.meta.url),
      "utf8",
    ),
  ) as unknown;

const API_KEY = "buffer-llave-de-prueba";
const DUE_AT = "2026-12-01T15:02:00.000Z";
const IMAGE = { url: "https://example.com/p.jpg", altText: "Una plaza" };

let server: FakeServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

type Handler = (request: RecordedRequest) => FakeResponse;

const start = async (handler: Handler) => {
  server = await startFakeServer(handler);
  return { apiUrl: server.url, apiKey: API_KEY };
};

const answers = (fixture: string) => () => ({ body: bufferFixture(fixture) });

const lastRequest = () => server?.requests.at(-1);

describe("el cliente de Buffer", () => {
  it("lista las organizaciones de la cuenta", async () => {
    const client = createBufferClient(await start(answers("organizations")));

    expect(await client.listOrganizations()).toEqual([
      { id: "5f0000000000000000000001", name: "Organización de ejemplo" },
    ]);
  });

  it("lista los canales de una organización", async () => {
    const client = createBufferClient(await start(answers("channels")));

    const channels = await client.listChannels("org-1");

    expect(channels.map(({ service }) => service)).toEqual([
      "twitter",
      "facebook",
      "instagram",
    ]);
    expect(channels[0]).toEqual({
      id: "5f0000000000000000000002",
      service: "twitter",
      isDisconnected: false,
      isLocked: false,
    });
  });

  it("crea un borrador en Buffer y devuelve el post", async () => {
    const client = createBufferClient(await start(answers("create-draft")));

    const post = await client.createDraft({
      channelId: "5f0000000000000000000002",
      service: "twitter",
      text: "Hola",
      dueAt: DUE_AT,
      image: IMAGE,
    });

    expect(post).toEqual({
      id: "5f0000000000000000000005",
      status: "draft",
      text: "[Prueba interna de Mistorias — no publicar] Spike #11. Si ves esto en la cola de Buffer, bórralo.",
      dueAt: "2026-12-22T23:18:35.101Z",
      sentAt: null,
      errorMessage: null,
      channelId: "5f0000000000000000000002",
      channelService: "twitter",
    });
    expect(lastRequest()?.body).toMatchObject({
      variables: { input: { saveToDraft: true, mode: "customScheduled" } },
    });
  });

  it("relee un borrador por su id", async () => {
    const client = createBufferClient(await start(answers("reread-draft")));

    const post = await client.getPost("5f0000000000000000000005");

    expect(post.status).toBe("draft");
    expect(lastRequest()?.body).toMatchObject({
      variables: { input: { id: "5f0000000000000000000005" } },
    });
  });

  it("pasa un borrador a agendado y conserva su id", async () => {
    const client = createBufferClient(
      await start(answers("draft-to-scheduled")),
    );

    const post = await client.scheduleDraft({
      id: "5f0000000000000000000005",
      text: "Hola",
      dueAt: DUE_AT,
    });

    expect(post.id).toBe("5f0000000000000000000005");
    expect(post.status).toBe("scheduled");
    expect(lastRequest()?.body).toMatchObject({
      variables: { input: { saveToDraft: false, dueAt: DUE_AT } },
    });
  });

  it("borra un post", async () => {
    const client = createBufferClient(await start(answers("delete-post")));

    await expect(
      client.deletePost("5f0000000000000000000005"),
    ).resolves.toBeUndefined();
    expect(lastRequest()?.body).toMatchObject({
      variables: { input: { id: "5f0000000000000000000005" } },
    });
  });

  it("envía la llave como Bearer y el cuerpo como GraphQL por POST", async () => {
    const client = createBufferClient(await start(answers("organizations")));

    await client.listOrganizations();

    const request = lastRequest();
    expect(request?.method).toBe("POST");
    expect(request?.headers["authorization"]).toBe(`Bearer ${API_KEY}`);
    expect(request?.headers["content-type"]).toBe("application/json");
    expect(request?.body).toMatchObject({
      query: expect.stringContaining("organizations") as string,
    });
  });
});

describe("cuando Buffer falla", () => {
  it("falla con el estado HTTP, sin la llave", async () => {
    const client = createBufferClient(
      await start(() => ({ status: 401, body: { errors: [] } })),
    );

    const failure = await client.listOrganizations().catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(BufferError);
    expect((failure as BufferError).message).toBe(
      "Buffer answered HTTP 401 to ListOrganizations",
    );
    expect((failure as BufferError).message).not.toContain(API_KEY);
  });

  it("falla con los mensajes si GraphQL responde errors", async () => {
    const client = createBufferClient(
      await start(() => ({
        body: { errors: [{ message: "Cannot query field" }] },
      })),
    );

    await expect(client.listOrganizations()).rejects.toThrow(
      new BufferError(
        "Buffer answered ListOrganizations with errors: Cannot query field",
      ),
    );
  });

  it("falla si la respuesta no tiene la forma esperada", async () => {
    const client = createBufferClient(
      await start(() => ({ body: { data: { account: {} } } })),
    );

    await expect(client.listOrganizations()).rejects.toThrow(
      /Buffer answered ListOrganizations with an unexpected shape/,
    );
  });

  it("falla si la respuesta no es JSON", async () => {
    const client = createBufferClient(
      await start(() => ({ body: "<html>no es JSON</html>" })),
    );

    await expect(client.listOrganizations()).rejects.toThrow(
      new BufferError(
        "Buffer answered ListOrganizations with a body that is not JSON",
      ),
    );
  });

  it("falla con el mensaje de Buffer si rechaza crear el borrador", async () => {
    const client = createBufferClient(
      await start(() => ({
        // No es una respuesta grabada: el spike no provocó este rechazo.
        body: { data: { createPost: { message: "Text is too long" } } },
      })),
    );

    await expect(
      client.createDraft({
        channelId: "c",
        service: "twitter",
        text: "t",
        dueAt: DUE_AT,
        image: IMAGE,
      }),
    ).rejects.toThrow(
      new BufferError("Buffer rejected CreateDraft: Text is too long"),
    );
  });

  it("falla con el mensaje de Buffer si rechaza borrar el post", async () => {
    const client = createBufferClient(
      await start(() => ({
        body: { data: { deletePost: { message: "Not deletable" } } },
      })),
    );

    await expect(client.deletePost("p")).rejects.toThrow(
      new BufferError("Buffer rejected DeletePost: Not deletable"),
    );
  });
});

describe("el cliente de solo lectura", () => {
  it("lee organizaciones, canales y posts", async () => {
    const client = createReadOnlyBufferClient(
      await start(answers("organizations")),
    );

    expect(await client.listOrganizations()).toHaveLength(1);
    expect(Object.keys(client).sort()).toEqual([
      "getPost",
      "listChannels",
      "listOrganizations",
    ]);
  });

  it("rechaza cualquier mutación antes de enviarla", async () => {
    const config = await start(answers("delete-post"));
    const { send } = createTransport({ ...config, readOnly: true });

    await expect(send(deletePost("p"), z.unknown())).rejects.toThrow(
      new UnsafeOperationError(
        "A read-only client cannot send DeletePost: it is a mutation",
      ),
    );
    expect(server?.requests).toHaveLength(0);
  });
});

describe("el transporte", () => {
  it("rechaza una operación fuera de la lista blanca antes de enviarla", async () => {
    const config = await start(answers("organizations"));
    const { send } = createTransport({ ...config, readOnly: false });

    await expect(
      send(
        { kind: "mutation", name: "PublishNow", query: "", variables: {} },
        z.unknown(),
      ),
    ).rejects.toThrow(
      new UnsafeOperationError("Operation not allowed: PublishNow"),
    );
    expect(server?.requests).toHaveLength(0);
  });
});

describe("cuando Buffer responde 429", () => {
  type Recorded = {
    status: number;
    headers: Record<string, string>;
    body: unknown;
  };
  const limited = bufferFixture("rate-limited") as Recorded;
  const limitedAfter = (retryAfter: string): FakeResponse => {
    const { "retry-after": _dropped, ...rest } = limited.headers;
    return {
      status: limited.status,
      headers:
        retryAfter === "" ? rest : { ...rest, "retry-after": retryAfter },
      body: limited.body,
    };
  };
  const ok = (): FakeResponse => ({ body: bufferFixture("organizations") });

  const withSleeps = () => {
    const sleeps: number[] = [];
    return {
      sleeps,
      sleep: (milliseconds: number) => {
        sleeps.push(milliseconds);
        return Promise.resolve();
      },
    };
  };

  it("espera lo que dice retry-after y reintenta", async () => {
    const { sleeps, sleep } = withSleeps();
    let calls = 0;
    const config = await start(() =>
      ++calls === 1 ? limitedAfter("3") : ok(),
    );
    const client = createBufferClient({
      ...config,
      rateLimit: { maxRetries: 2, maxWaitSeconds: 60, sleep },
    });

    expect(await client.listOrganizations()).toHaveLength(1);
    expect(sleeps).toEqual([3000]);
    expect(server?.requests).toHaveLength(2);
  });

  it("no espera más del tope y falla con el retry-after que dio Buffer", async () => {
    const { sleeps, sleep } = withSleeps();
    const config = await start(() => limitedAfter("845"));
    const client = createBufferClient({
      ...config,
      rateLimit: { maxRetries: 2, maxWaitSeconds: 60, sleep },
    });

    const failure = await client.listOrganizations().catch((e: unknown) => e);

    expect(failure).toEqual(new RateLimitedError("ListOrganizations", 845));
    expect((failure as RateLimitedError).message).toBe(
      "Buffer rate-limited ListOrganizations: retry after 845 seconds",
    );
    expect(sleeps).toEqual([]);
    expect(server?.requests).toHaveLength(1);
  });

  it("no reintenta más veces que el tope", async () => {
    const { sleeps, sleep } = withSleeps();
    const config = await start(() => limitedAfter("2"));
    const client = createBufferClient({
      ...config,
      rateLimit: { maxRetries: 2, maxWaitSeconds: 60, sleep },
    });

    await expect(client.listOrganizations()).rejects.toThrow(
      new RateLimitedError("ListOrganizations", 2),
    );
    expect(sleeps).toEqual([2000, 2000]);
    expect(server?.requests).toHaveLength(3);
  });

  it("falla sin reintentar si Buffer no dice cuánto esperar", async () => {
    const { sleeps, sleep } = withSleeps();
    const config = await start(() => limitedAfter(""));
    const client = createBufferClient({
      ...config,
      rateLimit: { maxRetries: 2, maxWaitSeconds: 60, sleep },
    });

    const failure = await client.listOrganizations().catch((e: unknown) => e);

    expect(failure).toEqual(new RateLimitedError("ListOrganizations", null));
    expect((failure as RateLimitedError).message).toBe(
      "Buffer rate-limited ListOrganizations: it did not say when to retry",
    );
    expect(sleeps).toEqual([]);
    expect(server?.requests).toHaveLength(1);
  });

  it("usa un tope y una espera por defecto", async () => {
    let calls = 0;
    const config = await start(() =>
      ++calls === 1 ? limitedAfter("0") : ok(),
    );
    const client = createBufferClient(config);

    expect(await client.listOrganizations()).toHaveLength(1);
  });

  it("también reintenta un cliente de solo lectura", async () => {
    let calls = 0;
    const config = await start(() =>
      ++calls === 1 ? limitedAfter("0") : ok(),
    );
    const client = createReadOnlyBufferClient(config);

    expect(await client.listOrganizations()).toHaveLength(1);
  });
});
