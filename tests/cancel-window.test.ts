import { describe, expect, it } from "vitest";
import {
  CancelWindowError,
  parseCancelWindowSeconds,
} from "../src/domain/broadcast/cancel-window.ts";

describe("parseCancelWindowSeconds", () => {
  it.each([[undefined], [""], ["   "]])(
    "dura 60 segundos si la variable vale %j",
    (raw) => {
      expect(parseCancelWindowSeconds(raw)).toBe(60);
    },
  );

  it.each([
    ["10", 10],
    ["90", 90],
    ["3600", 3600],
  ])("acepta %s segundos", (raw, seconds) => {
    expect(parseCancelWindowSeconds(raw)).toBe(seconds);
  });

  it.each([
    ["9"],
    ["3601"],
    ["0"],
    ["-60"],
    ["60.5"],
    ["sesenta"],
    ["1e2"],
    ["0x20"],
  ])("rechaza %j", (raw) => {
    expect(() => parseCancelWindowSeconds(raw)).toThrow(CancelWindowError);
  });

  it("dice qué valor rechazó y cuál es el rango", () => {
    expect(() => parseCancelWindowSeconds("5")).toThrow(
      'BROADCAST_CANCEL_WINDOW_SECONDS must be an integer between 10 and 3600, got "5"',
    );
  });
});
