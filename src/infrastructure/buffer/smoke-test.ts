// Smoke test de Buffer (ADR 0004): con la llave del environment `buffer` y un
// cliente que solo lee, comprueba que la llave responde y que cada red tiene
// su canal listo para publicar.

import type { ReadOnlyBufferClient } from "./client-contract.ts";
import { networkChannels, type NetworkChannel } from "./channels.ts";

type ChannelCheck = Omit<NetworkChannel, "channelId">;

export const checkChannels = async ({
  client,
  organizationId,
}: {
  readonly client: ReadOnlyBufferClient;
  readonly organizationId: string;
}): Promise<readonly ChannelCheck[]> =>
  networkChannels(await client.listChannels(organizationId)).map(
    ({ network, state }) => ({ network, state }),
  );

const DESCRIPTION: Readonly<Record<ChannelCheck["state"], string>> = {
  ready: "listo",
  disconnected: "desconectado, hay que reconectarlo en Buffer",
  locked: "bloqueado, revisar el plan o los permisos en Buffer",
  missing: "sin canal, hay que conectarlo en Buffer",
};

export const smokeTestSummary = (checks: readonly ChannelCheck[]): string =>
  [
    "## Smoke test de Buffer",
    "",
    "La llave responde. Canales de la organización:",
    "",
    ...checks.map(
      ({ network, state }) => `- ${network}: ${DESCRIPTION[state]}`,
    ),
  ].join("\n");
