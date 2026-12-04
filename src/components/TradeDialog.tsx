import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { placeStockOrder } from "@/lib/stocks.functions";
import { usd } from "@/components/kit";

type Props = {
  symbol: string; name?: string | undefined; price?: number | undefined; signedIn: boolean;
  balance?: number | undefined; held?: number | undefined; initialSide?: "BUY" | "SELL";
  onClose: () => void; onDone?: () => void;
};

export function TradeDialog({ symbol, name, price, signedIn, balance, held, initialSide = "BUY", onClose, onDone }: Props) {
  const place = useServerFn(placeStockOrder);
  const [side, setSide] = useState<"BUY" | "SELL">(initialSide);
  const [qty, setQty] = useState("1");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const n = parseFloat(qty) || 0;
  const est = price ? n * price : 0;

  const submit = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await place({ data: { symbol, side, qty: n } });
      setMsg({ ok: true, t: `${side === "BUY" ? "Bought" : "Sold"} ${n} ${symbol} @ $${usd(r.price)}` });
      onDone?.();
    } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur" onClick={onClose}>
      <div className="panel w-full max-w-sm p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <div className="font-display text-xl font-bold">{symbol}</div>
            {name && <div className="text-xs text-muted-foreground">{name}</div>}
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="Close">✕</button>
        </div>
        {!signedIn ? (
          <div className="mt-6 text-sm">
            <p className="text-muted-foreground">Sign in to trade with your wallet.</p>
            <Link to="/auth" search={{ redirect: "/stocks" }} className="btn-order mt-4 block w-full text-center" data-side="BUY">Sign in</Link>
          </div>
        ) : (
          <>
            <div className="mt-4 grid grid-cols-2 gap-1 rounded-md bg-secondary p-1">
              {(["BUY", "SELL"] as const).map((s) => <button key={s} onClick={() => setSide(s)} className="seg" data-active={side === s} data-side={s}>{s}</button>)}
            </div>
            <div className="mt-4 space-y-1 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">Market price</span><span className="font-mono">{price ? `$${usd(price)}` : "—"}</span></div>
              {balance !== undefined && <div className="flex justify-between"><span className="text-muted-foreground">Wallet</span><span className="font-mono">${usd(balance)}</span></div>}
              {held !== undefined && <div className="flex justify-between"><span className="text-muted-foreground">You own</span><span className="font-mono">{held} shares</span></div>}
            </div>
            <label className="mt-4 block text-xs text-muted-foreground">Shares
              <input className="field mt-1 w-full" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} />
            </label>
            <div className="mt-2 flex justify-between font-mono text-xs text-muted-foreground"><span>Estimated total</span><span>${usd(est)}</span></div>
            <button disabled={busy || n <= 0} onClick={submit} className="btn-order mt-4 w-full" data-side={side}>{busy ? "Placing…" : `${side} ${symbol}`}</button>
            {msg && <p className={`mt-2 text-xs ${msg.ok ? "text-up" : "text-down"}`}>{msg.t}</p>}
            <p className="mt-3 text-[11px] text-muted-foreground">Market order filled at the live price. Virtual money only.</p>
          </>
        )}
      </div>
    </div>
  );
}
