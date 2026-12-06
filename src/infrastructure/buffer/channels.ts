// Qué canal de Buffer corresponde a cada red y en qué estado está. Lo usan el
// adaptador de la difusión y el smoke test.

import type { Network } from "../../domain/proposal/proposal.ts";
import type { BufferChannel } from "./account.ts";
import type { Service } from "./draft.ts";

export const SERVICE_OF: ReadonlyMap<Network, Service> = new Map([
  ["x", "twitter"],
  ["facebook", "facebook"],
  ["instagram", "instagram"],
]);

type ChannelState = "ready" | "disconnected" | "locked" | "missing";

export type NetworkChannel = {
  readonly network: Network;
  readonly state: ChannelState;
  // Solo si está listo para publicar.
  readonly channelId?: string;
};

const stateOf = (channel: BufferChannel): ChannelState => {
  if (channel.isDisconnected) return "disconnected";
  if (channel.isLocked) return "locked";
  return "ready";
};

// Una entrada por red, en el orden de SERVICE_OF. Si una red tiene más de un
// canal, vale el primero listo; si ninguno lo está, el estado del primero.
export const networkChannels = (
  channels: readonly BufferChannel[],
): readonly NetworkChannel[] =>
  [...SERVICE_OF].map(([network, service]) => {
    const own = channels.filter((channel) => channel.service === service);
    const ready = own.find((channel) => stateOf(channel) === "ready");
    if (ready) return { network, state: "ready", channelId: ready.id };
    const [first] = own;
    return { network, state: first ? stateOf(first) : "missing" };
  });
