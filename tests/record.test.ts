import { describe, expect, it } from "vitest";
import {
  broadcastNetworks,
  type RecordedPost,
} from "../src/domain/broadcast/record.ts";

const entry = (
  network: RecordedPost["network"],
  status: RecordedPost["status"],
): RecordedPost => ({
  network,
  bufferId: `id-${network}-${status}`,
  status,
  scheduledAt: "2026-12-05T15:03:00.000Z",
  publishedAt: status === "difundido" ? "2026-12-05T15:03:09.000Z" : null,
  text: "Texto",
  url: "https://mistorias.pe/historias/h/",
});

describe("broadcastNetworks", () => {
  it("da las redes con una entrada difundida", () => {
    expect(
      broadcastNetworks([
        entry("instagram", "difundido"),
        entry("x", "difundido"),
      ]),
    ).toEqual(["instagram", "x"]);
  });

  it("no cuenta una red que solo falló: se puede volver a intentar", () => {
    expect(broadcastNetworks([entry("x", "fallido")])).toEqual([]);
  });

  it("cuenta la red una sola vez si falló y luego salió", () => {
    expect(
      broadcastNetworks([
        entry("x", "fallido"),
        entry("x", "difundido"),
        entry("x", "difundido"),
      ]),
    ).toEqual(["x"]);
  });
});
