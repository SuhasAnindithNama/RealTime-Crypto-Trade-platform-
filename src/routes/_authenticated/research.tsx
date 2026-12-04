import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { useServerFn } from "@tanstack/react-start";
import { researchStock } from "@/lib/stocks.functions";
import { Panel, Spark, usd } from "@/components/kit";

export const Route = createFileRoute("/_authenticated/research")({
  validateSearch: (s) => z.object({ symbol: z.string().optional() }).parse(s),
  head: () => ({
    meta: [
      { title: "AI Stock Research — Quantflow" },
      { name: "description", content: "Ask AI about any NYSE stock's price history and company data." },
      { property: "og:title", content: "AI Stock Research — Quantflow" },
      { property: "og:description", content: "AI-powered explanations of stock price history and fundamentals." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Research,
});

const IDEAS = ["How has this stock performed over the past year?", "Is it near its 52-week high or low?", "Summarize the company and its key numbers", "How volatile has the price been?"];

type Result = { answer: string; name: string; price: number | null; changePct: number | null; history: { date: string; close: number }[] };

/** Minimal markdown: headings, bullets, bold. */
function Markdown({ text }: { text: string }) {
  const bold = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => p.startsWith("**") ? <strong key={i} className="text-foreground">{p.slice(2, -2)}</strong> : p);
  return (
    <div className="space-y-2 text-sm leading-relaxed text-muted-foreground">
      {text.split("\n").map((l, i) => {
        if (/^#{1,4}\s/.test(l)) return <h3 key={i} className="pt-2 font-display text-base font-semibold text-foreground">{l.replace(/^#+\s/, "")}</h3>;
        if (/^\s*[-*]\s/.test(l)) return <div key={i} className="flex gap-2 pl-2"><span className="text-primary">•</span><span>{bold(l.replace(/^\s*[-*]\s/, ""))}</span></div>;
        if (!l.trim()) return null;
        return <p key={i}>{bold(l)}</p>;
      })}
    </div>
  );
}

function Research() {
  const search = Route.useSearch();
  const run = useServerFn(researchStock);
  const [symbol, setSymbol] = useState(search.symbol ?? "");
  const [question, setQuestion] = useState(IDEAS[0]!);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [res, setRes] = useState<(Result & { symbol: string }) | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    try {
      const r = await run({ data: { symbol, question } });
      setRes({ ...r, symbol: symbol.toUpperCase() });
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  return (
    <main className="min-h-screen space-y-4 p-4 md:p-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">AI stock research <span className="text-primary">✦</span></h1>
        <p className="text-sm text-muted-foreground">Ask a question about any NYSE stock. AI reads its live quote, company profile, key numbers and a year of prices.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Ask">
          <form onSubmit={submit} className="space-y-3">
            <input className="field w-full uppercase" placeholder="Ticker, e.g. KO" value={symbol} onChange={(e) => setSymbol(e.target.value)} required maxLength={12} />
            <textarea className="field min-h-28 w-full" value={question} onChange={(e) => setQuestion(e.target.value)} required minLength={3} maxLength={1000} />
            <div className="flex flex-wrap gap-2">{IDEAS.map((q) => <button type="button" key={q} className="chip text-left" onClick={() => setQuestion(q)}>{q}</button>)}</div>
            <button disabled={busy} className="btn-order w-full" data-side="BUY">{busy ? "Researching…" : "Ask AI"}</button>
            {err && <p className="text-xs text-down">{err}</p>}
          </form>
        </Panel>
        <div className="lg:col-span-2">
          {busy ? (
            <div className="panel flex min-h-80 items-center justify-center p-8 text-sm text-muted-foreground"><span className="animate-pulse">Gathering data and thinking…</span></div>
          ) : !res ? (
            <div className="panel flex min-h-80 items-center justify-center p-8 text-center text-sm text-muted-foreground">Enter a ticker and a question to get an AI explanation.</div>
          ) : (
            <Panel title={`${res.symbol} · ${res.name}`} right={res.price ? <span className={`font-mono text-sm ${(res.changePct ?? 0) >= 0 ? "text-up" : "text-down"}`}>${usd(res.price)} {(res.changePct ?? 0) >= 0 ? "+" : ""}{res.changePct?.toFixed(2)}%</span> : null}>
              {res.history.length > 1 && (
                <div className="mb-4">
                  <div className="label mb-1">1-year weekly price · {res.history[0]!.date} → {res.history.at(-1)!.date}</div>
                  <Spark data={res.history.map((h) => h.close)} h={110} tone={res.history.at(-1)!.close >= res.history[0]!.close ? "up" : "down"} />
                </div>
              )}
              <Markdown text={res.answer} />
            </Panel>
          )}
        </div>
      </div>
    </main>
  );
}
