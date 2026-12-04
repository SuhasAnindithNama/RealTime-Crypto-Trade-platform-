import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type NyseStock = { symbol: string; name: string };
export type Quote = { symbol: string; price: number; change: number; changePct: number; high: number; low: number; open: number; prevClose: number };

const symbolCache: { at: number; list: NyseStock[] } = { at: 0, list: [] };
const quoteCache = new Map<string, { at: number; q: Quote }>();

function key() {
  const k = process.env["FINNHUB_API_KEY"];
  if (!k) throw new Error("Stock data isn't connected yet (missing Finnhub key).");
  return k;
}

async function fetchQuote(symbol: string, token: string): Promise<Quote> {
  const hit = quoteCache.get(symbol);
  if (hit && Date.now() - hit.at < 15_000) return hit.q;
  const r = await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${token}`);
  if (r.status === 429) throw new Error("Too many price requests — wait a few seconds.");
  if (!r.ok) throw new Error("Could not load price");
  const d = (await r.json()) as { c: number; d: number; dp: number; h: number; l: number; o: number; pc: number };
  const q = { symbol, price: d.c, change: d.d ?? 0, changePct: d.dp ?? 0, high: d.h, low: d.l, open: d.o, prevClose: d.pc };
  quoteCache.set(symbol, { at: Date.now(), q });
  return q;
}

/** All NYSE-listed common stocks. */
export const listNyse = createServerFn({ method: "GET" }).handler(async () => {
  if (symbolCache.list.length && Date.now() - symbolCache.at < 6 * 3600_000) return symbolCache.list;
  const r = await fetch(`https://finnhub.io/api/v1/stock/symbol?exchange=US&mic=XNYS&token=${key()}`);
  if (!r.ok) throw new Error("Could not load NYSE stock list");
  const rows = (await r.json()) as { symbol: string; description: string; type: string }[];
  symbolCache.list = rows
    .filter((x) => x.type === "Common Stock")
    .map((x) => ({ symbol: x.symbol, name: x.description }))
    .sort((a, b) => a.symbol.localeCompare(b.symbol));
  symbolCache.at = Date.now();
  return symbolCache.list;
});

export const getQuotes = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ symbols: z.array(z.string().min(1).max(12)).max(25) }).parse(d))
  .handler(async ({ data }) => {
    const token = key();
    const res = await Promise.allSettled(data.symbols.map((s) => fetchQuote(s, token)));
    return res.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  });

/** Market order filled at the server-fetched live price, paid from the user's wallet. */
export const placeStockOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ symbol: z.string().min(1).max(12), side: z.enum(["BUY", "SELL"]), qty: z.number().positive().max(1_000_000) }).parse(d))
  .handler(async ({ data, context }) => {
    const q = await fetchQuote(data.symbol, key());
    if (!q.price) throw new Error("No live price for this stock right now");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("execute_trade", {
      _user: context.userId, _symbol: data.symbol, _side: data.side, _qty: data.qty, _price: q.price,
    });
    if (error) throw new Error(error.message);
    return { price: q.price };
  });

/** Check the user's open alerts against live prices; returns alerts that just fired or are unseen. */
export const checkAlerts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { isTriggered } = await import("./alerts");
    const sb = context.supabase;
    const { data: open } = await sb.from("price_alerts").select("id, symbol, direction, target").is("triggered_at", null).limit(25);
    if (open?.length) {
      const token = key();
      const syms = [...new Set(open.map((a) => a.symbol))];
      const qs = await Promise.allSettled(syms.map((s) => fetchQuote(s, token)));
      const px = new Map<string, number>();
      qs.forEach((r) => { if (r.status === "fulfilled") px.set(r.value.symbol, r.value.price); });
      for (const a of open) {
        const p = px.get(a.symbol) ?? 0;
        if (isTriggered(a.direction as "ABOVE" | "BELOW", Number(a.target), p))
          await sb.from("price_alerts").update({ triggered_at: new Date().toISOString(), triggered_price: p }).eq("id", a.id);
      }
    }
    const { data: fired } = await sb.from("price_alerts").select("id, symbol, direction, target, triggered_price").not("triggered_at", "is", null).eq("seen", false);
    return (fired ?? []).map((a) => ({ id: a.id, symbol: a.symbol, direction: a.direction, target: Number(a.target), price: Number(a.triggered_price) }));
  });

async function yahooHistory(symbol: string) {
  try {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1y&interval=1wk`, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (!r.ok) return [];
    const d = (await r.json()) as { chart: { result?: { timestamp: number[]; indicators: { quote: { close: (number | null)[] }[] } }[] } };
    const res = d.chart.result?.[0];
    if (!res) return [];
    return res.timestamp.map((t, i) => ({ date: new Date(t * 1000).toISOString().slice(0, 10), close: res.indicators.quote[0]?.close[i] ?? null }))
      .filter((x): x is { date: string; close: number } => x.close !== null)
      .map((x) => ({ date: x.date, close: Math.round(x.close * 100) / 100 }));
  } catch { return []; }
}

/** AI research: gathers quote, company profile, key metrics and 1y weekly prices, then asks the model. */
export const researchStock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ symbol: z.string().trim().min(1).max(12).transform((s) => s.toUpperCase()), question: z.string().trim().min(3).max(1000) }).parse(d))
  .handler(async ({ data }) => {
    const token = key();
    const get = async (path: string) => {
      const r = await fetch(`https://finnhub.io/api/v1/${path}&token=${token}`);
      return r.ok ? r.json() : null;
    };
    const [quote, profile, metrics, history] = await Promise.all([
      fetchQuote(data.symbol, token).catch(() => null),
      get(`stock/profile2?symbol=${data.symbol}`),
      get(`stock/metric?symbol=${data.symbol}&metric=all`),
      yahooHistory(data.symbol),
    ]);
    if (!quote?.price && !profile?.name) throw new Error(`No data found for "${data.symbol}". Check the ticker.`);
    const m = (metrics?.metric ?? {}) as Record<string, number>;
    const keyMetrics = Object.fromEntries(["52WeekHigh", "52WeekLow", "52WeekPriceReturnDaily", "13WeekPriceReturnDaily", "peTTM", "epsTTM", "dividendYieldIndicatedAnnual", "beta", "marketCapitalization", "revenueGrowthTTMYoy", "netProfitMarginTTM"].filter((k) => m[k] != null).map((k) => [k, m[k]]));
    const context = { symbol: data.symbol, quote, profile, keyMetrics, weeklyCloses1y: history };
    const { askModel, AiError } = await import("./ai.server");
    try {
      const answer = await askModel(
        "You are a careful equity research assistant inside a virtual-money trading app. Answer the user's question using ONLY the JSON data provided (price quote, company profile, key metrics, one year of weekly closing prices). Describe trends with concrete numbers and dates, note volatility and the 52-week range, and say clearly when the data can't answer something. Use short markdown sections and bullet points. End with one line: 'Educational only — not financial advice.'",
        `Question: ${data.question}\n\nData:\n${JSON.stringify(context)}`,
      );
      return { answer, name: profile?.name ?? data.symbol, price: quote?.price ?? null, changePct: quote?.changePct ?? null, history };
    } catch (e) {
      throw new Error(e instanceof AiError ? e.message : "Research failed — please try again.");
    }
  });
