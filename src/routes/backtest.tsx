import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { runBacktest, fetchHistory, DEFAULT_CONFIG, type StrategyConfig, type BtResult } from "@/lib/backtest";
import { controls, SYMBOLS } from "@/lib/engine";
import { Panel, Stat, Spark, usd } from "@/components/kit";

export const Route = createFileRoute("/backtest")({
  head: () => ({
    meta: [
      { title: "Backtest — TRadeEAsy" },
      { name: "description", content: "Test a trading strategy and risk limits on historical crypto prices before going live." },
      { property: "og:title", content: "Backtest — TRadeEAsy" },
      { property: "og:description", content: "Simulate strategies on historical crypto data." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Backtest,
});

const INTERVALS = [["1m", "1 min · ~17h"], ["5m", "5 min · ~3.5d"], ["15m", "15 min · ~10d"], ["1h", "1 hour · ~42d"], ["4h", "4 hour · ~5.5mo"]] as const;
const FIELDS: { k: keyof StrategyConfig; label: string; pct?: boolean; step: number }[] = [
  { k: "fast", label: "Fast average (periods)", step: 1 },
  { k: "slow", label: "Slow average (periods)", step: 1 },
  { k: "maxPosPct", label: "Max position size", pct: true, step: 1 },
  { k: "stopLossPct", label: "Stop loss", pct: true, step: 0.1 },
  { k: "takeProfitPct", label: "Take profit", pct: true, step: 0.1 },
  { k: "maxDrawdownPct", label: "Drawdown kill-switch", pct: true, step: 0.5 },
  { k: "feePct", label: "Fee per trade", pct: true, step: 0.01 },
];
const pct = (n: number) => `${n >= 0 ? "+" : ""}${(n * 100).toFixed(2)}%`;

function Backtest() {
  const nav = useNavigate();
  const [sym, setSym] = useState("BTC");
  const [interval, setIntv] = useState("15m");
  const [cfg, setCfg] = useState<StrategyConfig>(DEFAULT_CONFIG);
  const [res, setRes] = useState<(BtResult & { sym: string; interval: string; source: string; bars: number }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const run = async () => {
    setBusy(true); setErr("");
    try {
      if (cfg.fast >= cfg.slow) throw new Error("Fast average must be shorter than slow average");
      const h = await fetchHistory(sym, interval);
      if (h.closes.length <= cfg.slow) throw new Error("Not enough price history for these settings");
      setRes({ ...runBacktest(h.closes, h.times, cfg), sym, interval, source: h.source, bars: h.closes.length });
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  return (
    <main className="min-h-screen p-4 md:p-6 space-y-4">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Backtest</h1>
        <p className="text-sm text-muted-foreground">Try a strategy on the last 1,000 real price candles, then switch it on for live demo trading.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Strategy setup">
          <div className="label mb-2">Market</div>
          <div className="grid grid-cols-3 gap-2">
            {SYMBOLS.map((s) => <button key={s} className="seg seg-outline" data-active={sym === s} onClick={() => setSym(s)}>{s}</button>)}
          </div>
          <div className="label mb-2 mt-4">Candle size</div>
          <select value={interval} onChange={(e) => setIntv(e.target.value)} className="field w-full">
            {INTERVALS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <div className="mt-4 space-y-3">
            {FIELDS.map((f) => (
              <label key={f.k} className="flex items-center justify-between gap-3 text-sm">
                <span className="text-muted-foreground">{f.label}</span>
                <span className="flex items-center gap-1">
                  <input type="number" step={f.step} className="field w-24 text-right"
                    value={f.pct ? +(cfg[f.k] * 100).toFixed(4) : cfg[f.k]}
                    onChange={(e) => setCfg({ ...cfg, [f.k]: f.pct ? +e.target.value / 100 : Math.max(1, Math.round(+e.target.value)) })} />
                  <span className="w-3 text-xs text-muted-foreground">{f.pct ? "%" : ""}</span>
                </span>
              </label>
            ))}
          </div>
          <button onClick={run} disabled={busy} className="btn-order mt-5 w-full" data-side="BUY">{busy ? "Running…" : "Run backtest"}</button>
          {err && <p className="mt-2 text-xs text-down">{err}</p>}
        </Panel>

        <div className="space-y-4 lg:col-span-2">
          {!res ? (
            <div className="panel flex h-full min-h-80 items-center justify-center p-8 text-center text-sm text-muted-foreground">
              Set up your strategy and press <b className="mx-1 text-foreground">Run backtest</b> to see how it would have performed.
            </div>
          ) : (
            <>
              <div className="grid gap-4 md:grid-cols-3 panel p-4">
                <Stat k="Strategy return" v={pct(res.totalReturn)} tone={res.totalReturn >= 0 ? "up" : "down"} />
                <Stat k="Buy & hold" v={pct(res.buyHold)} tone={res.buyHold >= 0 ? "up" : "down"} />
                <Stat k="Final value" v={`$${usd(res.finalEquity)}`} />
                <Stat k="Max drawdown" v={`${(res.maxDrawdown * 100).toFixed(2)}%`} tone={res.maxDrawdown > cfg.maxDrawdownPct * 0.8 ? "down" : undefined} />
                <Stat k="Win rate" v={`${(res.winRate * 100).toFixed(0)}% of ${res.trades.filter((t) => t.pnl !== undefined).length}`} />
                <Stat k="Sharpe" v={res.sharpe.toFixed(2)} />
              </div>
              <Panel title={`Equity curve · ${res.sym} ${res.interval} · ${res.bars} candles from ${res.source}`} right={res.halted ? <span className="chip text-down">Kill-switch hit</span> : null}>
                <Spark data={res.equity} h={180} tone={res.totalReturn >= 0 ? "up" : "down"} />
              </Panel>
              <Panel title="Simulated trades" right={
                <button className="btn" onClick={() => { controls.enableWith(cfg); nav({ to: "/" }); }}>Use these settings for live demo trading →</button>
              }>
                <div className="max-h-72 overflow-auto">
                  <table className="w-full font-mono text-xs">
                    <thead className="text-muted-foreground"><tr className="text-left"><th className="py-1">Time</th><th>Side</th><th className="text-right">Price</th><th className="text-right">Qty</th><th className="text-right">P&L</th><th className="pl-4">Reason</th></tr></thead>
                    <tbody>
                      {res.trades.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-muted-foreground">No trades triggered</td></tr>}
                      {[...res.trades].reverse().map((t, i) => (
                        <tr key={i} className="border-t border-border">
                          <td className="py-1">{new Date(t.ts).toLocaleString()}</td>
                          <td className={t.side === "BUY" ? "text-up" : "text-down"}>{t.side}</td>
                          <td className="text-right">{usd(t.price)}</td><td className="text-right">{t.qty.toFixed(5)}</td>
                          <td className={`text-right ${t.pnl === undefined ? "" : t.pnl >= 0 ? "text-up" : "text-down"}`}>{t.pnl === undefined ? "—" : usd(t.pnl)}</td>
                          <td className="pl-4 text-muted-foreground">{t.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
