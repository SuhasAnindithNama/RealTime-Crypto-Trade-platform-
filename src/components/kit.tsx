import type { ReactNode } from "react";

export const usd = (n: number, d = 2) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

export function Spark({ data, h = 48, tone = "primary" }: { data: number[]; h?: number; tone?: "primary" | "up" | "down" }) {
  if (data.length < 2) return <div style={{ height: h }} className="text-xs text-muted-foreground flex items-center">collecting…</div>;
  const min = Math.min(...data), max = Math.max(...data), r = max - min || 1;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * 100},${h - ((v - min) / r) * (h - 4) - 2}`).join(" ");
  const color = tone === "up" ? "var(--up)" : tone === "down" ? "var(--down)" : "var(--primary)";
  return (
    <svg viewBox={`0 0 100 ${h}`} preserveAspectRatio="none" className="w-full" style={{ height: h }}>
      <polygon points={`0,${h} ${pts} 100,${h}`} fill={color} opacity={0.12} />
      <polyline points={pts} fill="none" stroke={color} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Panel({ title, right, children, className = "" }: { title: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`panel ${className}`}>
      <header className="flex items-center justify-between border-b border-border px-4 py-2">
        <h2 className="label">{title}</h2>
        {right}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Stat({ k, v, tone }: { k: string; v: string; tone?: "up" | "down" | undefined }) {
  return (
    <div>
      <div className="label">{k}</div>
      <div className={`mt-1 font-mono text-xl ${tone === "up" ? "text-up" : tone === "down" ? "text-down" : "text-foreground"}`}>{v}</div>
    </div>
  );
}

