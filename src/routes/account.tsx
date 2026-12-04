import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useEngine, placeOrder, SYMBOLS, START_CASH, ltp } from "@/lib/engine";
import { Panel, Stat, Spark, usd } from "@/components/kit";
import { useSession } from "@/hooks/use-session";

export const Route = createFileRoute("/account")({
  head: () => ({
    meta: [
      { title: "Demo Account — Quantflow" },
      { name: "description", content: "Your demo trading account: funds, holdings, P&L and order ticket." },
      { property: "og:title", content: "Demo Account — Quantflow" },
      { property: "og:description", content: "Buy and sell crypto with virtual money and track your P&L." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Account,
});

const pct = (n: number) => `${n >= 0 ? "+" : ""}${(n * 100).toFixed(2)}%`;
const tone = (n: number) => (n >= 0 ? "up" : "down") as "up" | "down";

function Account() {
  const { snap, resetAccount } = useEngine();
  const { user } = useSession();
  const [sym, setSym] = useState<string>("BTC");
  const [side, setSide] = useState<"BUY" | "SELL">("BUY");
  const [mode, setMode] = useState<"USD" | "QTY">("USD");
  const [amt, setAmt] = useState("1000");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const holdings = Object.entries(snap.positions).map(([k, p]) => {
    const px = snap.prices[k]?.binance ?? snap.prices[k]?.coinbase ?? p.entry;
    const invested = p.qty * p.entry, current = p.qty * px;
    const day = snap.prices[k]?.open ? (px - (snap.prices[k]!.open ?? px)) * p.qty : 0;
    return { k, p, px, invested, current, pnl: current - invested, day };
  });
  const invested = holdings.reduce((a, h) => a + h.invested, 0);
  const current = holdings.reduce((a, h) => a + h.current, 0);
  const unreal = current - invested;
  const equity = snap.cash + current;
  const total = equity - START_CASH;
  const today = new Date().toDateString();
  const dayPnl = holdings.reduce((a, h) => a + h.day, 0) + snap.trades.filter((t) => t.pnl !== undefined && new Date(t.ts).toDateString() === today).reduce((a, t) => a + (t.pnl ?? 0), 0);

  const px = snap.prices[sym]?.binance ?? snap.prices[sym]?.coinbase ?? 0;
  const n = parseFloat(amt) || 0;
  const qty = mode === "USD" ? (px ? n / px : 0) : n;
  const value = qty * px;
  const held = snap.positions[sym]?.qty ?? 0;

  const submit = () => {
    const err = placeOrder(sym, side, qty);
    setMsg(err ? { ok: false, text: err } : { ok: true, text: `${side === "BUY" ? "Bought" : "Sold"} ${qty.toFixed(6)} ${sym} @ $${usd(ltp(sym))}` });
  };

  return (
    <main className="min-h-screen p-4 md:p-6 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Demo account</h1>
          <p className="text-sm text-muted-foreground">Virtual money · saved automatically{user ? " to your account" : " in this browser — sign in to keep it everywhere"} · prices update live</p>
        </div>
        <button className="btn" onClick={() => { if (confirm("Reset the demo account to the opening balance? This clears holdings and history.")) resetAccount(); }}>Reset account</button>
      </div>

      <div className="grid gap-4 md:grid-cols-5 panel p-4">
        <Stat k="Account value" v={`$${usd(equity)}`} />
        <Stat k="Total P&L" v={`${total >= 0 ? "+" : ""}$${usd(total)}`} tone={tone(total)} />
        <Stat k="Today's P&L" v={`${dayPnl >= 0 ? "+" : ""}$${usd(dayPnl)}`} tone={tone(dayPnl)} />
        <Stat k="Realized P&L" v={`${snap.realized >= 0 ? "+" : ""}$${usd(snap.realized)}`} tone={tone(snap.realized)} />
        <Stat k="Unrealized P&L" v={`${unreal >= 0 ? "+" : ""}$${usd(unreal)}`} tone={tone(unreal)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Place order">
          <div className="grid grid-cols-2 gap-1 rounded-md bg-secondary p-1">
            {(["BUY", "SELL"] as const).map((s) => (
              <button key={s} onClick={() => setSide(s)} className="seg" data-active={side === s} data-side={s}>{s}</button>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            {SYMBOLS.map((s) => (
              <button key={s} onClick={() => setSym(s)} className="seg seg-outline" data-active={sym === s}>{s}</button>
            ))}
          </div>
          <div className="mt-4 flex justify-between text-sm"><span className="text-muted-foreground">Market price</span><span className="font-mono">${px ? usd(px) : "—"}</span></div>
          <div className="mt-1 flex justify-between text-sm"><span className="text-muted-foreground">You hold</span><span className="font-mono">{held.toFixed(6)} {sym}</span></div>
          <div className="mt-4 flex gap-2">
            <input value={amt} onChange={(e) => setAmt(e.target.value)} inputMode="decimal" className="field flex-1" aria-label="Amount" />
            <button onClick={() => setMode(mode === "USD" ? "QTY" : "USD")} className="btn w-20">{mode === "USD" ? "USD" : sym}</button>
          </div>
          <div className="mt-2 flex gap-2">
            {side === "BUY"
              ? [0.1, 0.25, 0.5].map((f) => <button key={f} className="chip" onClick={() => { setMode("USD"); setAmt((snap.cash * f / (1 + snap.cfg.feePct)).toFixed(2)); }}>{f * 100}% funds</button>)
              : [0.5, 1].map((f) => <button key={f} className="chip" onClick={() => { setMode("QTY"); setAmt(String(held * f)); }}>{f * 100}% holding</button>)}
          </div>
          <div className="mt-4 space-y-1 font-mono text-xs text-muted-foreground">
            <div className="flex justify-between"><span>Quantity</span><span>{qty.toFixed(6)} {sym}</span></div>
            <div className="flex justify-between"><span>Order value</span><span>${usd(value)}</span></div>
            <div className="flex justify-between"><span>Fee ({(snap.cfg.feePct * 100).toFixed(2)}%)</span><span>${usd(value * snap.cfg.feePct)}</span></div>
          </div>
          <button onClick={submit} className={`btn-order mt-4 w-full`} data-side={side}>{side} {sym}</button>
          {msg && <p className={`mt-2 text-xs ${msg.ok ? "text-up" : "text-down"}`}>{msg.text}</p>}
        </Panel>

        <Panel title="Holdings" className="lg:col-span-2" right={<span className="font-mono text-xs text-muted-foreground">{holdings.length} positions</span>}>
          <div className="overflow-auto">
            <table className="w-full font-mono text-xs">
              <thead className="text-muted-foreground"><tr className="text-left"><th className="py-1">Asset</th><th className="text-right">Qty</th><th className="text-right">Avg cost</th><th className="text-right">LTP</th><th className="text-right">Invested</th><th className="text-right">Current</th><th className="text-right">P&L</th><th></th></tr></thead>
              <tbody>
                {holdings.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-muted-foreground">No holdings yet. Place your first order.</td></tr>}
                {holdings.map((h) => (
                  <tr key={h.k} className="border-t border-border">
                    <td className="py-2 font-semibold">{h.k}</td>
                    <td className="text-right">{h.p.qty.toFixed(6)}</td>
                    <td className="text-right">{usd(h.p.entry)}</td>
                    <td className="text-right">{usd(h.px)}</td>
                    <td className="text-right">{usd(h.invested)}</td>
                    <td className="text-right">{usd(h.current)}</td>
                    <td className={`text-right text-${tone(h.pnl)}`}>{usd(h.pnl)}<br /><span className="opacity-70">{pct(h.pnl / h.invested)}</span></td>
                    <td className="pl-3 text-right"><button className="chip" onClick={() => placeOrder(h.k, "SELL", h.p.qty, "Exit position")}>Exit</button></td>
                  </tr>
                ))}
              </tbody>
              {holdings.length > 0 && (
                <tfoot><tr className="border-t border-border font-semibold"><td className="py-2">Total</td><td colSpan={3}></td><td className="text-right">{usd(invested)}</td><td className="text-right">{usd(current)}</td><td className={`text-right text-${tone(unreal)}`}>{usd(unreal)}</td><td></td></tr></tfoot>
              )}
            </table>
          </div>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            <div className="panel p-3"><div className="label">Available funds</div><div className="mt-1 font-mono text-lg">${usd(snap.cash)}</div></div>
            <div className="panel p-3"><div className="label">Invested</div><div className="mt-1 font-mono text-lg">${usd(invested)}</div></div>
            <div className="panel p-3"><div className="label">Opening balance</div><div className="mt-1 font-mono text-lg">${usd(START_CASH)}</div></div>
          </div>
          <div className="mt-4"><div className="label mb-2">Account value</div><Spark data={snap.equity} h={80} tone={tone(total)} /></div>
        </Panel>
      </div>

      <Panel title="Order book (your orders)" right={<span className="font-mono text-xs text-muted-foreground">{snap.trades.length} executed</span>}>
        <div className="max-h-80 overflow-auto">
          <table className="w-full font-mono text-xs">
            <thead className="text-muted-foreground"><tr className="text-left"><th className="py-1">Time</th><th>Asset</th><th>Side</th><th>Type</th><th className="text-right">Qty</th><th className="text-right">Price</th><th className="text-right">Value</th><th className="text-right">Realized</th><th className="pl-4">Note</th></tr></thead>
            <tbody>
              {snap.trades.length === 0 && <tr><td colSpan={9} className="py-6 text-center text-muted-foreground">No orders yet</td></tr>}
              {snap.trades.map((t) => (
                <tr key={t.id} className="border-t border-border">
                  <td className="py-1">{new Date(t.ts).toLocaleTimeString()}</td><td>{t.sym}</td>
                  <td className={t.side === "BUY" ? "text-up" : "text-down"}>{t.side}</td>
                  <td className="text-muted-foreground">{t.source === "AUTO" ? "Auto" : "Manual"}</td>
                  <td className="text-right">{t.qty.toFixed(6)}</td><td className="text-right">{usd(t.price)}</td>
                  <td className="text-right">{usd(t.qty * t.price)}</td>
                  <td className={`text-right ${t.pnl === undefined ? "" : `text-${tone(t.pnl)}`}`}>{t.pnl === undefined ? "—" : usd(t.pnl)}</td>
                  <td className="pl-4 text-muted-foreground">{t.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </main>
  );
}
