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

const MAIN = `/refs/heads/main/stories/${SLUG}/difusion.json`;
const PENDING = `/refs/heads/registro/${SLUG}/stories/${SLUG}/difusion.json`;
const NOT_FOUND: FakeResponse = { status: 404, body: "404: Not Found" };

// `response` es lo que responde main; `pending`, la rama del PR de registro
// abierto, que por omisión no existe.
const read = async (response: FakeResponse, pending = NOT_FOUND) => {
  server = await startFakeServer(({ path }) =>
    path === PENDING ? pending : response,
  );
  return readBroadcastRecord(server.url, SLUG);
};

describe("readBroadcastRecord", () => {
  it("lee el registro de la carpeta de la historia en mistorias-contenido", async () => {
    const posts = await read({ body: RECORD });

    expect(server?.requests.map(({ path }) => path).sort()).toEqual([
      MAIN,
      PENDING,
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
    expect(await read(NOT_FOUND)).toEqual([]);
  });

  // Lo que ya salió pero espera en un PR de registro sin fusionar también
  // cuenta: si no, otra corrida lo volvería a publicar.
  it("suma lo que el PR de registro abierto trae y main todavía no", async () => {
    const [instagram, x] = RECORD.posts;
    const facebook = {
      ...instagram,
      network: "facebook",
      bufferId: "6710a1000000000000000003",
    };

    const posts = await read(
      { body: RECORD },
      { body: { ...RECORD, posts: [instagram, x, facebook] } },
    );

    expect(posts).toEqual([instagram, x, facebook]);
  });

  it("cuenta el PR de registro de la primera difusión, aún sin nada en main", async () => {
    expect(await read(NOT_FOUND, { body: RECORD })).toEqual(RECORD.posts);
  });

  it("falla si la rama del PR de registro responde con otro error", async () => {
    await expect(
      read({ body: RECORD }, { status: 500, body: "" }),
    ).rejects.toThrow("answered HTTP 500");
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

  // Las mismas reglas con que mistorias-web valida el registro
  // (src/lib/content/story-broadcast.ts): lo que pasa aquí, pasa allá.
  it.each([
    ["una fecha sin zona horaria", { scheduledAt: "2026-12-05T10:03:00" }],
    ["una publicación sin zona horaria", { publishedAt: "2026-12-05" }],
    ["un texto vacío", { text: "" }],
    ["un enlace que no es URL", { url: "mistorias.pe/historias" }],
  ])("falla si un post tiene %s", async (_, change) => {
    const [post] = RECORD.posts;
    await expect(
      read({ body: { ...RECORD, posts: [{ ...post, ...change }] } }),
    ).rejects.toThrow("unexpected shape");
  });

  // `difundir` deja su resultado con claves que el registro no lleva: se
  // descartan, sin fallar.
  it("descarta las claves que el contrato no tiene", async () => {
    const [post] = RECORD.posts;

    const posts = await read({
      body: {
        story: SLUG,
        skipped: [],
        unresolved: [],
        posts: [{ ...post, extra: true }],
      },
    });

    expect(posts).toEqual([post]);
  });

  it("falla si el registro no dice de qué historia es", async () => {
    await expect(read({ body: { ...RECORD, story: "" } })).rejects.toThrow(
      "unexpected shape",
    );
  });

  it("falla si el registro es de otra historia", async () => {
    await expect(
      read({ body: { ...RECORD, story: "2026-11-19-otra-historia" } }),
    ).rejects.toThrow('belongs to "2026-11-19-otra-historia"');
  });
});
