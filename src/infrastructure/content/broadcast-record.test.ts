import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { readBroadcastRecord } from "./broadcast-record.ts";
import {
  startFakeServer,
  type FakeResponse,
  type FakeServer,
} from "../../../tests/support/fake-server.ts";

const RECORD = JSON.parse(
  readFileSync(
    new URL("../../../tests/fixtures/content/difusion.json", import.meta.url),
    "utf8",
  ),
) as { story: string; posts: Record<string, unknown>[] };
const SLUG = "2026-12-03-jhair-tiene-clases";

let server: FakeServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

const read = async (response: FakeResponse) => {
  server = await startFakeServer(() => response);
  return readBroadcastRecord(server.url, SLUG);
};

describe("readBroadcastRecord", () => {
  it("lee el registro de la carpeta de la historia en mistorias-contenido", async () => {
    const posts = await read({ body: RECORD });

    expect(server?.requests.map(({ path }) => path)).toEqual([
      `/stories/${SLUG}/difusion.json`,
    ]);
    expect(posts).toEqual([
      {
        network: "instagram",
        bufferId: "6710a1000000000000000001",
        status: "difundido",
        scheduledAt: "2026-12-05T10:03:00-05:00",
        publishedAt: "2026-12-05T10:03:12-05:00",
        text: "Texto de Instagram",
        url: `https://mistorias.pe/historias/${SLUG}/?utm_source=instagram`,
      },
      {
        network: "x",
        bufferId: "6710a1000000000000000002",
        status: "fallido",
        scheduledAt: "2026-12-05T10:03:00-05:00",
        publishedAt: null,
        text: "Texto de X",
        url: `https://mistorias.pe/historias/${SLUG}/?utm_source=x`,
      },
    ]);
  });

  it("devuelve un registro vacío si la historia todavía no tiene uno", async () => {
    expect(await read({ status: 404, body: "404: Not Found" })).toEqual([]);
  });

  it("falla si el repositorio responde con otro error", async () => {
    await expect(read({ status: 500, body: "" })).rejects.toThrow(
      "answered HTTP 500",
    );
  });

  it("falla si el registro no es JSON", async () => {
    await expect(read({ body: "{ story" })).rejects.toThrow(
      /^The broadcast record http:\/\/\S+\/stories\/2026-12-03-jhair-tiene-clases\/difusion\.json is not valid JSON$/,
    );
  });

  it("falla si el registro no tiene la forma del contrato", async () => {
    await expect(
      read({ body: { ...RECORD, posts: [{ network: "x" }] } }),
    ).rejects.toThrow("unexpected shape");
  });

  it("falla si el registro es de otra historia", async () => {
    await expect(
      read({ body: { ...RECORD, story: "2026-11-19-otra-historia" } }),
    ).rejects.toThrow('belongs to "2026-11-19-otra-historia"');
  });
});
