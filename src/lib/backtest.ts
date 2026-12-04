// Pure backtest engine: SMA crossover with position sizing, stop loss,
// take profit, drawdown kill-switch and per-trade fees.
export type StrategyConfig = {
  fast: number; slow: number;
  maxPosPct: number; stopLossPct: number; takeProfitPct: number; maxDrawdownPct: number;
  feePct: number;
};
export const DEFAULT_CONFIG: StrategyConfig = {
  fast: 20, slow: 60, maxPosPct: 0.2, stopLossPct: 0.006, takeProfitPct: 0.01, maxDrawdownPct: 0.05, feePct: 0.001,
};
export type BtTrade = { i: number; ts: number; side: "BUY" | "SELL"; price: number; qty: number; pnl?: number; reason: string };
export type BtResult = {
  equity: number[]; trades: BtTrade[]; totalReturn: number; buyHold: number; maxDrawdown: number;
  winRate: number; sharpe: number; halted: boolean; finalEquity: number;
};

export function runBacktest(closes: number[], times: number[], cfg: StrategyConfig, start = 100_000): BtResult {
  let cash = start, qty = 0, entry = 0, peak = start, maxDd = 0, halted = false;
  const equity: number[] = [], trades: BtTrade[] = [];
  const sell = (i: number, price: number, reason: string) => {
    const gross = qty * price, fee = gross * cfg.feePct;
    cash += gross - fee;
    const pnl = (price - entry) * qty - fee - entry * qty * cfg.feePct;
    trades.push({ i, ts: times[i] ?? 0, side: "SELL", price, qty, pnl, reason });
    qty = 0;
  };
  for (let i = 0; i < closes.length; i++) {
    const px = closes[i]!;
    const before = trades.length;
    if (qty > 0) {
      const r = px / entry - 1;
      if (r <= -cfg.stopLossPct) sell(i, px, "Stop loss");
      else if (r >= cfg.takeProfitPct) sell(i, px, "Take profit");
    }
    if (!halted && i >= cfg.slow) {
      const avg = (n: number) => { let s = 0; for (let k = i - n + 1; k <= i; k++) s += closes[k]!; return s / n; };
      const f = avg(cfg.fast), s = avg(cfg.slow);
      if (f > s && qty === 0 && trades.length === before) {
        const eq = cash;
        const spend = eq * cfg.maxPosPct;
        qty = (spend * (1 - cfg.feePct)) / px; cash -= spend; entry = px;
        trades.push({ i, ts: times[i] ?? 0, side: "BUY", price: px, qty, reason: "SMA cross ↑" });
      } else if (f < s && qty > 0) sell(i, px, "SMA cross ↓");
    }
    const eq = cash + qty * px;
    peak = Math.max(peak, eq);
    const dd = 1 - eq / peak;
    maxDd = Math.max(maxDd, dd);
    if (!halted && dd >= cfg.maxDrawdownPct) { halted = true; if (qty > 0) sell(i, px, "Drawdown kill-switch"); }
    equity.push(cash + qty * px);
  }
  const rets = equity.slice(1).map((v, i) => v / equity[i]! - 1);
  const mean = rets.reduce((a, b) => a + b, 0) / (rets.length || 1);
  const sd = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length || 1));
  const closed = trades.filter((t) => t.pnl !== undefined);
  const finalEquity = equity[equity.length - 1] ?? start;
  return {
    equity, trades, halted, finalEquity,
    totalReturn: finalEquity / start - 1,
    buyHold: closes.length ? closes[closes.length - 1]! / closes[0]! - 1 : 0,
    maxDrawdown: maxDd,
    winRate: closed.length ? closed.filter((t) => (t.pnl ?? 0) > 0).length / closed.length : 0,
    sharpe: sd ? (mean / sd) * Math.sqrt(rets.length) : 0,
  };
}

const GRAN: Record<string, number> = { "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "4h": 14400 };

async function binance(host: string, sym: string, interval: string, limit: number) {
  const r = await fetch(`${host}/api/v3/klines?symbol=${sym}USDT&interval=${interval}&limit=${limit}`);
  if (!r.ok) throw new Error(String(r.status));
  const rows = (await r.json()) as [number, string, string, string, string][];
  return { times: rows.map((x) => x[0]), closes: rows.map((x) => +x[4]), source: host.includes("vision") ? "Binance" : "Binance" };
}

// Coinbase returns max 300 candles per call, newest first; page back to reach `limit`.
async function coinbase(sym: string, interval: string, limit: number) {
  const g = GRAN[interval]!; const g2 = interval === "4h" ? 21600 : g;
  const out: [number, number][] = [];
  let end = Math.floor(Date.now() / 1000);
  while (out.length < limit) {
    const start = end - g2 * 300;
    const r = await fetch(`https://api.exchange.coinbase.com/products/${sym}-USD/candles?granularity=${g2}&start=${new Date(start * 1000).toISOString()}&end=${new Date(end * 1000).toISOString()}`);
    if (!r.ok) throw new Error(String(r.status));
    const rows = (await r.json()) as [number, number, number, number, number][];
    if (!rows.length) break;
    rows.forEach((x) => out.push([x[0] * 1000, x[4]]));
    end = start;
  }
  out.sort((a, b) => a[0] - b[0]);
  const rows = out.slice(-limit);
  return { times: rows.map((x) => x[0]), closes: rows.map((x) => x[1]), source: "Coinbase" };
}

/** Load candles, falling back across providers (Binance is blocked in some regions). */
export async function fetchHistory(sym: string, interval: string, limit = 1000) {
  const tries = [
    () => binance("https://api.binance.com", sym, interval, limit),
    () => binance("https://data-api.binance.vision", sym, interval, limit),
    () => coinbase(sym, interval, limit),
  ];
  for (const t of tries) {
    try { const d = await t(); if (d.closes.length > 0) return d; } catch { /* try next */ }
  }
  throw new Error("Couldn't load price history from any exchange. Check your connection and try again.");
}
