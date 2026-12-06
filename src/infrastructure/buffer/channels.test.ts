import { describe, expect, it } from "vitest";
import type { BufferChannel } from "./account.ts";
import { networkChannels } from "./channels.ts";

const channel = (
  id: string,
  service: string,
  state: { isDisconnected?: boolean; isLocked?: boolean } = {},
): BufferChannel => ({
  id,
  service,
  isDisconnected: state.isDisconnected ?? false,
  isLocked: state.isLocked ?? false,
});

describe("networkChannels", () => {
  it("da una entrada por red, en orden fijo, con el canal de cada una", () => {
    expect(
      networkChannels([
        channel("i-1", "instagram"),
        channel("t-1", "twitter"),
        channel("f-1", "facebook"),
      ]),
    ).toEqual([
      { network: "x", state: "ready", channelId: "t-1" },
      { network: "facebook", state: "ready", channelId: "f-1" },
      { network: "instagram", state: "ready", channelId: "i-1" },
    ]);
  });

  it("si una red tiene varios canales, usa el primero listo", () => {
    const [x] = networkChannels([
      channel("t-1", "twitter", { isDisconnected: true }),
      channel("t-2", "twitter"),
      channel("t-3", "twitter"),
    ]);

    expect(x).toEqual({ network: "x", state: "ready", channelId: "t-2" });
  });

  it("si ningún canal de la red está listo, da el estado del primero", () => {
    const [x, facebook] = networkChannels([
      channel("t-1", "twitter", { isLocked: true }),
      channel("t-2", "twitter", { isDisconnected: true }),
      channel("f-1", "facebook", { isDisconnected: true, isLocked: true }),
    ]);

    expect(x).toEqual({ network: "x", state: "locked" });
    expect(facebook).toEqual({ network: "facebook", state: "disconnected" });
  });

  it("ignora los servicios que la difusión no usa", () => {
    expect(networkChannels([channel("l-1", "linkedin")])).toEqual([
      { network: "x", state: "missing" },
      { network: "facebook", state: "missing" },
      { network: "instagram", state: "missing" },
    ]);
  });
});
