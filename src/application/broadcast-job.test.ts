import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resultSummary, runBroadcast, windowNotice } from "./broadcast-job.ts";
import type { RecordedPost } from "../domain/broadcast/record.ts";
import type { Proposal } from "../domain/proposal/proposal.ts";
import { createBufferClient } from "../infrastructure/buffer/client.ts";
import { createBufferPostingPlatform } from "../infrastructure/buffer/posting-platform.ts";
import { createDraftsFile } from "../infrastructure/drafts/drafts-file.ts";
import { startFakeBuffer } from "../../tests/support/fake-buffer.ts";
import {
  startFakeServer,
  type FakeServer,
} from "../../tests/support/fake-server.ts";

const SLUG = "2026-12-03-jhair-tiene-clases";
const PAGE = `https://mistorias.pe/historias/${SLUG}/`;

const PROPOSAL: Proposal = {
  story: SLUG,
  image: { url: "https://mistorias.pe/_astro/p.jpg", altText: "Un muchacho" },
  posts: [
    {
      network: "instagram",
      text: "Texto de Instagram",
      url: `${PAGE}?utm_source=instagram`,
    },
    { network: "x", text: "Texto de X", url: `${PAGE}?utm_source=x` },
  ],
};

const INSTAGRAM_DONE: RecordedPost = {
  network: "instagram",
  bufferId: "6710a1000000000000000001",
  status: "difundido",
  scheduledAt: "2026-12-04T15:03:00.000Z",
  publishedAt: "2026-12-04T15:03:12.000Z",
  text: "Texto de Instagram",
  url: `${PAGE}?utm_source=instagram`,
};

let server: FakeServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

// Buffer envía cada post agendado en cuanto llega su hora, salvo los de
// `stuck`, que se quedan agendados.
const setup = async ({ stuck = [] as string[] } = {}) => {
  const buffer = startFakeBuffer();
  server = await startFakeServer(buffer.handle);
  let clock = new Date("2026-12-05T15:00:00.000Z");
  const now = () => clock;
  const announced: string[] = [];
  const platform = await createBufferPostingPlatform({
    client: createBufferClient({ apiUrl: server.url, apiKey: "llave" }),
    organizationId: "org-1",
    now,
  });
  const run = (record: readonly RecordedPost[] = []) =>
    runBroadcast({
      proposal: PROPOSAL,
      record,
      platform,
      draftLog: createDraftsFile(
        join(mkdtempSync(join(tmpdir(), "trabajo-")), "drafts.json"),
      ),
      cancelWindowSeconds: 60,
      now,
      wait: async (ms) => {
        clock = new Date(clock.getTime() + ms);
        for (const post of buffer.posts.values()) {
          if (
            post.status === "scheduled" &&
            post.dueAt &&
            !stuck.includes(post.channelService)
          ) {
            if (Date.parse(post.dueAt) <= clock.getTime()) {
              post.status = "sent";
              post.sentAt = post.dueAt;
            }
          }
        }
      },
      announce: async ({ closesAt }) => {
        announced.push(closesAt);
      },
    });
  return { buffer, announced, run };
};

