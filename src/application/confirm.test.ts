import { afterEach, describe, expect, it } from "vitest";
import type { ScheduledPost } from "./broadcast.ts";
import { confirmBroadcast } from "./confirm.ts";
import { createBufferClient } from "../infrastructure/buffer/client.ts";
import { createBufferPostingPlatform } from "../infrastructure/buffer/posting-platform.ts";
import {
  startFakeBuffer,
  type FakePost,
} from "../../tests/support/fake-buffer.ts";
import {
  startFakeServer,
  type FakeServer,
} from "../../tests/support/fake-server.ts";

const PAGE = "https://mistorias.pe/historias/2026-12-03-jhair/";
const SCHEDULED_AT = "2026-12-05T15:03:00.000Z";

const SCHEDULED: ScheduledPost[] = [
  {
    network: "facebook",
    reference: "post-1",
    text: "Texto de Facebook",
    url: `${PAGE}?utm_source=facebook`,
    scheduledAt: SCHEDULED_AT,
  },
  {
    network: "x",
    reference: "post-2",
    text: "Texto de X",
    url: `${PAGE}?utm_source=x`,
    scheduledAt: SCHEDULED_AT,
  },
];

let server: FakeServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

type Change = Partial<FakePost>;

// Los posts ya están agendados en Buffer. `afterWait` cambia su estado al
// terminar cada espera, como si Buffer los fuera enviando.
const setup = async (
  afterWait: readonly Record<string, Change>[],
  {
    start = "2026-12-05T15:01:00.000Z",
    initial = {} as Record<string, Change>,
  } = {},
) => {
  const buffer = startFakeBuffer();
  for (const { reference, text } of SCHEDULED) {
    buffer.posts.set(reference, {
      id: reference,
      channelId: "5f0000000000000000000002",
      channelService: "twitter",
      status: "scheduled",
      // Buffer acorta el enlace de X al crear: el texto que sale es el suyo.
      text: `${text} (en Buffer)`,
      dueAt: SCHEDULED_AT,
      sentAt: null,
      error: null,
      ...initial[reference],
    });
  }
  server = await startFakeServer(buffer.handle);
  let clock = new Date(start);
  const waits: number[] = [];
  const platform = await createBufferPostingPlatform({
    client: createBufferClient({ apiUrl: server.url, apiKey: "llave" }),
    organizationId: "org-1",
    now: () => clock,
  });
  const confirm = () =>
    confirmBroadcast({
      platform,
      scheduled: SCHEDULED,
      now: () => clock,
      wait: async (ms) => {
        const changes = afterWait[waits.length] ?? {};
        waits.push(ms);
        clock = new Date(clock.getTime() + ms);
        for (const [id, change] of Object.entries(changes)) {
          Object.assign(buffer.posts.get(id) ?? {}, change);
        }
      },
    });
  return { waits, confirm };
};

const SENT_FACEBOOK: Change = {
  status: "sent",
  sentAt: "2026-12-05T15:03:04.000Z",
};
const SENT_X: Change = { status: "sent", sentAt: "2026-12-05T15:03:09.000Z" };

const RECORDED_FACEBOOK = {
  network: "facebook",
  bufferId: "post-1",
  status: "difundido",
  scheduledAt: SCHEDULED_AT,
  publishedAt: "2026-12-05T15:03:04.000Z",
  text: "Texto de Facebook (en Buffer)",
  url: `${PAGE}?utm_source=facebook`,
};

describe("confirmBroadcast", () => {
  it("espera la hora agendada y registra lo que Buffer confirmó", async () => {
    const { waits, confirm } = await setup([
      { "post-1": SENT_FACEBOOK, "post-2": SENT_X },
    ]);

    expect(await confirm()).toEqual({
      kind: "confirmed",
      posts: [
        RECORDED_FACEBOOK,
        {
          network: "x",
          bufferId: "post-2",
          status: "difundido",
          scheduledAt: SCHEDULED_AT,
          publishedAt: "2026-12-05T15:03:09.000Z",
          text: "Texto de X (en Buffer)",
          url: `${PAGE}?utm_source=x`,
        },
      ],
    });
    expect(waits).toEqual([120_000]);
  });

  it("registra un post que Buffer no pudo enviar como fallido", async () => {
    const { confirm } = await setup([
      {
        "post-1": SENT_FACEBOOK,
        "post-2": { status: "error", error: { message: "Media rejected" } },
      },
    ]);

    const result = await confirm();

    expect(result.kind).toBe("confirmed");
    expect(result.posts[1]).toEqual({
      network: "x",
      bufferId: "post-2",
      status: "fallido",
      scheduledAt: SCHEDULED_AT,
      publishedAt: null,
      text: "Texto de X (en Buffer)",
      url: `${PAGE}?utm_source=x`,
    });
  });

  it("vuelve a consultar, cada vez más espaciado, los que siguen agendados", async () => {
    const { waits, confirm } = await setup([
      { "post-1": SENT_FACEBOOK },
      {},
      { "post-2": SENT_X },
    ]);

    const result = await confirm();

    expect(result.kind).toBe("confirmed");
    expect(waits).toEqual([120_000, 30_000, 60_000]);
  });

  it("se rinde pasados unos 15 minutos y dice qué quedó sin resolver", async () => {
    const { waits, confirm } = await setup([{ "post-1": SENT_FACEBOOK }]);

    expect(await confirm()).toEqual({
      kind: "unresolved",
      posts: [RECORDED_FACEBOOK],
      unresolved: [
        { ...SCHEDULED[1], state: "agendado", platformStatus: "scheduled" },
      ],
    });
    expect(waits).toEqual([120_000, 30_000, 60_000, 120_000, 240_000, 480_000]);
  });

  it("deja de consultar un post en un estado desconocido y lo da sin resolver", async () => {
    const { waits, confirm } = await setup([
      { "post-1": SENT_FACEBOOK, "post-2": { status: "draft" } },
    ]);

    expect(await confirm()).toEqual({
      kind: "unresolved",
      posts: [RECORDED_FACEBOOK],
      unresolved: [
        { ...SCHEDULED[1], state: "desconocido", platformStatus: "draft" },
      ],
    });
    expect(waits).toEqual([120_000]);
  });

  it("no espera si la hora agendada ya pasó", async () => {
    // Arranca 10 minutos después de la hora agendada: ya salieron.
    const { waits, confirm } = await setup([], {
      start: "2026-12-05T15:13:00.000Z",
      initial: { "post-1": SENT_FACEBOOK, "post-2": SENT_X },
    });

    expect((await confirm()).kind).toBe("confirmed");
    expect(waits).toEqual([]);
  });
});
