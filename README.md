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

## Run (shell)

```bash
cp .env.example .env.local   # app
cp .env.example keeper/.env  # keeper (devnet only)
cd app && npm install && npm run dev
cd keeper && npm install && npm start
```

Devnet only. Never paste a mainnet wallet key anywhere. See `BUILD-BRIEF.md` §0–§2 before touching any market code.
