![FlashMarkets logo](flashmarkets-logo-lockup.png)

# FlashMarkets

A new 5-minute SOL-price prediction market every 5 minutes, created and auto-resolved by machines. No human in the loop.

Built on the [pm-AMM](https://predict-pm-amm.dev) prediction-market engine (Solana devnet) for the **Solana Perps & Prediction Markets hackathon, Dec 1–5, 2026**.

**Positioning:** Solana [Requests for Startups](https://solana.com/request-for-startups) — **"Perps and onchain trading"** (primary, proposed by Toly) + **"Game-day mode for prediction markets"** (category, Kyle Samani). See `BUILD-BRIEF.md` §6.

- **App:** Next.js frontend — live market, one-tap YES/NO via burner wallets, claim, leaderboard. See `app/`.
- **Keeper:** Node service that creates a market every 5 minutes (strike = Pyth SOL price at creation) and resolves it at expiry from the Pyth price. See `keeper/`.
- **Build brief:** `BUILD-BRIEF.md` — the Dec 1 build worker's full brief (facts, gotchas, 5-day plan, submission checklist).

## Status

**Live:** https://flashmarkets.vercel.app (Vercel, auto-deploys from `scaffold`). **Repo:** https://github.com/agungvg/flashmarkets. **Pitch video:** `pitch-video/flashmarkets-pitch.mp4` (115.6s, real demo trade on-chain). **Tech video:** `pitch-video/flashmarkets-tech.mp4` (see `TECH-VIDEO-SCRIPT.md`).

**Day 1 (2026-12-01): worker finished rc=0** — Pyth live, OrbitFlare RPC verified OK, keeper scaffold verified. Spike did NOT run: blocked on devnet SOL (~0.05 SOL/market, all faucets dry). Fix queued for Day 2.

**Day 2 (2026-12-01): keeper live on devnet — 8 markets, all closed.** First market created 12:44:54 WIB (strike $73.4075, resolved YES $73.4339); run 2 completed 6 more 315s cycles (M2–M7, all YES on Pyth EMA) + market 8 closed in the parent close-out. 22/22 market txs verified on-chain (create/resolve/claim). mUSDC 2,600 → 3,899.999987 (faucet +1,000, seeds −400, winnings redeemed +650 after the claim-order fix). Gate-check verdict PARTIAL (stream ~40 min, not the ≥1h bar; 3 src files were missing from the repo — fixed in the close-out). Full record: `DAY2-REPORT.md` + `PROGRESS.md`.

**Day 3 (2026-12-02): live chain feed + on-chain buy + claim.** Live market feed read from chain in-browser, on-chain BUY via burner wallet + pm-AMM SDK swap through a server-side `/api/rpc` proxy, claim from the frontend. Worker gate-check was PARTIAL (no worker buy/claim, PROGRESS-only commit); parent E2E close-out proved it live — fresh market created, burner BUY YES 10 mUSDC → 18.047745 shares, market resolved, claim flow executed, 11/11 txs err null. `useSwap` fixes found in the close-out: YES/NO ATAs auto-created, compute budget 400k → 800k. Full record: `DAY3-GATE-CHECK.md` + `PROGRESS.md`.

**Day 4 (2026-12-02): stream + trading UX, all live.** Keeper stream running (100+ markets settled by evening); feed fixes (local market decode, keeper-authority filter, ticking countdown, real vault Liq); claim fixes (hand-rolled send path, Claim All across all markets, per-card pending, button hides after claim); Positions tab; Sell YES/NO with holdings + 25%/50%/MAX chips; win/lose amounts in the Trade preview; numbered pagination; top tabs as separate pages; faucet SOL fix (prefilled faucet.solana.com link — pm-AMM faucet SOL reserve is empty); 429 retry with backoff + fast signature confirm. Fresh-browser E2E PASSED: buy $10 → 18.27 YES, sell half back for $4.94 mUSDC, market resolved NO. `PYTH_API_KEY` set on Vercel — settled rows show real resolve prices. Full record: `PROGRESS.md`.

**Traction (devnet, all on-chain, all verifiable on Solscan):** 100+ keeper markets settled (create → resolve → claim, every tx hash in `PROGRESS.md`); Lyso's own trade — 100 mUSDC in, won, claimed **133.09 mUSDC** on-chain; E2E browser trade + sell-back; pitch-video demo trade ($10 YES → 17.5195 shares). The only demo numbers on the site are labeled DEMO.

## Why the pm-AMM (not an order book, LMSR, constant-product AMM, or parimutuel)

FlashMarkets is a new 5-minute market every 5 minutes. That cadence is what makes the pm-AMM the only fit:

- **Order book:** a fresh market every 5 minutes starts with zero bids and zero asks. Nobody can trade until a market maker shows up — and no market maker will quote a market that lives for 5 minutes. The pm-AMM seeds liquidity at creation (50% / 50%), so the first trade is possible in the first second.
- **LMSR:** prices are set by a single loss-bound formula with no real liquidity pool and no fee revenue for the creator. It works for long-lived markets; for a 5-minute market it is a price curve with nobody on the other side and no one paid to keep it alive.
- **Constant-product AMM (x·y=k):** it prices a binary outcome as two tokens in a pool, so the YES price drifts with every trade and the pool can be drained on one side — the classic "price runs away" failure on short, lopsided windows. The pm-AMM prices outcomes from a dedicated prediction-market curve with bounded loss and a 2% swap fee (50% protocol / 50% creator), so the market stays tradeable to expiry and the creator is paid for seeding it.
- **Parimutuel:** no price until the market closes — you bet blind and split the pool. A 5-minute market needs a live, tradeable price the whole window (that's the product: trade the move as it happens, exit any time). Parimutuel gives you a lottery ticket, not a market.

The pm-AMM is therefore not a component we bolted on — it is the thing that makes a 5-minute market tradeable at all: instant liquidity at creation, a live price for the full window, creator fees that fund the keeper that creates the next market, and on-chain resolution (`resolveMarket` + `claimWinnings`) with no human in the loop. The keeper uses the SDK for the whole lifecycle — `createMarket` (seeded 50%), `resolveMarket` (Pyth EMA at expiry), `claimWinnings` (1 mUSDC per winning share), `claimLpResiduals` (creator residuals) — and the frontend trades through the same SDK (hand-rolled send path — see `app/src/app/hooks/useSwap.ts`). No mock, no off-chain order book, no simulated prices.

## Run (shell)

```bash
cp .env.example .env.local   # app
cp .env.example keeper/.env  # keeper (devnet only)
cd app && npm install && npm run dev
cd keeper && npm install && npm start
```

Devnet only. Never paste a mainnet wallet key anywhere. See `BUILD-BRIEF.md` §0–§2 before touching any market code.
