import { describe, it, expect } from "vitest";
import { isTriggered } from "./alerts";

describe("price alert rule", () => {
  it("ABOVE fires when price reaches the target", () => {
    expect(isTriggered("ABOVE", 100, 100)).toBe(true);
    expect(isTriggered("ABOVE", 100, 99.99)).toBe(false);
  });
  it("BELOW fires when price drops to the target", () => {
    expect(isTriggered("BELOW", 50, 50)).toBe(true);
    expect(isTriggered("BELOW", 50, 50.01)).toBe(false);
  });
  it("never fires without a real price", () => {
    expect(isTriggered("BELOW", 50, 0)).toBe(false);
  });
});
