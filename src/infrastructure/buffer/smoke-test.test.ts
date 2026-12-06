import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { createReadOnlyBufferClient } from "./client.ts";
import { checkChannels, smokeTestSummary } from "./smoke-test.ts";
import {
  startFakeServer,
  type FakeServer,
} from "../../../tests/support/fake-server.ts";

type Channel = Record<string, unknown>;

const [TWITTER, FACEBOOK, INSTAGRAM] = (
  JSON.parse(
    readFileSync(
      new URL("../../../tests/fixtures/buffer/channels.json", import.meta.url),
      "utf8",
    ),
  ) as { data: { channels: Channel[] } }
).data.channels as [Channel, Channel, Channel];

let server: FakeServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

const checkWith = async (channels: readonly Channel[]) => {
  server = await startFakeServer(() => ({ body: { data: { channels } } }));
  return checkChannels({
    client: createReadOnlyBufferClient({ apiUrl: server.url, apiKey: "llave" }),
    organizationId: "org-1",
  });
};

describe("checkChannels", () => {
  it("da por lista cada red con su canal conectado", async () => {
    expect(await checkWith([TWITTER, FACEBOOK, INSTAGRAM])).toEqual([
      { network: "x", state: "ready" },
      { network: "facebook", state: "ready" },
      { network: "instagram", state: "ready" },
    ]);
  });

  it("dice qué red tiene el canal desconectado, bloqueado o no lo tiene", async () => {
    expect(
      await checkWith([
        { ...TWITTER, isDisconnected: true },
        { ...FACEBOOK, isLocked: true },
        { ...INSTAGRAM, id: "otro", service: "linkedin" },
      ]),
    ).toEqual([
      { network: "x", state: "disconnected" },
      { network: "facebook", state: "locked" },
      { network: "instagram", state: "missing" },
    ]);
  });

  it("solo lee: lista los canales de la organización y nada más", async () => {
    await checkWith([TWITTER, FACEBOOK, INSTAGRAM]);

    expect(
      server?.requests.map(
        ({ body }) => (body as { variables: unknown }).variables,
      ),
    ).toEqual([{ input: { organizationId: "org-1" } }]);
  });
});

describe("smokeTestSummary", () => {
  it("da el estado de cada red en castellano", () => {
    expect(
      smokeTestSummary([
        { network: "x", state: "ready" },
        { network: "facebook", state: "disconnected" },
        { network: "instagram", state: "locked" },
      ]),
    ).toBe(
      [
        "## Smoke test de Buffer",
        "",
        "La llave responde. Canales de la organización:",
        "",
        "- x: listo",
        "- facebook: desconectado, hay que reconectarlo en Buffer",
        "- instagram: bloqueado, revisar el plan o los permisos en Buffer",
      ].join("\n"),
    );
  });

  it("avisa cuando una red no tiene canal", () => {
    expect(smokeTestSummary([{ network: "x", state: "missing" }])).toContain(
      "- x: sin canal, hay que conectarlo en Buffer",
    );
  });
});
