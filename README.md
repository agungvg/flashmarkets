# FlashMarkets

A new 5-minute SOL-price prediction market every 5 minutes, created and auto-resolved by machines. No human in the loop.

Built on the [pm-AMM](https://predict-pm-amm.dev) prediction-market engine (Solana devnet) for the **Solana Perps & Prediction Markets hackathon, Dec 1–5, 2026**.

**Positioning:** Solana [Requests for Startups](https://solana.com/request-for-startups) — **"Perps and onchain trading"** (primary, proposed by Toly) + **"Game-day mode for prediction markets"** (category, Kyle Samani). See `BUILD-BRIEF.md` §6.

- **App:** Next.js frontend — live market, one-tap YES/NO via burner wallets, claim, leaderboard. See `app/`.
- **Keeper:** Node service that creates a market every 5 minutes (strike = Pyth SOL price at creation) and resolves it at expiry from the Pyth price. See `keeper/`.
- **Build brief:** `BUILD-BRIEF.md` — the Dec 1 build worker's full brief (facts, gotchas, 5-day plan, submission checklist).

## Status

**Scaffold (2026-11-28, pre-hackathon prep).** Shell only — placeholder UI, keeper heartbeat loop, no market logic yet. The build starts Dec 1; Day 1 is the pm-AMM quickstart spike (full create → trade → resolve → claim cycle on devnet).

**Day 1 (2026-12-01): worker finished rc=0** — spike did NOT run: blocked on devnet SOL (~0.05 SOL/market, all faucets dry). Fix queued for Day 2. Pyth live, OrbitFlare RPC verified OK, Vercel deploy still pending.

**Day 2 (2026-12-01): keeper live on devnet — 8 markets, all closed.** First market created 12:44:54 WIB (strike $73.4075, resolved YES $73.4339); run 2 completed 6 more 315s cycles (M2–M7, all YES on Pyth EMA) + market 8 closed in the parent close-out. 22/22 market txs verified on-chain (create/resolve/claim). mUSDC 2,600 → 3,899.999987 (faucet +1,000, seeds −400, winnings redeemed +650 after the claim-order fix). Gate-check verdict PARTIAL (stream ~40 min, not the ≥1h bar; 3 src files were missing from the repo — fixed in the close-out). Full record: `DAY2-REPORT.md` + `PROGRESS.md`.

## Why the pm-AMM (not an order book, LMSR, constant-product AMM, or parimutuel)

FlashMarkets is a new 5-minute market every 5 minutes. That cadence is what makes the pm-AMM the only fit:

- **Order book:** a fresh market every 5 minutes starts with zero bids and zero asks. Nobody can trade until a market maker shows up — and no market maker will quote a market that lives for 5 minutes. The pm-AMM seeds liquidity at creation (50% / 50%), so the first trade is possible in the first second.
- **LMSR:** prices are set by a single loss-bound formula with no real liquidity pool and no fee revenue for the creator. It works for long-lived markets; for a 5-minute market it is a price curve with nobody on the other side and no one paid to keep it alive.
- **Constant-product AMM (x·y=k):** it prices a binary outcome as two tokens in a pool, so the YES price drifts with every trade and the pool can be drained on one side — the classic "price runs away" failure on short, lopsided windows. The pm-AMM prices outcomes from a dedicated prediction-market curve with bounded loss and a 2% swap fee (50% protocol / 50% creator), so the market stays tradeable to expiry and the creator is paid for seeding it.
- **Parimutuel:** no price until the market closes — you bet blind and split the pool. A 5-minute market needs a live, tradeable price the whole window (that's the product: trade the move as it happens, exit any time). Parimutuel gives you a lottery ticket, not a market.

The pm-AMM is therefore not a component we bolted on — it is the thing that makes a 5-minute market tradeable at all: instant liquidity at creation, a live price for the full window, creator fees that fund the keeper that creates the next market, and on-chain resolution (`resolveMarket` + `claimWinnings`) with no human in the loop. The keeper uses the SDK for the whole lifecycle — `createMarket` (seeded 50%), `resolveMarket` (Pyth EMA at expiry), `claimWinnings` (1 mUSDC per winning share), `claimLpResiduals` (creator residuals) — and the frontend will trade through the same SDK. No mock, no off-chain order book, no simulated prices.

## Run (shell)

```bash
cp .env.example .env.local   # app
cp .env.example keeper/.env  # keeper (devnet only)
cd app && npm install && npm run dev
cd keeper && npm install && npm start
```

Devnet only. Never paste a mainnet wallet key anywhere. See `BUILD-BRIEF.md` §0–§2 before touching any market code.
