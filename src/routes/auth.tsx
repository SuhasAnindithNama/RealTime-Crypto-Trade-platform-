import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { useSession } from "@/hooks/use-session";

export const Route = createFileRoute("/auth")({
  validateSearch: (s) => z.object({ redirect: z.string().optional() }).parse(s),
  head: () => ({
    meta: [
      { title: "Sign in — TRadeEAsy" },
      { name: "description", content: "Sign in or create your TRadeEAsy account to trade NYSE stocks with a virtual wallet." },
      { property: "og:title", content: "Sign in — TRadeEAsy" },
      { property: "og:description", content: "Create your TRadeEAsy trading account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

const safe = (p?: string) => (p && p.startsWith("/") && !p.startsWith("//") ? p : "/wallet");

function AuthPage() {
  const { redirect } = Route.useSearch();
  const nav = useNavigate();
  const { user, ready } = useSession();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [name, setName] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (ready && user) nav({ to: safe(redirect), replace: true }); }, [ready, user, redirect, nav]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    if (mode === "in") {
      const { error } = await supabase.auth.signInWithPassword({ email, password: pw });
      if (error) setMsg({ ok: false, t: error.message });
    } else {
      const { error } = await supabase.auth.signUp({
        email, password: pw,
        options: { emailRedirectTo: window.location.origin, data: { display_name: name } },
      });
      setMsg(error ? { ok: false, t: error.message } : { ok: true, t: "Check your email to confirm your account, then sign in." });
    }
    setBusy(false);
  };

  const social = async (p: "google" | "apple" | "microsoft" | "lovable", label: string) => {
    if (redirect) sessionStorage.setItem("qf-after-login", safe(redirect));
    const r = await lovable.auth.signInWithOAuth(p, { redirect_uri: window.location.origin });
    if (r.error) setMsg({ ok: false, t: r.error.message ?? `${label} sign-in failed` });
  };

  return (
    <main className="flex min-h-[calc(100vh-60px)] items-center justify-center p-4">
      <div className="panel w-full max-w-sm p-6">
        <h1 className="font-display text-2xl font-bold">{mode === "in" ? "Welcome back" : "Create your account"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Trade NYSE stocks with a virtual wallet.</p>
        <div className="mt-6 space-y-2">
          <button onClick={() => social("google", "Google")} className="flex h-10 w-full items-center justify-center gap-[10px] rounded-md border border-[#8E918F] bg-[#131314] px-3 text-sm font-medium text-[#E3E3E3]">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
            Continue with Google
          </button>
          <button onClick={() => social("apple", "Apple")} className="flex h-10 w-full items-center justify-center rounded-md bg-white px-3 text-[17px] font-medium text-black">
            Continue with Apple
          </button>
          <button onClick={() => social("microsoft", "Microsoft")} className="flex h-10 w-full items-center justify-center gap-[10px] rounded-md border border-[#8C8C8C] bg-[#2F2F2F] px-3 text-sm font-medium text-white">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 21 21"><rect x="1" y="1" width="9" height="9" fill="#F25022"/><rect x="11" y="1" width="9" height="9" fill="#7FBA00"/><rect x="1" y="11" width="9" height="9" fill="#00A4EF"/><rect x="11" y="11" width="9" height="9" fill="#FFB900"/></svg>
            Continue with Microsoft (Outlook)
          </button>
          <button onClick={() => social("lovable", "Lovable")} className="btn w-full">Continue with Lovable</button>
        </div>
        <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" /></div>
        <form onSubmit={submit} className="space-y-3">
          {mode === "up" && <input className="field w-full" placeholder="Display name" value={name} onChange={(e) => setName(e.target.value)} />}
          <input className="field w-full" type="email" required placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className="field w-full" type="password" required minLength={6} placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} />
          <button disabled={busy} className="btn-order w-full" data-side="BUY">{busy ? "Please wait…" : mode === "in" ? "Sign in" : "Create account"}</button>
        </form>
        {msg && <p className={`mt-3 text-xs ${msg.ok ? "text-up" : "text-down"}`}>{msg.t}</p>}
        <button onClick={() => { setMode(mode === "in" ? "up" : "in"); setMsg(null); }} className="mt-4 w-full text-center text-xs text-muted-foreground hover:text-primary">
          {mode === "in" ? "New here? Create an account" : "Already have an account? Sign in"}
        </button>
      </div>
    </main>
  );
}
