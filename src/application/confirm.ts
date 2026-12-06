// Job `difundir`, después de agendar (ADR 0003, paso 6): espera la hora
// agendada y consulta en Buffer el estado de cada post, con unos pocos
// reintentos, hasta saber si salió o falló.

import type { RecordedPost } from "../domain/broadcast/record.ts";
import type { ScheduledPost } from "./broadcast.ts";
import type { PostingPlatform } from "./ports.ts";

// Cada vez más espaciadas: suman unos 15 minutos después de la hora agendada.
const POLL_DELAYS_MS = [30, 60, 120, 240, 480].map((s) => s * 1000);

// Un post sin estado final: `agendado` si siguió en la cola hasta rendirse,
// `desconocido` si la plataforma lo dio en un estado que no lleva a ninguno.
// No se registra: el contrato del registro solo admite `difundido` y
// `fallido`.
export type UnresolvedPost = ScheduledPost & {
  readonly state: "agendado" | "desconocido";
  readonly platformStatus: string;
};

export type Confirmation =
  | { readonly kind: "confirmed"; readonly posts: readonly RecordedPost[] }
  | {
      readonly kind: "unresolved";
      readonly posts: readonly RecordedPost[];
      readonly unresolved: readonly UnresolvedPost[];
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
  // El último estado sin final de cada post que todavía no se registró.
  const waiting = new Map<
    string,
    Pick<UnresolvedPost, "state" | "platformStatus">
  >();
  // Un post desconocido no se vuelve a consultar: no va a salir solo.
  const pending = () =>
    scheduled.filter(
      (p) =>
        !recorded.has(p.reference) &&
        waiting.get(p.reference)?.state !== "desconocido",
    );
  const check = async () => {
    for (const post of pending()) {
      const outcome = await platform.readOutcome(post);
      if (outcome.state === "agendado" || outcome.state === "desconocido") {
        const { state, platformStatus } = outcome;
        waiting.set(post.reference, { state, platformStatus });
        continue;
      }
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
  const unresolved = scheduled.flatMap((p) => {
    const last = waiting.get(p.reference);
    return !recorded.has(p.reference) && last ? [{ ...p, ...last }] : [];
  });
  return unresolved.length === 0
    ? { kind: "confirmed", posts }
    : { kind: "unresolved", posts, unresolved };
};
