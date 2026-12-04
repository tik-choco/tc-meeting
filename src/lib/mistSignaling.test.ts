import { expect, it } from "vitest";
import { mistSignalingConfig } from "./mistSignaling";

it("uses local-first Nostr signaling", () => {
  expect(mistSignalingConfig().signaling.mode).toBe("nostr_auto");
});
