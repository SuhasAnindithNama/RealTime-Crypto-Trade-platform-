# TRadeEAsy — Real-Time Crypto & Stock Trading Platform

A live trading platform that streams market data from multiple exchanges, runs an
automated strategy with risk controls, and lets you paper-trade crypto and NYSE-listed
stocks with a virtual wallet.

> **Virtual money only.** No real funds, no brokerage connection. Every balance,
> order and holding in this app is simulated.

## What it does

- **Live market ingestion** — WebSocket feeds from Binance and Coinbase, an in-memory
  pub/sub bus, and per-second health metrics (events/sec, latency, connection state).
- **Automated strategy + risk engine** — SMA fast/slow crossover with position sizing,
  stop loss, take profit, and a drawdown kill-switch.
- **Backtesting** — configure the strategy and risk limits, run them against real
  historical candles, and review return vs. buy & hold, max drawdown, win rate and
  Sharpe before turning the settings on for live demo trading.
- **Demo account (P&L view)** — order ticket, holdings with average cost, live
  unrealized P&L, equity curve and an order book, saved so it survives reloads.
- **NYSE stocks** — the full NYSE-listed common-stock universe with live quotes,
  search and a trade button.
- **Virtual wallet** — add or withdraw funds, buy and sell stocks at the live price,
  with holdings, order history and wallet activity.
- **Watchlist** — save stocks and revisit their price and daily change.
- **Price alerts** — pick a stock, a direction and a target price; alerts are checked
  every minute on a schedule, so they fire even while the app is closed.
- **AI research** — type a ticker and a question and the app pulls price history and
  company data, then explains the stock in plain language.
- **Sign-in** — email and password, Google, Apple, Microsoft (Outlook/Hotmail/work
  accounts) and Lovable, with a profile per account.

## Stack

| Layer | Choice |
| --- | --- |
| Frontend | React 19, TanStack Start (Vite), Tailwind CSS v4, shadcn/ui |
| Backend | Lovable Cloud (Supabase): Postgres, auth, row-level security |
| Market data | Binance & Coinbase WebSockets, Finnhub for US equities, Yahoo Finance for history |
| AI | Lovable AI Gateway |
| Scheduling | Managed HTTP schedule for the per-minute alert check |

## Security model

Trades that move the wallet run through a `SECURITY DEFINER` Postgres function called
by an authenticated server function, with the fill price fetched server-side — a client
can never set its own price or credit itself.

## Running it

```bash
npm install
npm run dev
```

Set `FINNHUB_API_KEY` (and the Supabase variables the Cloud client generates) in `.env`.
