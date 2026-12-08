# Arcadia

Arcadia Forecasting serves the main landing page and Solana app. The Celo quiz arcade is at `/arcade`. Chain-locked builds still open the Celo game flow on the quiz subdomain, and their `/api/*` calls retain the existing backend proxy.

## Forecasting locally

Run `npm ci` and `npm run dev` with Node 22.13 or newer. Open `/` for the public landing page, `/app` for the wallet-based app, and `/predictions` for the guest practice arena. The local deployment defaults to a SQLite database under `.arcadia-data/`. Set `ARCADIA_DATA_DIR` to use a different directory.

Sign in with browser Phantom or Solflare. A server-issued, expiring message binds the wallet and origin. Finishing sign-in consumes the nonce and issues an HTTP-only session. Use two wallet accounts to create an invite-only duel, accept it from the second browser, and place a call from each browser. Calls can use different assets. The next eligible candle will resolve after its close is committed by Kraken.

## Hosted services

Set `ARCADIA_DATABASE_URL` to a PostgreSQL connection string or link a private Vercel Blob store. Blob writes use ETag compare-and-swap and keep production and preview data in separate objects. Configure `ARCADIA_ADMIN_WALLETS` to grant named Solana wallets access to competition publishing, pausing markets, XP adjustments, and PREDICT market operations. If you run a worker, send `POST /v1/internal/settlement` once per minute with `Authorization: Bearer <ARCADIA_SETTLEMENT_SECRET>`. Dashboard and match reads also advance due forecasts. Vercel's arcadia-market-settlement schedule sends the server-only CRON_SECRET to the same endpoint. Configure ARCADIA_PREDICT_SETTLEMENT_KEY with the dedicated Solana devnet authority's keypair JSON and fund that wallet with devnet SOL for rent and fees. New Kraken crypto markets published by admins use this authority. The worker and expired position reads settle only matching authority-owned test-collateral markets, using the committed minute that ends exactly at the onchain deadline. Markets owned by other authorities remain creator-settled.

The SOL, BTC, ETH, JUP, JTO, and PYTH terminals expose nine durations from one minute to 30 days, with committed Kraken OHLC and volume data, candle and line charts, SMA/EMA overlays, a price level, and free-play execution. Supported price formats are Up/Down, Above/Below, Price Target, Price Range, Volatility, and Volume Target. Arcadia fixes the reference from a committed candle before entries open and stores the rule for each call before settlement. Only one call per asset and timeframe round counts across all formats. Correct calls score 25 Duel XP and 25 lifetime XP. Eligible entries and duel wins add lifetime XP. Ranked 30-minute XP battles use Elo. Other supported scoring formats are available as unranked duels.

Relative Performance free-play rounds compare percentage returns over matching committed Kraken candles. The default benchmark is BTC/USD. BTC/USD uses SOL/USD as its benchmark. Arcadia requires both feeds at entry, stores the benchmark with the call, and includes both opens and closes in its settlement evidence. Equal returns void the round.

PREDICT is configured for Solana devnet and its test mUSDC collateral. Open [the PREDICT terminal](https://arcadia.uno/markets/pm-amm), connect a wallet, get test mUSDC and review the quote and slippage limit. A transaction is signed by the wallet. Arcadia checks the finalized transaction’s market, signer, swap instruction, and token balance changes before indexing the receipt.

The first buy verified while a market is open fixes that wallet’s competitive side for the market. A correct finalized PREDICT outcome earns 25 Lifetime XP once. It also earns 25 Duel XP when the purchase falls within an eligible duel and is verified in time for scoring. Selling or adding to the position does not change the competitive side. The market authority resolves the outcome onchain, and eligible winning tokens can be redeemed through a wallet-signed claim.

[The PREDICT analytics dashboard](https://arcadia.uno/integrations/predict) reports Arcadia-indexed devnet swaps, wallet counts, collateral volume, actual transferred fees, and redemption receipts. The dashboard uses real devnet records and includes development test activity. The [PREDICT hackathon kit](https://predict-pm-amm.dev/hackathon.md) documents the reference quoting and claim rules. The API is described at [OpenAPI](https://arcadia.uno/v1/openapi.json).

Event markets and Duo Battle, Squad Battle, and Guild Wars use the same free-play call and XP ledger. Authorized operators publish event rules and record evidence when settling an event. Phantom and Solflare reference views include wallet browser links. The public integration manifest is at `/.well-known/arcadia-connect.json` and the embeddable player card is at `/embed/{wallet}`. Native distribution, real-money execution, sponsored prize escrow, and publishing require separate provider or operator setup. Verify production database connectivity, wallet signing and the chosen devnet markets before enabling public access.

---

# Arcadia — Frontend

The **public UI** for [Arcadia](https://github.com/greyw0rks/Arcadia-backend), a skill-based quiz
arcade on Celo. Next.js app deployed to **Vercel**. It renders the games and the USDm/USDC/USDT
switcher, and **proxies all `/api/*` calls to the always-on backend** via the `BACKEND_URL` rewrite
in `next.config.js`.

> Same Next.js codebase as `arcadia-backend`, deployed with `BACKEND_URL` **set**. The backend is the
> same code with it **unset**, so it serves the stateful API itself.

Design language is neo-brutalism — hard offset shadows, heavy borders, no gradients — unified across
all viewports. There is no separate mobile theme and no JS breakpoint detection, just CSS media
queries in `app/globals.css`, which avoids the hydration flashes the old `innerWidth` checks caused.

## Run locally

```bash
npm install
cp .env.example .env.local      # NEXT_PUBLIC_* + BACKEND_URL (point at your backend)
npm run dev                     # http://localhost:3000
```

Without `BACKEND_URL` the app serves its own `/api` locally, which is handy for dev. With it set,
`/api/*` proxies to the backend.

CI runs typecheck and build on every push and PR.

## Where things are

```
app/
  games/           lobby
  play/[game]/     the game loop
  tournament/      weekly leaderboard
  profile/[addr]/  player history
  kit/             brand kit
  globals.css      the whole design system, incl. responsive scaling
components/        ConnectControl, BottomNav, game UI
lib/contract.ts    chain/token/contract constants — mirrors the backend's copy
```

`lib/contract.ts` is duplicated in the backend on purpose: both halves must compute identical
difficulty and round counts, so the constants can't drift behind an import boundary.

## Siblings

- **[Arcadia-backend](https://github.com/greyw0rks/Arcadia-backend)** — API, game engine, trusted signer. **Start there for the full picture.**
- **[arcadia-contracts](https://github.com/greyw0rks/arcadia-contracts)** — `QuizArcade.sol` on Celo.

---

**Proprietary.** Copyright © 2024–2026 greyw0rks. All rights reserved.
