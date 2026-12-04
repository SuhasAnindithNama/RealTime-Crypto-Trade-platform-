import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Runs every minute from a managed schedule: checks every open price alert against live prices. */
export const Route = createFileRoute("/api/public/jobs/check-alerts")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const token = process.env["FINNHUB_API_KEY"];
        if (!token) return Response.json({ error: "missing quote key" }, { status: 500 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { isTriggered } = await import("@/lib/alerts");
        const { data: open, error } = await supabaseAdmin
          .from("price_alerts").select("id, symbol, direction, target").is("triggered_at", null).limit(500);
        if (error) return Response.json({ error: error.message }, { status: 500 });
        if (!open?.length) return Response.json({ checked: 0, fired: 0 });
        const syms = [...new Set(open.map((a) => a.symbol))].slice(0, 50);
        const px = new Map<string, number>();
        await Promise.allSettled(syms.map(async (s) => {
          const r = await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(s)}&token=${token}`);
          if (r.ok) { const q = (await r.json()) as { c?: number }; if (q.c) px.set(s, q.c); }
        }));
        let fired = 0;
        for (const a of open) {
          const p = px.get(a.symbol) ?? 0;
          if (isTriggered(a.direction as "ABOVE" | "BELOW", Number(a.target), p)) {
            await supabaseAdmin.from("price_alerts")
              .update({ triggered_at: new Date().toISOString(), triggered_price: p })
              .eq("id", a.id).is("triggered_at", null);
            fired++;
          }
        }
        return Response.json({ checked: open.length, fired });
      },
    },
  },
});
