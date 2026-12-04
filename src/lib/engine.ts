// Singleton in-browser trading engine shared by all pages: multi-exchange
// WebSocket ingestion, pub/sub bus, strategy, risk controls, paper account.
import { useEffect, useState } from "react";
import { DEFAULT_CONFIG, type StrategyConfig } from "./backtest";
import { supabase } from "@/integrations/supabase/client";

export type Exchange = "binance" | "coinbase";
export type Tick = { ex: Exchange; sym: string; price: number; ts: number; recv: number };
export type Trade = { id: number; ts: number; sym: string; side: "BUY" | "SELL"; qty: number; price: number; pnl?: number; reason: string; source: "AUTO" | "MANUAL" };

type Handler = (t: Tick) => void;
class Bus {
  private subs = new Map<string, Set<Handler>>();
  sub(topic: string, h: Handler) {
    if (!this.subs.has(topic)) this.subs.set(topic, new Set());
    this.subs.get(topic)!.add(h);
    return () => this.subs.get(topic)!.delete(h);
  }
  pub(topic: string, t: Tick) {
    this.subs.get(topic)?.forEach((h) => h(t));
    this.subs.get("*")?.forEach((h) => h(t));
  }
}

export const SYMBOLS = ["BTC", "ETH", "SOL"] as const;
export const START_CASH = 100_000;

type Conn = { status: "connecting" | "open" | "closed"; reconnects: number; events: number };

function connect(ex: Exchange, bus: Bus, conn: Conn) {
  let ws: WebSocket;
  let backoff = 1000;
  const open = () => {
    conn.status = "connecting";
    ws = ex === "binance"
      ? new WebSocket("wss://stream.binance.com:9443/stream?streams=btcusdt@trade/ethusdt@trade/solusdt@trade")
      : new WebSocket("wss://ws-feed.exchange.coinbase.com");
    ws.onopen = () => {
      conn.status = "open"; backoff = 1000;
      if (ex === "coinbase")
        ws.send(JSON.stringify({ type: "subscribe", product_ids: ["BTC-USD", "ETH-USD", "SOL-USD"], channels: ["ticker"] }));
    };
    ws.onmessage = (m) => {
      try {
        const d = JSON.parse(m.data);
        const recv = Date.now();
        if (ex === "binance" && d.data) {
          conn.events++;
          bus.pub(d.data.s.replace("USDT", ""), { ex, sym: d.data.s.replace("USDT", ""), price: +d.data.p, ts: d.data.T, recv });
        } else if (ex === "coinbase" && d.type === "ticker") {
          const sym = d.product_id.split("-")[0];
          conn.events++;
          bus.pub(sym, { ex, sym, price: +d.price, ts: Date.parse(d.time), recv });
        }
      } catch { /* drop malformed */ }
    };
    ws.onclose = () => {
      conn.status = "closed"; conn.reconnects++;
      setTimeout(open, backoff);
      backoff = Math.min(backoff * 2, 15000);
    };
    ws.onerror = () => ws.close();
  };
  open();
}

export type Position = { qty: number; entry: number; openPrice: number };
export type Snapshot = {
  prices: Record<string, { binance?: number; coinbase?: number; prev?: number | undefined; open?: number; hist: number[] }>;
  cash: number; positions: Record<string, Position>;
  equity: number[]; trades: Trade[]; halted: boolean; strategyOn: boolean; cfg: StrategyConfig;
  eps: number; epsHist: number[]; latency: number; conns: Record<Exchange, Conn>; uptime: number; total: number;
  winRate: number; peak: number; realized: number;
};

const st: Snapshot = {
  prices: Object.fromEntries(SYMBOLS.map((x) => [x, { hist: [] }])),
  cash: START_CASH, positions: {}, equity: [START_CASH], trades: [], halted: false, strategyOn: false, cfg: { ...DEFAULT_CONFIG },
  eps: 0, epsHist: [], latency: 0,
  conns: { binance: { status: "connecting", reconnects: 0, events: 0 }, coinbase: { status: "connecting", reconnects: 0, events: 0 } },
  uptime: 0, total: 0, winRate: 0, peak: START_CASH, realized: 0,
};
const listeners = new Set<(s: Snapshot) => void>();
let started = false, tid = 0;

