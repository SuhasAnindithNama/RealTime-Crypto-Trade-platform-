import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { getQuotes, type Quote } from "@/lib/stocks.functions";
import { TradeDialog } from "@/components/TradeDialog";
import { Panel, usd } from "@/components/kit";

export const Route = createFileRoute("/_authenticated/watchlist")({
  head: () => ({
    meta: [
      { title: "Watchlist & Alerts — Quantflow" },
      { name: "description", content: "Your saved NYSE stocks with live prices, daily changes and price alerts." },
      { property: "og:title", content: "Watchlist & Alerts — Quantflow" },
      { property: "og:description", content: "Track saved stocks and get notified at your target price." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Watchlist,
});

function Watchlist() {
  const qc = useQueryClient();
  const quotes = useServerFn(getQuotes);
  const [trade, setTrade] = useState<string | null>(null);
  const [form, setForm] = useState<{ symbol: string; direction: "ABOVE" | "BELOW"; target: string }>({ symbol: "", direction: "ABOVE", target: "" });
  const [err, setErr] = useState("");

  const wl = useQuery({
    queryKey: ["watchlist"],
    queryFn: async () => (await supabase.from("watchlist").select("symbol, name").order("created_at")).data ?? [],
  });
  const alerts = useQuery({
    queryKey: ["alerts"],
    queryFn: async () => (await supabase.from("price_alerts").select("*").order("created_at", { ascending: false })).data ?? [],
    refetchInterval: 60_000,
  });
  const syms = (wl.data ?? []).map((w) => w.symbol);
  const qs = useQuery({
    queryKey: ["quotes", syms.join(",")], enabled: syms.length > 0, refetchInterval: 30_000,
    queryFn: () => quotes({ data: { symbols: syms.slice(0, 25) } }),
  });
  const qmap = new Map<string, Quote>((qs.data ?? []).map((x) => [x.symbol, x]));

  const remove = async (symbol: string) => {
    await supabase.from("watchlist").delete().eq("symbol", symbol);
    qc.invalidateQueries({ queryKey: ["watchlist"] });
  };
  const addAlert = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    const target = parseFloat(form.target);
    if (!form.symbol || !(target > 0)) return setErr("Pick a stock and enter a price above 0");
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("price_alerts").insert({ user_id: u.user!.id, symbol: form.symbol, direction: form.direction, target });
    if (error) return setErr(error.message);
    setForm({ ...form, target: "" });
    qc.invalidateQueries({ queryKey: ["alerts"] });
  };
  const delAlert = async (id: string) => {
    await supabase.from("price_alerts").delete().eq("id", id);
    qc.invalidateQueries({ queryKey: ["alerts"] });
  };

  return (
    <main className="min-h-screen space-y-4 p-4 md:p-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Watchlist & alerts</h1>
        <p className="text-sm text-muted-foreground">Save stocks from the NYSE list with the ☆ button, then set price alerts.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Watchlist" className="lg:col-span-2" right={<Link to="/stocks" className="btn">+ Add stocks</Link>}>
          {syms.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Nothing saved yet. Tap ☆ next to any stock on the NYSE Stocks page.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {(wl.data ?? []).map((w) => {
                const q = qmap.get(w.symbol);
                const up = (q?.change ?? 0) >= 0;
                return (
                  <div key={w.symbol} className="panel p-4">
                    <div className="flex items-start justify-between">
                      <div><div className="font-mono font-semibold">{w.symbol}</div><div className="max-w-[12rem] truncate text-xs text-muted-foreground">{w.name}</div></div>
                      <button onClick={() => remove(w.symbol)} className="text-primary" aria-label={`Remove ${w.symbol}`} title="Remove">★</button>
                    </div>
                    <div className="mt-3 flex items-baseline justify-between">
                      <span className="font-mono text-xl">{q?.price ? `$${usd(q.price)}` : "…"}</span>
                      {q?.price ? <span className={`font-mono text-sm ${up ? "text-up" : "text-down"}`}>{up ? "+" : ""}{usd(q.change)} ({up ? "+" : ""}{q.changePct.toFixed(2)}%)</span> : null}
                    </div>
                    <div className="mt-3 flex gap-2">
                      <button className="chip" onClick={() => setTrade(w.symbol)}>Trade</button>
                      <button className="chip" onClick={() => setForm({ symbol: w.symbol, direction: q && q.price ? "ABOVE" : "ABOVE", target: q?.price ? (q.price * 1.05).toFixed(2) : "" })}>🔔 Alert</button>
                      <Link to="/research" search={{ symbol: w.symbol }} className="chip">✦ Research</Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel title="Price alerts">
          <form onSubmit={addAlert} className="space-y-2">
            <select className="field w-full" value={form.symbol} onChange={(e) => setForm({ ...form, symbol: e.target.value })}>
              <option value="">Choose a watched stock…</option>
              {syms.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <div className="flex gap-2">
              <select className="field" value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value as "ABOVE" | "BELOW" })}>
                <option value="ABOVE">Rises to</option><option value="BELOW">Falls to</option>
              </select>
              <input className="field min-w-0 flex-1" inputMode="decimal" placeholder="Price $" value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })} />
            </div>
            {form.symbol && qmap.get(form.symbol)?.price ? <p className="text-xs text-muted-foreground">Now ${usd(qmap.get(form.symbol)!.price)}</p> : null}
            <button className="btn-order w-full" data-side="BUY">Create alert</button>
            {err && <p className="text-xs text-down">{err}</p>}
          </form>
          <ul className="mt-5 space-y-2 text-sm">
            {(alerts.data ?? []).length === 0 && <li className="text-xs text-muted-foreground">No alerts yet. You'll get a pop-up here when one is hit (checked every minute while the app is open).</li>}
            {(alerts.data ?? []).map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 border-b border-border pb-2">
                <div>
                  <span className="font-mono font-semibold">{a.symbol}</span>{" "}
                  <span className="text-muted-foreground">{a.direction === "ABOVE" ? "≥" : "≤"} ${usd(Number(a.target))}</span>
                  <div className={`text-xs ${a.triggered_at ? "text-up" : "text-muted-foreground"}`}>
                    {a.triggered_at ? `Hit at $${usd(Number(a.triggered_price))} · ${new Date(a.triggered_at).toLocaleString()}` : "Watching…"}
                  </div>
                </div>
                <button onClick={() => delAlert(a.id)} className="text-xs text-muted-foreground hover:text-down" aria-label="Delete alert">✕</button>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      {trade && <TradeDialog symbol={trade} price={qmap.get(trade)?.price} signedIn onClose={() => setTrade(null)} />}
    </main>
  );
}
