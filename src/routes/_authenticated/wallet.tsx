import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { getQuotes, type Quote } from "@/lib/stocks.functions";
import { TradeDialog } from "@/components/TradeDialog";
import { Panel, Stat, usd } from "@/components/kit";

export const Route = createFileRoute("/_authenticated/wallet")({
  head: () => ({
    meta: [
      { title: "My Wallet — TRadeEAsy" },
      { name: "description", content: "Your wallet balance, stock holdings, orders and profit & loss." },
      { property: "og:title", content: "My Wallet — TRadeEAsy" },
      { property: "og:description", content: "Wallet, holdings and P&L." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Wallet,
});

const tone = (n: number) => (n >= 0 ? "up" : "down") as "up" | "down";
const sign = (n: number) => `${n >= 0 ? "+" : "-"}$${usd(Math.abs(n))}`;

function Wallet() {
  const qc = useQueryClient();
  const quotes = useServerFn(getQuotes);
  const [amt, setAmt] = useState("10000");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [trade, setTrade] = useState<{ symbol: string; side: "BUY" | "SELL" } | null>(null);

  const data = useQuery({
    queryKey: ["wallet"],
    queryFn: async () => {
      const [p, w, h, o, t] = await Promise.all([
        supabase.from("profiles").select("display_name").maybeSingle(),
        supabase.from("wallets").select("balance").maybeSingle(),
        supabase.from("holdings").select("symbol, qty, avg_cost").order("symbol"),
        supabase.from("orders").select("*").order("created_at", { ascending: false }).limit(100),
        supabase.from("wallet_transactions").select("*").order("created_at", { ascending: false }).limit(20),
      ]);
      return {
        name: p.data?.display_name ?? "Trader",
        balance: Number(w.data?.balance ?? 0),
        holdings: (h.data ?? []).map((x) => ({ symbol: x.symbol, qty: Number(x.qty), avg: Number(x.avg_cost) })),
        orders: o.data ?? [], txs: t.data ?? [],
      };
    },
  });
  const syms = (data.data?.holdings ?? []).map((h) => h.symbol);
  const qs = useQuery({
    queryKey: ["quotes", syms.join(",")], enabled: syms.length > 0, refetchInterval: 30_000,
    queryFn: () => quotes({ data: { symbols: syms.slice(0, 25) } }),
  });
  const qmap = new Map<string, Quote>((qs.data ?? []).map((x) => [x.symbol, x]));

  const d = data.data;
  const rows = (d?.holdings ?? []).map((h) => {
    const q = qmap.get(h.symbol);
    const px = q?.price || h.avg;
    const invested = h.qty * h.avg, current = h.qty * px;
    const day = q ? h.qty * q.change : 0;
    return { ...h, px, invested, current, pnl: current - invested, day, quote: q };
  });
  const invested = rows.reduce((a, r) => a + r.invested, 0);
  const current = rows.reduce((a, r) => a + r.current, 0);
  const unreal = current - invested;
  const realized = (d?.orders ?? []).reduce((a, o) => a + Number(o.realized_pnl ?? 0), 0);
  const dayPnl = rows.reduce((a, r) => a + r.day, 0);

  const move = async (kind: "DEPOSIT" | "WITHDRAW") => {
    setMsg(null);
    const { error } = await supabase.rpc("wallet_move", { _kind: kind, _amount: parseFloat(amt) || 0 });
    setMsg(error ? { ok: false, t: error.message } : { ok: true, t: kind === "DEPOSIT" ? "Funds added" : "Funds withdrawn" });
    qc.invalidateQueries({ queryKey: ["wallet"] });
  };

  return (
    <main className="min-h-screen space-y-4 p-4 md:p-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Hi, {d?.name ?? "…"}</h1>
        <p className="text-sm text-muted-foreground">Your wallet, stock holdings and P&L · virtual money</p>
      </div>

      <div className="grid gap-4 panel p-4 md:grid-cols-5">
        <Stat k="Net worth" v={`$${usd((d?.balance ?? 0) + current)}`} />
        <Stat k="Wallet balance" v={`$${usd(d?.balance ?? 0)}`} />
        <Stat k="Today's P&L" v={sign(dayPnl)} tone={tone(dayPnl)} />
        <Stat k="Unrealized P&L" v={sign(unreal)} tone={tone(unreal)} />
        <Stat k="Realized P&L" v={sign(realized)} tone={tone(realized)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Wallet">
          <div className="font-mono text-3xl">${usd(d?.balance ?? 0)}</div>
          <div className="label mt-1">Available to trade</div>
          <input className="field mt-4 w-full" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} aria-label="Amount" />
          <div className="mt-2 flex gap-2">{[1000, 10000, 50000].map((v) => <button key={v} className="chip" onClick={() => setAmt(String(v))}>${v.toLocaleString()}</button>)}</div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button className="btn-order" data-side="BUY" onClick={() => move("DEPOSIT")}>Add funds</button>
            <button className="btn-order" data-side="SELL" onClick={() => move("WITHDRAW")}>Withdraw</button>
          </div>
          {msg && <p className={`mt-2 text-xs ${msg.ok ? "text-up" : "text-down"}`}>{msg.t}</p>}
          <div className="label mt-6 mb-2">Recent wallet activity</div>
          <ul className="space-y-1 font-mono text-xs">
            {(d?.txs ?? []).length === 0 && <li className="text-muted-foreground">No deposits yet</li>}
            {(d?.txs ?? []).map((t) => (
              <li key={t.id} className="flex justify-between"><span className="text-muted-foreground">{new Date(t.created_at).toLocaleDateString()} · {t.kind === "DEPOSIT" ? "Added" : "Withdrew"}</span><span className={t.kind === "DEPOSIT" ? "text-up" : "text-down"}>{t.kind === "DEPOSIT" ? "+" : "-"}${usd(Number(t.amount))}</span></li>
            ))}
          </ul>
        </Panel>

        <Panel title="Holdings" className="lg:col-span-2" right={<Link to="/stocks" className="btn">Browse stocks</Link>}>
          <div className="overflow-x-auto">
            <table className="w-full font-mono text-xs">
              <thead className="text-muted-foreground"><tr className="text-left"><th className="py-1">Stock</th><th className="text-right">Shares</th><th className="text-right">Avg cost</th><th className="text-right">LTP</th><th className="text-right">Invested</th><th className="text-right">Current</th><th className="text-right">P&L</th><th></th></tr></thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={8} className="py-10 text-center text-muted-foreground">No stocks yet. Add funds, then pick a stock to buy.</td></tr>}
                {rows.map((r) => (
                  <tr key={r.symbol} className="border-t border-border">
                    <td className="py-2 font-semibold">{r.symbol}</td>
                    <td className="text-right">{r.qty}</td>
                    <td className="text-right">{usd(r.avg)}</td>
                    <td className="text-right">{usd(r.px)}</td>
                    <td className="text-right">{usd(r.invested)}</td>
                    <td className="text-right">{usd(r.current)}</td>
                    <td className={`text-right text-${tone(r.pnl)}`}>{sign(r.pnl)}<br /><span className="opacity-70">{((r.pnl / r.invested) * 100).toFixed(2)}%</span></td>
                    <td className="pl-3 text-right whitespace-nowrap">
                      <button className="chip" onClick={() => setTrade({ symbol: r.symbol, side: "BUY" })}>Buy</button>{" "}
                      <button className="chip" onClick={() => setTrade({ symbol: r.symbol, side: "SELL" })}>Sell</button>
                    </td>
                  </tr>
                ))}
              </tbody>
              {rows.length > 0 && <tfoot><tr className="border-t border-border font-semibold"><td className="py-2">Total</td><td colSpan={3}></td><td className="text-right">{usd(invested)}</td><td className="text-right">{usd(current)}</td><td className={`text-right text-${tone(unreal)}`}>{sign(unreal)}</td><td></td></tr></tfoot>}
            </table>
          </div>
        </Panel>
      </div>

      <Panel title="Order history" right={<span className="font-mono text-xs text-muted-foreground">{d?.orders.length ?? 0} orders</span>}>
        <div className="max-h-80 overflow-auto">
          <table className="w-full font-mono text-xs">
            <thead className="text-muted-foreground"><tr className="text-left"><th className="py-1">Date</th><th>Stock</th><th>Side</th><th className="text-right">Shares</th><th className="text-right">Price</th><th className="text-right">Value</th><th className="text-right">Realized</th></tr></thead>
            <tbody>
              {(d?.orders ?? []).length === 0 && <tr><td colSpan={7} className="py-6 text-center text-muted-foreground">No orders yet</td></tr>}
              {(d?.orders ?? []).map((o) => (
                <tr key={o.id} className="border-t border-border">
                  <td className="py-1">{new Date(o.created_at).toLocaleString()}</td><td>{o.symbol}</td>
                  <td className={o.side === "BUY" ? "text-up" : "text-down"}>{o.side}</td>
                  <td className="text-right">{Number(o.qty)}</td><td className="text-right">{usd(Number(o.price))}</td>
                  <td className="text-right">{usd(Number(o.qty) * Number(o.price))}</td>
                  <td className={`text-right ${o.realized_pnl === null ? "" : `text-${tone(Number(o.realized_pnl))}`}`}>{o.realized_pnl === null ? "—" : sign(Number(o.realized_pnl))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {trade && (
        <TradeDialog symbol={trade.symbol} initialSide={trade.side} price={qmap.get(trade.symbol)?.price} signedIn
          balance={d?.balance} held={rows.find((r) => r.symbol === trade.symbol)?.qty ?? 0}
          onClose={() => setTrade(null)} onDone={() => qc.invalidateQueries({ queryKey: ["wallet"] })} />
      )}
    </main>
  );
}