export const ltp = (sym: string) => st.prices[sym]?.binance ?? st.prices[sym]?.coinbase ?? 0;
const equityNow = () => st.cash + Object.entries(st.positions).reduce((a, [k, p]) => a + p.qty * (ltp(k) || p.entry), 0);

/** Place an order. qty in coins. Returns an error message or null. */
export function placeOrder(sym: string, side: "BUY" | "SELL", qty: number, reason = "Manual order", source: Trade["source"] = "MANUAL"): string | null {
  const price = ltp(sym);
  if (!price) return "No live price yet";
  if (!(qty > 0)) return "Enter a quantity";
  const pos = st.positions[sym];
  if (side === "BUY") {
    const cost = qty * price * (1 + st.cfg.feePct);
    if (cost > st.cash + 1e-9) return "Insufficient funds";
    st.cash -= cost;
    st.positions[sym] = pos
      ? { qty: pos.qty + qty, entry: (pos.entry * pos.qty + price * qty) / (pos.qty + qty), openPrice: pos.openPrice }
      : { qty, entry: price, openPrice: price };
    st.trades.unshift({ id: ++tid, ts: Date.now(), sym, side, qty, price, reason, source });
  } else {
    if (!pos || pos.qty < qty - 1e-12) return "Not enough holdings";
    st.cash += qty * price * (1 - st.cfg.feePct);
    const pnl = (price - pos.entry) * qty - qty * price * st.cfg.feePct;
    st.realized += pnl;
    if (pos.qty - qty < 1e-10) delete st.positions[sym];
    else st.positions[sym] = { ...pos, qty: pos.qty - qty };
    st.trades.unshift({ id: ++tid, ts: Date.now(), sym, side, qty, price, pnl, reason, source });
  }
  st.trades = st.trades.slice(0, 200);
  const closed = st.trades.filter((t) => t.pnl !== undefined);
  st.winRate = closed.length ? closed.filter((t) => (t.pnl ?? 0) > 0).length / closed.length : 0;
  emit();
  return null;
}

// ---- Persistence: signed-in → Lovable Cloud row; signed-out → this browser.
const LS = "qf-crypto-demo";
let owner: string | null | undefined; // undefined = not bound yet
let saveT: ReturnType<typeof setTimeout> | undefined;
let lastSaved = "";
const account = () => ({ cash: st.cash, positions: st.positions, trades: st.trades, realized: st.realized, winRate: st.winRate,
  peak: st.peak, cfg: st.cfg, strategyOn: st.strategyOn, halted: st.halted, equity: st.equity.slice(-120), tid });
type Saved = ReturnType<typeof account>;
function apply(a: Partial<Saved> | null) {
  st.cash = a?.cash ?? START_CASH; st.positions = a?.positions ?? {}; st.trades = a?.trades ?? []; st.realized = a?.realized ?? 0;
  st.winRate = a?.winRate ?? 0; st.peak = a?.peak ?? START_CASH; st.cfg = { ...DEFAULT_CONFIG, ...a?.cfg };
  st.strategyOn = a?.strategyOn ?? false; st.halted = a?.halted ?? false; st.equity = a?.equity?.length ? a.equity : [st.cash]; tid = a?.tid ?? 0;
}
function save(now = false) {
  if (owner === undefined || typeof window === "undefined") return;
  const run = () => {
    saveT = undefined;
    const a = account(); const json = JSON.stringify({ ...a, equity: [] });
    if (json === lastSaved) return; lastSaved = json;
    // Query builders are lazy: .then() is what actually sends the request.
    if (owner) supabase.from("crypto_accounts").upsert({ user_id: owner, state: a as never, updated_at: new Date().toISOString() }).then(({ error }) => { if (error) lastSaved = ""; });
    else localStorage.setItem(LS, JSON.stringify(a));
  };
  if (now) { clearTimeout(saveT); run(); } else saveT ??= setTimeout(run, 1500);
}
/** Load the saved demo account for this user (or this browser when signed out). */
export async function bindAccount(userId: string | null) {
  if (owner === userId) return;
  save(true);
  owner = userId; lastSaved = "";
  let a: Partial<Saved> | null = null;
  if (userId) {
    const { data } = await supabase.from("crypto_accounts").select("state").eq("user_id", userId).maybeSingle();
    a = (data?.state as Partial<Saved> | undefined) ?? null;
    if (!a) { try { a = JSON.parse(localStorage.getItem(LS) ?? "null"); } catch { a = null; } } // carry guest progress over
  } else { try { a = JSON.parse(localStorage.getItem(LS) ?? "null"); } catch { a = null; } }
  if (owner !== userId) return;
  apply(a); emit(); save(true);
}

