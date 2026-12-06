import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import type { Draft } from "../../domain/broadcast/draft.ts";
import { createBufferClient } from "./client.ts";
import { BufferError } from "./errors.ts";
import { createBufferPostingPlatform } from "./posting-platform.ts";
import {
  startFakeServer,
  type FakeResponse,
  type FakeServer,
  type RecordedRequest,
} from "../../../tests/support/fake-server.ts";

const bufferFixture = (name: string): Record<string, unknown> =>
  JSON.parse(
    readFileSync(
      new URL(`../../../tests/fixtures/buffer/${name}.json`, import.meta.url),
      "utf8",
    ),
  ) as Record<string, unknown>;

const IMAGE = { url: "https://example.com/p.jpg", altText: "Una plaza" };
const NOW = new Date("2026-12-01T15:00:00.000Z");
const TWITTER = "5f0000000000000000000002";

let server: FakeServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

// Responde según el nombre de la operación GraphQL que llega.
type Answers = Record<string, (request: RecordedRequest) => FakeResponse>;

const operationName = (request: RecordedRequest): string =>
  /(?:query|mutation) (\w+)/.exec(
    (request.body as { query: string }).query,
  )?.[1] ?? "";

const platformWith = async (answers: Answers) => {
  server = await startFakeServer((request) => {
    const answer = answers[operationName(request)];
    return answer ? answer(request) : { status: 500, body: {} };
  });
  const client = createBufferClient({ apiUrl: server.url, apiKey: "llave" });
  return createBufferPostingPlatform({
    client,
    organizationId: "org-1",
    now: () => NOW,
  });
};

const body = (fixture: string) => () => ({ body: bufferFixture(fixture) });

const sentOperations = () =>
  server?.requests.map((request) => ({
    name: operationName(request),
    variables: (request.body as { variables: unknown }).variables,
  }));

const channelsAnswer = body("channels");

// El spike solo grabó posts de X: los demás estados se arman cambiando el
// estado de una respuesta grabada.
const postWith = (change: Record<string, unknown>): Answers => {
  const recorded = bufferFixture("reread-scheduled") as {
    data: { post: Record<string, unknown> };
  };
  return {
    GetPost: () => ({
      body: { data: { post: { ...recorded.data.post, ...change } } },
    }),
  };
};

const draft: Draft = { network: "x", reference: "post-1", text: "Hola" };

