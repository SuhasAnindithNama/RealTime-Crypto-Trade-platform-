CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own profile read" ON public.profiles FOR SELECT TO authenticated USING (auth.uid() = id);
CREATE POLICY "own profile update" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id);

CREATE TABLE public.wallets (
  user_id uuid PRIMARY KEY,
  balance numeric(18,2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.wallets TO authenticated;
GRANT ALL ON public.wallets TO service_role;
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own wallet" ON public.wallets FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE TABLE public.wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('DEPOSIT','WITHDRAW')),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.wallet_transactions TO authenticated;
GRANT ALL ON public.wallet_transactions TO service_role;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own wallet tx" ON public.wallet_transactions FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE TABLE public.holdings (
  user_id uuid NOT NULL,
  symbol text NOT NULL,
  qty numeric(20,6) NOT NULL CHECK (qty >= 0),
  avg_cost numeric(18,4) NOT NULL,
  PRIMARY KEY (user_id, symbol)
);
GRANT SELECT ON public.holdings TO authenticated;
GRANT ALL ON public.holdings TO service_role;
ALTER TABLE public.holdings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own holdings" ON public.holdings FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  symbol text NOT NULL,
  side text NOT NULL CHECK (side IN ('BUY','SELL')),
  qty numeric(20,6) NOT NULL CHECK (qty > 0),
  price numeric(18,4) NOT NULL,
  realized_pnl numeric(18,2),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.orders TO authenticated;
GRANT ALL ON public.orders TO service_role;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own orders" ON public.orders FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- New user: profile + empty wallet
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'display_name', NEW.raw_user_meta_data->>'full_name', split_part(NEW.email,'@',1)));
  INSERT INTO public.wallets (user_id) VALUES (NEW.id);
  RETURN NEW;
END $$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Wallet deposit / withdraw for the calling user
CREATE OR REPLACE FUNCTION public.wallet_move(_kind text, _amount numeric) RETURNS numeric
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); bal numeric;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF _amount IS NULL OR _amount <= 0 OR _amount > 1000000 THEN RAISE EXCEPTION 'Amount must be between 0 and 1,000,000'; END IF;
  INSERT INTO wallets (user_id) VALUES (uid) ON CONFLICT DO NOTHING;
  SELECT balance INTO bal FROM wallets WHERE user_id = uid FOR UPDATE;
  IF _kind = 'DEPOSIT' THEN bal := bal + _amount;
  ELSIF _kind = 'WITHDRAW' THEN
    IF bal < _amount THEN RAISE EXCEPTION 'Insufficient wallet balance'; END IF;
    bal := bal - _amount;
  ELSE RAISE EXCEPTION 'Bad kind'; END IF;
  UPDATE wallets SET balance = bal, updated_at = now() WHERE user_id = uid;
  INSERT INTO wallet_transactions (user_id, kind, amount) VALUES (uid, _kind, _amount);
  RETURN bal;
END $$;
REVOKE ALL ON FUNCTION public.wallet_move(text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wallet_move(text, numeric) TO authenticated;

-- Trade execution: only the server (service_role) calls this, with a server-fetched price
CREATE OR REPLACE FUNCTION public.execute_trade(_user uuid, _symbol text, _side text, _qty numeric, _price numeric) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE bal numeric; h holdings%ROWTYPE; cost numeric := round(_qty * _price, 2); pnl numeric; oid uuid;
BEGIN
  IF _qty <= 0 OR _price <= 0 THEN RAISE EXCEPTION 'Invalid order'; END IF;
  INSERT INTO wallets (user_id) VALUES (_user) ON CONFLICT DO NOTHING;
  SELECT balance INTO bal FROM wallets WHERE user_id = _user FOR UPDATE;
  SELECT * INTO h FROM holdings WHERE user_id = _user AND symbol = _symbol FOR UPDATE;
  IF _side = 'BUY' THEN
    IF bal < cost THEN RAISE EXCEPTION 'Insufficient wallet balance'; END IF;
    UPDATE wallets SET balance = balance - cost, updated_at = now() WHERE user_id = _user;
    IF h.user_id IS NULL THEN
      INSERT INTO holdings VALUES (_user, _symbol, _qty, _price);
    ELSE
      UPDATE holdings SET avg_cost = (avg_cost * qty + _price * _qty) / (qty + _qty), qty = qty + _qty
      WHERE user_id = _user AND symbol = _symbol;
    END IF;
  ELSIF _side = 'SELL' THEN
    IF h.user_id IS NULL OR h.qty < _qty THEN RAISE EXCEPTION 'Not enough shares'; END IF;
    pnl := round((_price - h.avg_cost) * _qty, 2);
    UPDATE wallets SET balance = balance + cost, updated_at = now() WHERE user_id = _user;
    IF h.qty - _qty < 0.000001 THEN DELETE FROM holdings WHERE user_id = _user AND symbol = _symbol;
    ELSE UPDATE holdings SET qty = qty - _qty WHERE user_id = _user AND symbol = _symbol; END IF;
  ELSE RAISE EXCEPTION 'Bad side'; END IF;
  INSERT INTO orders (user_id, symbol, side, qty, price, realized_pnl)
  VALUES (_user, _symbol, _side, _qty, _price, pnl) RETURNING id INTO oid;
  RETURN oid;
END $$;
REVOKE ALL ON FUNCTION public.execute_trade(uuid, text, text, numeric, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.execute_trade(uuid, text, text, numeric, numeric) TO service_role;