describe("runBroadcast", () => {
  it("agenda, confirma y devuelve las entradas para el registro", async () => {
    const { announced, run } = await setup();

    expect(await run()).toEqual({
      story: SLUG,
      platform: "Buffer",
      skipped: [],
      posts: [
        {
          network: "instagram",
          bufferId: "post-1",
          status: "difundido",
          scheduledAt: "2026-12-05T15:03:00.000Z",
          publishedAt: "2026-12-05T15:03:00.000Z",
          text: "Texto de Instagram",
          url: `${PAGE}?utm_source=instagram`,
        },
        {
          network: "x",
          bufferId: "post-2",
          status: "difundido",
          scheduledAt: "2026-12-05T15:03:00.000Z",
          publishedAt: "2026-12-05T15:03:00.000Z",
          text: "Texto de X",
          url: `${PAGE}?utm_source=x`,
        },
      ],
      unresolved: [],
    });
    expect(announced).toEqual(["2026-12-05T15:01:00.000Z"]);
  });

  it("devuelve aparte los posts que Buffer no resolvió", async () => {
    const { run } = await setup({ stuck: ["twitter"] });

    const result = await run();

    expect(result.posts.map(({ network }) => network)).toEqual(["instagram"]);
    expect(result.unresolved).toEqual([
      {
        network: "x",
        bufferId: "post-2",
        state: "agendado",
        platformStatus: "scheduled",
      },
    ]);
  });

  it("salta las redes que el registro ya da por difundidas", async () => {
    const { run } = await setup();

    const result = await run([INSTAGRAM_DONE]);

    expect(result.skipped).toEqual(["instagram"]);
    expect(result.posts.map(({ network }) => network)).toEqual(["x"]);
  });

  it("no toca Buffer si la historia ya salió en todas las redes", async () => {
    const { buffer, run } = await setup();

    const result = await run([
      INSTAGRAM_DONE,
      { ...INSTAGRAM_DONE, network: "x", bufferId: "6710a1000000000000000002" },
    ]);

    expect(result).toEqual({
      story: SLUG,
      platform: "Buffer",
      skipped: ["instagram", "x"],
      posts: [],
      unresolved: [],
    });
    expect(buffer.calls).toEqual(["ListChannels"]);
  });
});

// El nombre sale de la plataforma: la aplicación no sabe que es Buffer.
const PLATFORM = "Otra Plataforma";

describe("windowNotice", () => {
  it("dice hasta qué hora de Lima se puede cancelar y dónde", () => {
    expect(
      windowNotice({
        story: SLUG,
        platform: PLATFORM,
        drafts: [
          { network: "instagram", reference: "post-1", text: "Texto" },
          { network: "x", reference: "post-2", text: "Texto" },
        ],
        closesAt: "2026-12-05T15:01:00.000Z",
        runUrl:
          "https://github.com/mistorias/mistorias-redes-sociales/actions/runs/7",
      }),
    ).toBe(
      [
        `## Ventana de cancelación de ${SLUG}`,
        "",
        "Se puede cancelar hasta las 10:01:00 (hora de Lima), cancelando " +
          "[esta ejecución](https://github.com/mistorias/mistorias-redes-sociales/actions/runs/7).",
        "",
        "Borradores en Otra Plataforma:",
        "",
        "- instagram: `post-1`",
        "- x: `post-2`",
      ].join("\n"),
    );
  });

  it("no enlaza la ejecución si corre fuera de Actions", () => {
    expect(
      windowNotice({
        story: SLUG,
        platform: PLATFORM,
        drafts: [],
        closesAt: "2026-12-05T15:01:00.000Z",
      }),
    ).toContain("hasta las 10:01:00 (hora de Lima).");
  });
});

describe("resultSummary", () => {
  it("da el estado de cada red, incluidas las saltadas y las sin resolver", () => {
    expect(
      resultSummary({
        story: SLUG,
        platform: PLATFORM,
        skipped: ["instagram"],
        posts: [{ ...INSTAGRAM_DONE, network: "facebook", status: "fallido" }],
        unresolved: [
          {
            network: "x",
            bufferId: "post-2",
            state: "agendado",
            platformStatus: "needs_approval",
          },
        ],
      }),
    ).toBe(
      [
        "## Resultado",
        "",
        "- instagram: ya difundida antes, no se volvió a difundir",
        "- facebook: fallido",
        "- x: sin confirmar, sigue en Otra Plataforma como `needs_approval` (`post-2`)",
      ].join("\n"),
    );
  });

  it("pide revisar a mano un post con un estado desconocido", () => {
    expect(
      resultSummary({
        story: SLUG,
        platform: PLATFORM,
        skipped: [],
        posts: [],
        unresolved: [
          {
            network: "x",
            bufferId: "post-2",
            state: "desconocido",
            platformStatus: "draft",
          },
        ],
      }),
    ).toBe(
      [
        "## Resultado",
        "",
        "- x: Otra Plataforma da un estado desconocido (`draft`), hay que revisarlo a " +
          "mano (`post-2`)",
      ].join("\n"),
    );
  });
});