describe("createBufferPostingPlatform", () => {
  it("se presenta como Buffer, el nombre que ve el equipo", async () => {
    const platform = await platformWith({ ListChannels: channelsAnswer });

    expect(platform.name).toBe("Buffer");
  });

  it("expone las redes con canal conectado", async () => {
    const platform = await platformWith({ ListChannels: channelsAnswer });

    expect(platform.connectedNetworks).toEqual(["x", "facebook", "instagram"]);
    expect(sentOperations()).toEqual([
      {
        name: "ListChannels",
        variables: { input: { organizationId: "org-1" } },
      },
    ]);
  });

  it("deja fuera los canales desconectados o bloqueados y las redes que no usa", async () => {
    const recorded = bufferFixture("channels") as {
      data: { channels: Record<string, unknown>[] };
    };
    const [twitter, facebook, instagram] = recorded.data.channels as [
      Record<string, unknown>,
      Record<string, unknown>,
      Record<string, unknown>,
    ];
    const platform = await platformWith({
      ListChannels: () => ({
        body: {
          data: {
            channels: [
              { ...twitter, isDisconnected: true },
              { ...facebook, isLocked: true },
              instagram,
              { ...instagram, id: "otro", service: "linkedin" },
            ],
          },
        },
      }),
    });

    expect(platform.connectedNetworks).toEqual(["instagram"]);
  });

  it("crea el borrador en el canal de su red, con la imagen y una fecha provisional", async () => {
    const platform = await platformWith({
      ListChannels: channelsAnswer,
      CreateDraft: body("create-draft"),
    });

    const created = await platform.createDraft({
      network: "x",
      text: "Hola",
      image: IMAGE,
    });

    expect(created).toEqual({
      network: "x",
      reference: "5f0000000000000000000005",
      text: "[Prueba interna de Mistorias — no publicar] Spike #11. Si ves esto en la cola de Buffer, bórralo.",
    });
    expect(sentOperations()?.at(-1)).toMatchObject({
      name: "CreateDraft",
      variables: {
        input: {
          channelId: TWITTER,
          text: "Hola",
          // 30 días después de `now`: Buffer exige una fecha aun en borrador.
          dueAt: "2026-12-31T15:00:00.000Z",
          saveToDraft: true,
        },
      },
    });
  });

  it("rechaza crear un borrador en una red sin canal conectado", async () => {
    const platform = await platformWith({
      ListChannels: () => ({ body: { data: { channels: [] } } }),
    });

    await expect(
      platform.createDraft({ network: "x", text: "Hola", image: IMAGE }),
    ).rejects.toThrow(new BufferError("There is no connected channel for x"));
    expect(sentOperations()).toHaveLength(1);
  });

  it("relee el borrador con el texto que tiene ahora en Buffer", async () => {
    const platform = await platformWith({
      ListChannels: channelsAnswer,
      GetPost: body("reread-draft"),
    });

    const reread = await platform.readDraft(draft);

    expect(reread).toEqual({
      network: "x",
      reference: "post-1",
      text: "[Prueba interna de Mistorias — no publicar] Spike #11. Si ves esto en la cola de Buffer, bórralo.",
    });
    expect(sentOperations()?.at(-1)?.variables).toEqual({
      input: { id: "post-1" },
    });
  });

  it("agenda el borrador con su texto para la hora dada", async () => {
    const platform = await platformWith({
      ListChannels: channelsAnswer,
      ScheduleDraft: body("draft-to-scheduled"),
    });

    await platform.schedule(draft, "2026-12-01T15:03:00.000Z");

    expect(sentOperations()?.at(-1)).toMatchObject({
      name: "ScheduleDraft",
      variables: {
        input: {
          id: "post-1",
          text: "Hola",
          dueAt: "2026-12-01T15:03:00.000Z",
          saveToDraft: false,
        },
      },
    });
  });

  it("borra el borrador", async () => {
    const platform = await platformWith({
      ListChannels: channelsAnswer,
      DeletePost: body("delete-post"),
    });

    await platform.discard(draft);

    expect(sentOperations()?.at(-1)).toMatchObject({
      name: "DeletePost",
      variables: { input: { id: "post-1" } },
    });
  });

  it.each([
    ["scheduled", "agendado"],
    ["sending", "agendado"],
    ["needs_approval", "agendado"],
    ["sent", "difundido"],
    // Un post que volvió a borrador no sale solo.
    ["draft", "desconocido"],
    // Un estado que Buffer agregue después no tumba la difusión.
    ["archived", "desconocido"],
  ])("traduce el estado %s de Buffer a %s", async (status, state) => {
    const platform = await platformWith({
      ListChannels: channelsAnswer,
      ...postWith({ status }),
    });

    const outcome = await platform.readOutcome(draft);

    expect(outcome.state).toBe(state);
    expect(outcome.platformStatus).toBe(status);
    expect(outcome.error).toBeNull();
  });

  it("traduce un post con error a fallido, con el mensaje de Buffer", async () => {
    const platform = await platformWith({
      ListChannels: channelsAnswer,
      ...postWith({ status: "error", error: { message: "Media rejected" } }),
    });

    expect(await platform.readOutcome(draft)).toMatchObject({
      state: "fallido",
      publishedAt: null,
      error: "Media rejected",
    });
  });

  it("da la hora en que salió un post difundido", async () => {
    const platform = await platformWith({
      ListChannels: channelsAnswer,
      ...postWith({ status: "sent", sentAt: "2026-12-01T15:03:12.000Z" }),
    });

    expect(await platform.readOutcome(draft)).toEqual({
      state: "difundido",
      text: "[Prueba interna de Mistorias — no publicar] Spike #11. Si ves esto en la cola de Buffer, bórralo.",
      publishedAt: "2026-12-01T15:03:12.000Z",
      error: null,
      platformStatus: "sent",
    });
  });

  it("no da hora de salida a un post que sigue agendado", async () => {
    const platform = await platformWith({
      ListChannels: channelsAnswer,
      ...postWith({ status: "scheduled" }),
    });

    expect((await platform.readOutcome(draft)).publishedAt).toBeNull();
  });
});
