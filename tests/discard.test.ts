import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { discardDrafts } from "../src/application/discard.ts";
import type { Draft } from "../src/domain/broadcast/draft.ts";
import { createBufferClient } from "../src/infrastructure/buffer/client.ts";
import { createBufferPostingPlatform } from "../src/infrastructure/buffer/posting-platform.ts";
import { createDraftsFile } from "../src/infrastructure/drafts/drafts-file.ts";
import { startFakeBuffer } from "./support/fake-buffer.ts";
import { startFakeServer, type FakeServer } from "./support/fake-server.ts";

let server: FakeServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

const DRAFTS: Draft[] = [
  { network: "facebook", reference: "post-1", text: "Texto de Facebook" },
  { network: "x", reference: "post-2", text: "Texto de X" },
];

// Buffer tiene los dos borradores, y la nota de la corrida cancelada los lista.
const setup = async (logged: readonly Draft[]) => {
  const buffer = startFakeBuffer();
  for (const { reference } of DRAFTS) {
    buffer.posts.set(reference, {
      id: reference,
      channelId: "5f0000000000000000000002",
      channelService: "twitter",
      status: "draft",
      text: "Hola",
      dueAt: "2027-01-04T15:00:00.000Z",
      sentAt: null,
      error: null,
    });
  }
  server = await startFakeServer(buffer.handle);
  const draftLog = createDraftsFile(
    join(mkdtempSync(join(tmpdir(), "descartar-")), "drafts.json"),
  );
  await draftLog.write(logged);
  const platform = await createBufferPostingPlatform({
    client: createBufferClient({ apiUrl: server.url, apiKey: "llave" }),
    organizationId: "org-1",
    now: () => new Date("2026-12-05T15:00:00.000Z"),
  });
  return {
    buffer,
    draftLog,
    discard: (drafts?: readonly Draft[]) =>
      discardDrafts({ platform, draftLog, drafts }),
  };
};

describe("discardDrafts", () => {
  it("borra los borradores dados, aunque la nota no los liste", async () => {
    const { buffer, draftLog, discard } = await setup([]);
    buffer.rejectCall("DeletePost", 2);

    expect(await discard(DRAFTS)).toEqual({
      discarded: [DRAFTS[0]],
      failed: [
        { draft: DRAFTS[1], error: "Buffer rejected DeletePost: Rejected" },
      ],
    });

    expect([...buffer.posts.keys()]).toEqual(["post-2"]);
    expect(await draftLog.read()).toEqual([DRAFTS[1]]);
  });

  it("borra en Buffer los borradores anotados y vacía la nota", async () => {
    const { buffer, draftLog, discard } = await setup(DRAFTS);

    expect(await discard()).toEqual({ discarded: DRAFTS, failed: [] });

    expect(buffer.posts.size).toBe(0);
    expect(await draftLog.read()).toEqual([]);
  });

  it("no borra nada si la nota está vacía", async () => {
    const { buffer, discard } = await setup([]);

    expect(await discard()).toEqual({ discarded: [], failed: [] });

    expect(buffer.calls).toEqual(["ListChannels"]);
  });

  it("intenta todos y deja anotados los que no pudo borrar", async () => {
    const { buffer, draftLog, discard } = await setup(DRAFTS);
    buffer.rejectCall("DeletePost", 1);

    expect(await discard()).toEqual({
      discarded: [DRAFTS[1]],
      failed: [
        {
          draft: DRAFTS[0],
          error: "Buffer rejected DeletePost: Rejected",
        },
      ],
    });

    expect([...buffer.posts.keys()]).toEqual(["post-1"]);
    expect(await draftLog.read()).toEqual([DRAFTS[0]]);
  });
});
