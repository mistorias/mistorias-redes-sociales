// Job `difundir`, después de agendar (ADR 0003, paso 6): espera la hora
// agendada y consulta en Buffer el estado de cada post, con unos pocos
// reintentos, hasta saber si salió o falló.

import type { RecordedPost } from "../domain/broadcast/record.ts";
import type { ScheduledPost } from "./broadcast.ts";
import type { PostingPlatform } from "./ports.ts";

// Cada vez más espaciadas: suman unos 15 minutos después de la hora agendada.
const POLL_DELAYS_MS = [30, 60, 120, 240, 480].map((s) => s * 1000);

// `unresolved` son los posts que siguen agendados al rendirse: no se
// registran, y `registrar` los relee después a mano (`workflow_dispatch`).
export type Confirmation =
  | { readonly kind: "confirmed"; readonly posts: readonly RecordedPost[] }
  | {
      readonly kind: "unresolved";
      readonly posts: readonly RecordedPost[];
      readonly unresolved: readonly ScheduledPost[];
    };

export type ConfirmOptions = {
  readonly platform: PostingPlatform;
  readonly scheduled: readonly ScheduledPost[];
  readonly now: () => Date;
  readonly wait: (ms: number) => Promise<void>;
};

export const confirmBroadcast = async ({
  platform,
  scheduled,
  now,
  wait,
}: ConfirmOptions): Promise<Confirmation> => {
  const dueAt = Math.max(...scheduled.map((p) => Date.parse(p.scheduledAt)));
  const untilDue = dueAt - now().getTime();
  if (untilDue > 0) await wait(untilDue);

  const recorded = new Map<string, RecordedPost>();
  const pending = () => scheduled.filter((p) => !recorded.has(p.reference));
  const check = async () => {
    for (const post of pending()) {
      const outcome = await platform.readOutcome(post);
      if (outcome.state === "agendado") continue;
      recorded.set(post.reference, {
        network: post.network,
        bufferId: post.reference,
        status: outcome.state,
        scheduledAt: post.scheduledAt,
        publishedAt: outcome.publishedAt,
        text: outcome.text,
        url: post.url,
      });
    }
  };

  await check();
  for (const delay of POLL_DELAYS_MS) {
    if (pending().length === 0) break;
    await wait(delay);
    await check();
  }

  // En el orden en que se agendaron, no en el que Buffer los confirmó.
  const posts = scheduled.flatMap((p) => {
    const entry = recorded.get(p.reference);
    return entry ? [entry] : [];
  });
  const unresolved = pending();
  return unresolved.length === 0
    ? { kind: "confirmed", posts }
    : { kind: "unresolved", posts, unresolved };
};
