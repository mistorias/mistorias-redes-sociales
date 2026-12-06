// Job `difundir` completo (ADR 0003, pasos 3 a 6): agenda lo que falta
// difundir, confirma lo que salió y arma el resultado que lee `registrar`,
// más los resúmenes que ve el equipo en la ejecución.

import type { Draft } from "../domain/broadcast/draft.ts";
import {
  broadcastNetworks,
  type RecordedPost,
} from "../domain/broadcast/record.ts";
import type { Network } from "../domain/proposal/proposal.ts";
import { scheduleBroadcast, type BroadcastOptions } from "./broadcast.ts";
import { confirmBroadcast, type UnresolvedPost } from "./confirm.ts";

export type BroadcastResult = {
  readonly story: string;
  // El nombre de la plataforma donde quedaron los posts, para el resumen.
  readonly platform: string;
  // Las redes que ya tenían una difusión registrada.
  readonly skipped: readonly Network[];
  readonly posts: readonly RecordedPost[];
  // Sin estado final en Buffer: no se registran (ADR 0003, paso 6).
  readonly unresolved: readonly (Pick<
    UnresolvedPost,
    "network" | "state" | "platformStatus"
  > & { readonly bufferId: string })[];
};

export type BroadcastJobOptions = Omit<BroadcastOptions, "alreadyBroadcast"> & {
  // El registro de difusión de la historia, vacío si todavía no existe.
  readonly record: readonly RecordedPost[];
};

export const runBroadcast = async ({
  record,
  ...options
}: BroadcastJobOptions): Promise<BroadcastResult> => {
  const skipped = broadcastNetworks(record);
  const scheduled = await scheduleBroadcast({
    ...options,
    alreadyBroadcast: skipped,
  });
  const base = {
    story: options.proposal.story,
    platform: options.platform.name,
    skipped,
  };
  if (scheduled.length === 0) return { ...base, posts: [], unresolved: [] };

  const confirmation = await confirmBroadcast({
    platform: options.platform,
    scheduled,
    now: options.now,
    wait: options.wait,
  });
  const unresolved =
    confirmation.kind === "unresolved" ? confirmation.unresolved : [];
  return {
    ...base,
    posts: confirmation.posts,
    unresolved: unresolved.map(
      ({ network, reference, state, platformStatus }) => ({
        network,
        bufferId: reference,
        state,
        platformStatus,
      }),
    ),
  };
};

// La ventana dura minutos: basta la hora, en la del equipo.
const LIMA_TIME = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export const windowNotice = ({
  story,
  platform,
  drafts,
  closesAt,
  runUrl,
}: {
  readonly story: string;
  readonly platform: string;
  readonly drafts: readonly Draft[];
  readonly closesAt: string;
  // Ausente si no corre en Actions.
  readonly runUrl?: string;
}): string =>
  [
    `## Ventana de cancelación de ${story}`,
    "",
    `Se puede cancelar hasta las ${LIMA_TIME.format(new Date(closesAt))} ` +
      "(hora de Lima)" +
      (runUrl ? `, cancelando [esta ejecución](${runUrl}).` : "."),
    "",
    `Borradores en ${platform}:`,
    "",
    ...drafts.map(({ network, reference }) => `- ${network}: \`${reference}\``),
  ].join("\n");

export const resultSummary = ({
  platform,
  skipped,
  posts,
  unresolved,
}: BroadcastResult): string =>
  [
    "## Resultado",
    "",
    ...skipped.map(
      (network) => `- ${network}: ya difundida antes, no se volvió a difundir`,
    ),
    ...posts.map(({ network, status }) => `- ${network}: ${status}`),
    ...unresolved.map(({ network, bufferId, state, platformStatus }) =>
      state === "agendado"
        ? `- ${network}: sin confirmar, sigue en ${platform} como ` +
          `\`${platformStatus}\` (\`${bufferId}\`)`
        : `- ${network}: ${platform} da un estado desconocido ` +
          `(\`${platformStatus}\`), hay que revisarlo a mano (\`${bufferId}\`)`,
    ),
  ].join("\n");
