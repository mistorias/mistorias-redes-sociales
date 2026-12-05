import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { scheduleBroadcast } from "../src/application/broadcast.ts";
import type { DraftLog } from "../src/application/ports.ts";
import type { Proposal } from "../src/domain/proposal/proposal.ts";
import { createBufferClient } from "../src/infrastructure/buffer/client.ts";
import { createBufferPostingPlatform } from "../src/infrastructure/buffer/posting-platform.ts";
import { createDraftsFile } from "../src/infrastructure/drafts/drafts-file.ts";
import { startFakeBuffer, type FakeBuffer } from "./support/fake-buffer.ts";
import { startFakeServer, type FakeServer } from "./support/fake-server.ts";

const SLUG = "2026-12-03-jhair-tiene-clases";
const PAGE = `https://mistorias.pe/historias/${SLUG}/`;
const IMAGE = {
  url: "https://mistorias.pe/_astro/principal.jpg",
  altText: "Un muchacho escribe en su cuaderno",
};

const PROPOSAL: Proposal = {
  story: SLUG,
  image: IMAGE,
  posts: [
    {
      network: "facebook",
      text: "Texto de Facebook",
      url: `${PAGE}?utm_source=facebook`,
    },
    {
      network: "instagram",
      text: "Texto de Instagram",
      url: `${PAGE}?utm_source=instagram`,
    },
    { network: "x", text: "Texto de X", url: `${PAGE}?utm_source=x` },
  ],
};

const START = new Date("2026-12-05T15:00:00.000Z");

let server: FakeServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

type Setup = {
  buffer: FakeBuffer;
  draftsPath: string;
  draftLog: DraftLog;
  waits: number[];
  windows: { closesAt: string; references: string[] }[];
  run: (
    options?: Partial<{
      alreadyBroadcast: Proposal["posts"][number]["network"][];
      // Corre mientras dura la ventana, como alguien que edita en Buffer.
      duringWindow: () => void;
    }>,
  ) => ReturnType<typeof scheduleBroadcast>;
};

const setup = async (): Promise<Setup> => {
  const buffer = startFakeBuffer();
  server = await startFakeServer(buffer.handle);
  const draftsPath = join(mkdtempSync(join(tmpdir(), "difundir-")), "d.json");
  const draftLog = createDraftsFile(draftsPath);
  const waits: number[] = [];
  const windows: Setup["windows"] = [];
  let clock = START;
  const now = () => clock;
  const client = createBufferClient({ apiUrl: server.url, apiKey: "llave" });

  return {
    buffer,
    draftsPath,
    draftLog,
    waits,
    windows,
    run: async ({ alreadyBroadcast = [], duringWindow } = {}) =>
      scheduleBroadcast({
        proposal: PROPOSAL,
        alreadyBroadcast,
        platform: await createBufferPostingPlatform({
          client,
          organizationId: "org-1",
          now,
        }),
        draftLog,
        cancelWindowSeconds: 60,
        now,
        wait: async (ms) => {
          waits.push(ms);
          duringWindow?.();
          clock = new Date(clock.getTime() + ms);
        },
        // Asíncrono, como el resumen de Actions, que se escribe en un archivo.
        announce: async ({ drafts, closesAt }) => {
          await Promise.resolve();
          windows.push({
            closesAt,
            references: drafts.map(({ reference }) => reference),
          });
        },
      }),
  };
};

const loggedReferences = (path: string): string[] =>
  (JSON.parse(readFileSync(path, "utf8")) as { reference: string }[]).map(
    ({ reference }) => reference,
  );

