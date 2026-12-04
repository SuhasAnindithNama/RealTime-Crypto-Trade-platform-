import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { listNyse, getQuotes, type Quote } from "@/lib/stocks.functions";
import { TradeDialog } from "@/components/TradeDialog";
import { useSession } from "@/hooks/use-session";
import { usd } from "@/components/kit";

export const Route = createFileRoute("/stocks")({
  head: () => ({
    meta: [
      { title: "NYSE Stocks — TRadeEAsy" },
      { name: "description", content: "Browse every NYSE-listed stock with live prices and trade from your virtual wallet." },
      { property: "og:title", content: "NYSE Stocks — TRadeEAsy" },
      { property: "og:description", content: "All NYSE stocks with live prices." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Stocks,
});

const PAGE = 20;

function Stocks() {
  const list = useServerFn(listNyse);
  const quotes = useServerFn(getQuotes);
  const { user } = useSession();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [trade, setTrade] = useState<{ symbol: string; name: string } | null>(null);

  const qc = useQueryClient();
  const wl = useQuery({
    queryKey: ["watchlist", user?.id], enabled: !!user,
    queryFn: async () => (await supabase.from("watchlist").select("symbol")).data ?? [],
  });
  const watched = new Set((wl.data ?? []).map((w) => w.symbol));
  const toggleWatch = async (r: { symbol: string; name: string }) => {
    if (!user) { setTrade(r); return; }
    if (watched.has(r.symbol)) await supabase.from("watchlist").delete().eq("symbol", r.symbol);
    else await supabase.from("watchlist").insert({ user_id: user.id, symbol: r.symbol, name: r.name });
    qc.invalidateQueries({ queryKey: ["watchlist"] });
  };
  const all = useQuery({ queryKey: ["nyse"], queryFn: () => list(), staleTime: 3600_000, retry: 1 });
  const filtered = useMemo(() => {
    const s = q.trim().toUpperCase();
    const rows = all.data ?? [];
    return s ? rows.filter((r) => r.symbol.includes(s) || r.name.toUpperCase().includes(s)) : rows;
  }, [all.data, q]);
  useEffect(() => setPage(0), [q]);
  const rows = filtered.slice(page * PAGE, page * PAGE + PAGE);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));

  const qs = useQuery({
    queryKey: ["quotes", rows.map((r) => r.symbol).join(",")],
    queryFn: () => quotes({ data: { symbols: rows.map((r) => r.symbol) } }),
    enabled: rows.length > 0, refetchInterval: 30_000, staleTime: 15_000,
  });
  const qmap = new Map<string, Quote>((qs.data ?? []).map((x) => [x.symbol, x]));

  return (
    <main className="min-h-screen space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">NYSE stocks</h1>
          <p className="text-sm text-muted-foreground">{all.data ? `${all.data.length.toLocaleString()} companies listed on the New York Stock Exchange` : "Loading the full NYSE list…"}</p>
        </div>
        <input className="field w-full md:w-80" placeholder="Search symbol or company…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {all.error && <div className="panel p-6 text-sm text-down">{(all.error as Error).message}</div>}

      <section className="panel overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="label"><tr className="text-left"><th className="px-4 py-3">Symbol</th><th>Company</th><th className="text-right">Price</th><th className="text-right">Change</th><th className="text-right">Day range</th><th className="px-4"></th></tr></thead>
          <tbody>
            {all.isLoading && <tr><td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">Loading…</td></tr>}
            {rows.map((r) => {
              const x = qmap.get(r.symbol);
              const up = (x?.change ?? 0) >= 0;
              return (
                <tr key={r.symbol} className="border-t border-border">
                  <td className="px-4 py-3 font-mono font-semibold"><button onClick={() => toggleWatch(r)} className={`mr-2 ${watched.has(r.symbol) ? "text-primary" : "text-muted-foreground hover:text-primary"}`} aria-label={watched.has(r.symbol) ? `Remove ${r.symbol} from watchlist` : `Add ${r.symbol} to watchlist`}>{watched.has(r.symbol) ? "★" : "☆"}</button>{r.symbol}</td>
                  <td className="max-w-xs truncate text-muted-foreground">{r.name}</td>
                  <td className="text-right font-mono">{x?.price ? `$${usd(x.price)}` : qs.isFetching ? "…" : "—"}</td>
                  <td className={`text-right font-mono ${up ? "text-up" : "text-down"}`}>{x?.price ? `${up ? "+" : ""}${x.changePct.toFixed(2)}%` : ""}</td>
                  <td className="text-right font-mono text-xs text-muted-foreground">{x?.low ? `${usd(x.low)} – ${usd(x.high)}` : ""}</td>
                  <td className="px-4 py-2 text-right"><button className="btn" onClick={() => setTrade(r)}>Trade</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
          <span>{filtered.length.toLocaleString()} results · page {page + 1} of {pages}</span>
          <div className="flex gap-2">
            <button className="btn" disabled={page === 0} onClick={() => setPage(page - 1)}>← Prev</button>
            <button className="btn" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next →</button>
          </div>
        </div>
      </section>

      {trade && (
        <TradeDialog symbol={trade.symbol} name={trade.name} price={qmap.get(trade.symbol)?.price} signedIn={!!user} onClose={() => setTrade(null)} />
      )}
    </main>
  );
}
