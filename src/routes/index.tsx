import { createFileRoute } from "@tanstack/react-router";
import { useEngine, SYMBOLS, START_CASH, type Snapshot } from "@/lib/engine";
import { Link } from "@tanstack/react-router";
import { Spark, Panel, Stat, usd } from "@/components/kit";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Quantflow — Real-time Crypto Trading Engine" },
      { name: "description", content: "Live multi-exchange crypto market data, automated strategies, risk controls and system health." },
      { property: "og:title", content: "Quantflow — Real-time Crypto Trading Engine" },
      { property: "og:description", content: "Live multi-exchange crypto data with automated trading and risk management." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const { snap, toggle, flatten, reset } = useEngine();
  const RISK = snap.cfg;
  const eq = snap.equity[snap.equity.length - 1] ?? START_CASH;
  const pnl = eq - START_CASH;
  const dd = (1 - eq / snap.peak) * 100;
  return (
    <main className="min-h-screen p-4 md:p-6 space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Live dashboard</h1>
          <p className="text-sm text-muted-foreground">{snap.strategyOn ? "Automated paper trading is on" : <>Auto-trading is off — <Link to="/backtest" className="text-primary underline">backtest a strategy</Link> to enable it</>}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={toggle} className="btn">{snap.strategyOn ? "Pause auto-trading" : "Start auto-trading"}</button>
          <button onClick={flatten} className="btn">Close all</button>
          {snap.halted && <button onClick={reset} className="btn btn-danger">Reset kill-switch</button>}
        </div>
      </header>

      <div className="grid gap-4 md:grid-cols-5 panel p-4">
        <Stat k="Equity" v={`$${usd(eq)}`} />
        <Stat k="P&L" v={`${pnl >= 0 ? "+" : ""}$${usd(pnl)}`} tone={pnl >= 0 ? "up" : "down"} />
        <Stat k="Drawdown" v={`${usd(dd)}%`} tone={dd > 2 ? "down" : undefined} />
        <Stat k="Win rate" v={`${usd(snap.winRate * 100, 0)}%`} />
        <Stat k="Status" v={snap.halted ? "HALTED" : snap.strategyOn ? "TRADING" : "PAUSED"} tone={snap.halted ? "down" : snap.strategyOn ? "up" : undefined} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {SYMBOLS.map((s) => <Market key={s} sym={s} snap={snap} />)}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Portfolio equity" className="lg:col-span-2" right={<span className="font-mono text-xs text-muted-foreground">1s · last 5m</span>}>
          <Spark data={snap.equity} h={160} tone={pnl >= 0 ? "up" : "down"} />
          <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4 text-sm">
            <div className="chip">Cash <b className="font-mono">${usd(snap.cash)}</b></div>
            {SYMBOLS.map((s) => {
              const p = snap.positions[s];
              const px = snap.prices[s]?.binance ?? 0;
              const u = p ? (px - p.entry) * p.qty : 0;
              return (
                <div key={s} className="chip">
                  {s} {p ? <b className={`font-mono ${u >= 0 ? "text-up" : "text-down"}`}>{u >= 0 ? "+" : ""}{usd(u)}</b> : <span className="text-muted-foreground">flat</span>}
                </div>
              );
            })}
          </div>
        </Panel>

        <Panel title="System health" right={<span className="dot" data-on={snap.eps > 0} />}>
          <div className="grid grid-cols-2 gap-4">
            <Stat k="Events / sec" v={String(snap.eps)} />
            <Stat k="Avg latency" v={`${usd(snap.latency, 0)} ms`} />
            <Stat k="Total events" v={snap.total.toLocaleString()} />
            <Stat k="Uptime" v={`${Math.floor(snap.uptime / 60)}m ${Math.floor(snap.uptime % 60)}s`} />
          </div>
          <div className="mt-4"><Spark data={snap.epsHist} h={50} /></div>
          <div className="mt-4 space-y-2">
            {(["binance", "coinbase"] as const).map((ex) => {
              const c = snap.conns[ex];
              return (
                <div key={ex} className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2 capitalize"><span className="dot" data-on={c.status === "open"} />{ex}</span>
                  <span className="font-mono text-xs text-muted-foreground">{c.status} · {c.events.toLocaleString()} ev · {c.reconnects} retries</span>
                </div>
              );
            })}
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Trade log" className="lg:col-span-2" right={<span className="font-mono text-xs text-muted-foreground">{snap.trades.length} fills</span>}>
          <div className="max-h-72 overflow-auto">
            <table className="w-full font-mono text-xs">
              <thead className="text-muted-foreground"><tr className="text-left"><th className="py-1">Time</th><th>Pair</th><th>Side</th><th className="text-right">Qty</th><th className="text-right">Price</th><th className="text-right">P&L</th><th className="pl-4">Reason</th></tr></thead>
              <tbody>
                {snap.trades.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-muted-foreground">No trades yet — place one on the Trade page or start auto-trading</td></tr>}
                {snap.trades.map((t) => (
                  <tr key={t.id} className="border-t border-border">
                    <td className="py-1">{new Date(t.ts).toLocaleTimeString()}</td>
                    <td>{t.sym}/USD</td>
                    <td className={t.side === "BUY" ? "text-up" : "text-down"}>{t.side}</td>
                    <td className="text-right">{t.qty.toFixed(4)}</td>
                    <td className="text-right">{usd(t.price)}</td>
                    <td className={`text-right ${t.pnl === undefined ? "" : t.pnl >= 0 ? "text-up" : "text-down"}`}>{t.pnl === undefined ? "—" : usd(t.pnl)}</td>
                    <td className="pl-4 text-muted-foreground">{t.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="Risk controls">
          <ul className="space-y-2 text-sm">
            {[
              ["Strategy", `SMA ${RISK.fast}/${RISK.slow} crossover`],
              ["Max position", `${RISK.maxPosPct * 100}% of equity`],
              ["Stop loss", `${RISK.stopLossPct * 100}%`],
              ["Take profit", `${RISK.takeProfitPct * 100}%`],
              ["Drawdown kill-switch", `${RISK.maxDrawdownPct * 100}%`],
            ].map(([k, v]) => (
              <li key={k} className="flex justify-between border-b border-border pb-2"><span className="text-muted-foreground">{k}</span><span className="font-mono">{v}</span></li>
            ))}
          </ul>
        </Panel>
      </div>
    </main>
  );
}

function Market({ sym, snap }: { sym: string; snap: Snapshot }) {
  const p = snap.prices[sym] ?? { hist: [] as number[] } as Snapshot["prices"][string];
  const px = p.binance ?? p.coinbase;
  const up = p.prev === undefined || (px ?? 0) >= p.prev;
  const spread = p.binance && p.coinbase ? ((p.coinbase - p.binance) / p.binance) * 10000 : null;
  const first = p.hist[0], chg = first && px ? (px / first - 1) * 100 : 0;
  return (
    <Panel title={`${sym} / USD`} right={snap.positions[sym] ? <span className="chip text-up">LONG</span> : null}>
      <div className="flex items-baseline justify-between">
        <span className={`font-mono text-2xl ${up ? "text-up" : "text-down"}`}>{px ? usd(px) : "—"}</span>
        <span className={`font-mono text-xs ${chg >= 0 ? "text-up" : "text-down"}`}>{chg >= 0 ? "+" : ""}{chg.toFixed(3)}%</span>
      </div>
      <div className="mt-2"><Spark data={p.hist} h={60} tone={chg >= 0 ? "up" : "down"} /></div>
      <div className="mt-2 flex justify-between font-mono text-xs text-muted-foreground">
        <span>BIN {p.binance ? usd(p.binance) : "—"}</span>
        <span>CB {p.coinbase ? usd(p.coinbase) : "—"}</span>
        <span>Δ {spread === null ? "—" : `${spread.toFixed(1)}bp`}</span>
      </div>
    </Panel>
  );
}
