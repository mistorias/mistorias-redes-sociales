// Job `difundir`, hasta agendar (ADR 0003, pasos 3 a 5): crea un borrador por
// red, deja correr la ventana de cancelación y agenda cada borrador releído.
// Es todo o nada: si algo falla antes de agendarlos todos, se borran todos.

import type { Draft } from "../domain/broadcast/draft.ts";
import type { Network, Proposal } from "../domain/proposal/proposal.ts";
import { discardEach } from "./discard.ts";
import type { DraftLog, PostingPlatform } from "./ports.ts";

// Agendar con un margen, y no para ya, deja a Buffer tiempo de tomar el post.
const SCHEDULE_DELAY_MS = 2 * 60 * 1000;

export class BroadcastError extends Error {}

export type ScheduledPost = Draft & {
  readonly url: string;
  readonly scheduledAt: string;
};

export type BroadcastOptions = {
  readonly proposal: Proposal;
  // Las redes que el registro de difusión ya da por difundidas (paso 7).
  readonly alreadyBroadcast: readonly Network[];
  readonly platform: PostingPlatform;
  readonly draftLog: DraftLog;
  readonly cancelWindowSeconds: number;
  readonly now: () => Date;
  readonly wait: (ms: number) => Promise<void>;
  // Avisa que corre la ventana: hasta `closesAt` se puede cancelar. La ventana
  // empieza cuando el aviso termina, para que nadie la pierda esperándolo.
  readonly announce: (window: {
    drafts: readonly Draft[];
    closesAt: string;
  }) => Promise<void>;
};

const later = (now: () => Date, ms: number) =>
  new Date(now().getTime() + ms).toISOString();

export const scheduleBroadcast = async ({
  proposal,
  alreadyBroadcast,
  platform,
  draftLog,
  cancelWindowSeconds,
  now,
  wait,
  announce,
}: BroadcastOptions): Promise<readonly ScheduledPost[]> => {
  const pending = proposal.posts.filter(
    ({ network }) => !alreadyBroadcast.includes(network),
  );
  // Se revisa antes de crear nada, para no dejar una difusión a medias.
  const missing = pending.find(
    ({ network }) => !platform.connectedNetworks.includes(network),
  );
  if (missing) {
    throw new BroadcastError(
      `There is no connected channel for ${missing.network}`,
    );
  }
  if (pending.length === 0) return [];

  const created: { draft: Draft; url: string }[] = [];
  const drafts = () => created.map(({ draft }) => draft);
  try {
    for (const { network, text, url } of pending) {
      const draft = await platform.createDraft({
        network,
        text,
        image: proposal.image,
      });
      created.push({ draft, url });
      await draftLog.write(drafts());
    }

    const windowMs = cancelWindowSeconds * 1000;
    await announce({ drafts: drafts(), closesAt: later(now, windowMs) });
    await wait(windowMs);

    const scheduledAt = later(now, SCHEDULE_DELAY_MS);
    const scheduled: ScheduledPost[] = [];
    for (const { draft, url } of created) {
      const current = await platform.readDraft(draft);
      await platform.schedule(current, scheduledAt);
      scheduled.push({ ...current, url, scheduledAt });
    }
    // Ya agendados, una cancelación no debe borrarlos.
    await draftLog.write([]);
    return scheduled;
  } catch (error) {
    const { failed } = await discardEach(platform, drafts());
    await draftLog.write(failed.map(({ draft }) => draft));
    throw error;
  }
};