describe("scheduleBroadcast", () => {
  it("crea un borrador por red, espera la ventana y los agenda a dos minutos", async () => {
    const { buffer, waits, windows, run } = await setup();

    const scheduled = await run();

    expect(windows).toEqual([
      {
        closesAt: "2026-12-05T15:01:00.000Z",
        references: ["post-1", "post-2", "post-3"],
      },
    ]);
    expect(waits).toEqual([60_000]);
    expect(scheduled).toEqual([
      {
        network: "facebook",
        reference: "post-1",
        text: "Texto de Facebook",
        url: `${PAGE}?utm_source=facebook`,
        scheduledAt: "2026-12-05T15:03:00.000Z",
      },
      {
        network: "instagram",
        reference: "post-2",
        text: "Texto de Instagram",
        url: `${PAGE}?utm_source=instagram`,
        scheduledAt: "2026-12-05T15:03:00.000Z",
      },
      {
        network: "x",
        reference: "post-3",
        text: "Texto de X",
        url: `${PAGE}?utm_source=x`,
        scheduledAt: "2026-12-05T15:03:00.000Z",
      },
    ]);
    expect([...buffer.posts.values()].map((post) => post.status)).toEqual([
      "scheduled",
      "scheduled",
      "scheduled",
    ]);
  });

  it("crea cada borrador con su texto, su canal y la imagen de la propuesta", async () => {
    const { buffer, run } = await setup();

    await run();

    expect(
      [...buffer.posts.values()].map(({ channelService, text }) => ({
        channelService,
        text,
      })),
    ).toEqual([
      { channelService: "facebook", text: "Texto de Facebook" },
      { channelService: "instagram", text: "Texto de Instagram" },
      { channelService: "twitter", text: "Texto de X" },
    ]);
  });

  it("agenda el texto que el borrador tiene en Buffer al cerrar la ventana", async () => {
    const { buffer, run } = await setup();

    const scheduled = await run({
      duringWindow: () => {
        const post = buffer.posts.get("post-3");
        if (post) post.text = "Texto de X editado en Buffer";
      },
    });

    expect(scheduled[2]?.text).toBe("Texto de X editado en Buffer");
    expect(buffer.posts.get("post-3")?.text).toBe(
      "Texto de X editado en Buffer",
    );
  });

  it("termina de avisar la ventana antes de que empiece a correr", async () => {
    const { windows, run } = await setup();
    const announcedBeforeWindow: number[] = [];

    await run({
      duringWindow: () => announcedBeforeWindow.push(windows.length),
    });

    expect(announcedBeforeWindow).toEqual([1]);
  });

  it("anota los borradores mientras corre la ventana y vacía la nota al agendar", async () => {
    const { draftsPath, run } = await setup();
    const logged: string[][] = [];

    await run({
      duringWindow: () => logged.push(loggedReferences(draftsPath)),
    });

    expect(logged).toEqual([["post-1", "post-2", "post-3"]]);
    expect(loggedReferences(draftsPath)).toEqual([]);
  });

  it("no difunde en una red que ya tiene una difusión registrada", async () => {
    const { buffer, run } = await setup();

    const scheduled = await run({ alreadyBroadcast: ["instagram"] });

    expect(scheduled.map(({ network }) => network)).toEqual(["facebook", "x"]);
    expect(buffer.posts.size).toBe(2);
  });

  it("no toca Buffer ni espera si todas las redes ya se difundieron", async () => {
    const { buffer, waits, windows, run } = await setup();

    const scheduled = await run({
      alreadyBroadcast: ["facebook", "instagram", "x"],
    });

    expect(scheduled).toEqual([]);
    expect(buffer.calls).toEqual(["ListChannels"]);
    expect(waits).toEqual([]);
    expect(windows).toEqual([]);
  });

  it("falla antes de crear borradores si una red no tiene canal conectado", async () => {
    const { buffer, run } = await setup();
    buffer.disconnect("instagram");

    await expect(run()).rejects.toThrow(
      "There is no connected channel for instagram",
    );

    expect(buffer.calls).toEqual(["ListChannels"]);
  });

  it("si falla un borrador, borra los creados y falla sin esperar la ventana", async () => {
    const { buffer, draftsPath, waits, run } = await setup();
    buffer.rejectCall("CreateDraft", 2);

    await expect(run()).rejects.toThrow("Buffer rejected CreateDraft");

    expect(buffer.posts.size).toBe(0);
    expect(buffer.calls.at(-1)).toBe("DeletePost post-1");
    expect(waits).toEqual([]);
    expect(loggedReferences(draftsPath)).toEqual([]);
  });

  it("si falla agendar uno, borra todos, también los ya agendados", async () => {
    const { buffer, draftsPath, run } = await setup();
    buffer.rejectCall("ScheduleDraft", 2);

    await expect(run()).rejects.toThrow("Buffer rejected ScheduleDraft");

    expect(buffer.posts.size).toBe(0);
    expect(loggedReferences(draftsPath)).toEqual([]);
  });

  it("deja anotados los borradores que no pudo borrar", async () => {
    const { buffer, draftsPath, run } = await setup();
    buffer.rejectCall("CreateDraft", 3);
    buffer.rejectCall("DeletePost", 2);

    await expect(run()).rejects.toThrow("Buffer rejected CreateDraft");

    expect([...buffer.posts.keys()]).toEqual(["post-2"]);
    expect(loggedReferences(draftsPath)).toEqual(["post-2"]);
  });
});