function emit() {
  save();
  const snap = { ...st, prices: structuredClone(st.prices), positions: { ...st.positions }, conns: structuredClone(st.conns), trades: [...st.trades] };
  listeners.forEach((l) => l(snap));
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  const bus = new Bus();
  const t0 = Date.now();
  let count = 0, latSum = 0, latN = 0;
  const lastSample: Record<string, number> = {};

  bus.sub("*", (t) => {
    count++; st.total++;
    const lat = t.recv - t.ts;
    if (lat >= 0 && lat < 10000) { latSum += lat; latN++; }
    const p = st.prices[t.sym];
    if (!p) return;
    p[t.ex] = t.price;
    p.open ??= t.price;
    if (t.ex !== "binance" && st.conns.binance.status === "open") return;
    const c = st.cfg;
    if (t.recv - (lastSample[t.sym] ?? 0) >= 1000) {
      lastSample[t.sym] = t.recv;
      p.prev = p.hist[p.hist.length - 1];
      p.hist.push(t.price);
      if (p.hist.length > 300) p.hist.shift();
      if (st.strategyOn && !st.halted && p.hist.length >= c.slow) {
        const avg = (n: number) => p.hist.slice(-n).reduce((a, b) => a + b, 0) / n;
        const fast = avg(c.fast), slow = avg(c.slow);
        if (fast > slow * 1.0002 && !st.positions[t.sym])
          placeOrder(t.sym, "BUY", (equityNow() * c.maxPosPct) / t.price / (1 + c.feePct), "SMA cross ↑", "AUTO");
        else if (fast < slow * 0.9998 && st.positions[t.sym])
          placeOrder(t.sym, "SELL", st.positions[t.sym]!.qty, "SMA cross ↓", "AUTO");
      }
    }
    const pos = st.positions[t.sym];
    if (pos && st.strategyOn) {
      const r = t.price / pos.entry - 1;
      if (r <= -c.stopLossPct) placeOrder(t.sym, "SELL", pos.qty, "Stop loss", "AUTO");
      else if (r >= c.takeProfitPct) placeOrder(t.sym, "SELL", pos.qty, "Take profit", "AUTO");
    }
  });

  (["binance", "coinbase"] as Exchange[]).forEach((ex) => connect(ex, bus, st.conns[ex]));

  setInterval(() => {
    st.eps = count; count = 0;
    st.epsHist = [...st.epsHist, st.eps].slice(-60);
    st.latency = latN ? latSum / latN : 0; latSum = 0; latN = 0;
    st.uptime = (Date.now() - t0) / 1000;
    const eq = equityNow();
    st.equity = [...st.equity, eq].slice(-300);
    st.peak = Math.max(st.peak, eq);
    if (st.strategyOn && !st.halted && eq < st.peak * (1 - st.cfg.maxDrawdownPct)) {
      st.halted = true;
      Object.entries(st.positions).forEach(([k, p]) => placeOrder(k, "SELL", p.qty, "Drawdown kill-switch", "AUTO"));
    }
    emit();
  }, 1000);
}

export const controls = {
  toggle: () => { st.strategyOn = !st.strategyOn; emit(); },
  flatten: () => Object.entries(st.positions).forEach(([k, p]) => placeOrder(k, "SELL", p.qty, "Close all")),
  reset: () => { st.halted = false; st.peak = equityNow(); emit(); },
  /** Wipe the demo account back to the opening balance. */
  resetAccount: () => { apply(null); emit(); },
  enableWith: (cfg: StrategyConfig) => { st.cfg = { ...cfg }; st.strategyOn = true; st.halted = false; st.peak = equityNow(); emit(); },
};

export function useEngine() {
  const [snap, setSnap] = useState<Snapshot>(st);
  useEffect(() => {
    start();
    listeners.add(setSnap);
    emit();
    return () => { listeners.delete(setSnap); };
  }, []);
  return { snap, ...controls };
}
