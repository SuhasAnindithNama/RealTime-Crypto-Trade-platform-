import { useEffect } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { checkAlerts } from "@/lib/stocks.functions";
import { supabase } from "@/integrations/supabase/client";

/** While a trader is signed in, checks their price alerts every minute and pops a notification when one fires. */
export function AlertWatcher() {
  const check = useServerFn(checkAlerts);
  const qc = useQueryClient();
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const fired = await check();
        for (const a of fired) {
          const msg = `${a.symbol} ${a.direction === "ABOVE" ? "rose to" : "fell to"} $${a.price.toFixed(2)} (target $${a.target.toFixed(2)})`;
          toast.success(`🔔 Price alert: ${a.symbol}`, { description: msg, duration: 15000 });
          if ("Notification" in window && Notification.permission === "granted") new Notification(`Price alert: ${a.symbol}`, { body: msg });
          await supabase.from("price_alerts").update({ seen: true }).eq("id", a.id);
        }
        if (fired.length) qc.invalidateQueries({ queryKey: ["alerts"] });
      } catch { /* try again next tick */ }
    };
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
    tick();
    const iv = setInterval(() => { if (!stop) tick(); }, 60_000);
    return () => { stop = true; clearInterval(iv); };
  }, [check, qc]);
  return null;
}
