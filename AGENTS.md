<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Stock trades execute only via the `execute_trade` SQL function called by a server function with a server-fetched price (service_role only), so clients can't set their own fill price.
- The crypto engine (src/lib/engine.ts) is a browser-side singleton; its demo account saves to `crypto_accounts` (jsonb) when signed in, localStorage when signed out, bound via bindAccount in __root, so it survives reloads.
- Price alerts are checked server-side every minute by a managed schedule hitting /api/public/jobs/check-alerts (cron-auth protected), so they fire while the app is closed; the in-app AlertWatcher only displays unseen fired alerts.
