CREATE TABLE public.crypto_accounts (
  user_id uuid PRIMARY KEY,
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crypto_accounts TO authenticated;
GRANT ALL ON public.crypto_accounts TO service_role;
ALTER TABLE public.crypto_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own crypto account select" ON public.crypto_accounts FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Own crypto account insert" ON public.crypto_accounts FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Own crypto account update" ON public.crypto_accounts FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Own crypto account delete" ON public.crypto_accounts FOR DELETE TO authenticated USING (auth.uid() = user_id);