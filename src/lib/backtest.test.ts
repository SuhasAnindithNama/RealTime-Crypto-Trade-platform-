import { describe, it, expect } from "vitest";
import { runBacktest, DEFAULT_CONFIG } from "./backtest";

const cfg = { ...DEFAULT_CONFIG, fast: 2, slow: 4, feePct: 0, maxDrawdownPct: 0.5 };
const t = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("backtest risk rules", () => {
  it("sizes a position at maxPosPct of equity", () => {
    const c = [100, 100, 100, 100, 101, 101.2];
    const r = runBacktest(c, t(c.length), cfg);
    const buy = r.trades.find((x) => x.side === "BUY")!;
    expect(buy.qty * buy.price).toBeCloseTo(20_000);
  });
  it("exits on stop loss at 0.6% loss", () => {
    const c = [100, 100, 100, 100, 101, 100.3];
    const r = runBacktest(c, t(c.length), cfg);
    expect(r.trades.at(-1)?.reason).toBe("Stop loss");
  });
  it("exits on take profit at 1% gain", () => {
    const c = [100, 100, 100, 100, 101, 102.1];
    const r = runBacktest(c, t(c.length), cfg);
    expect(r.trades.at(-1)?.reason).toBe("Take profit");
  });
});
