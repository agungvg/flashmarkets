# FlashMarkets — BUILD BRIEF (Dec 1 build worker)

**Hackathon:** Solana Perps & Prediction Markets, Dec 1–5, 2026 (5 days).
**Builder:** Lyso (@agungvg, solo + AI agents). **Repo:** https://github.com/agungvg/flashmarkets (public).
**Concept:** a new 5-minute SOL-price prediction market every 5 minutes, created and auto-resolved by a keeper, tradeable in one tap via burner wallets, with a leaderboard.
**Stack:** pm-AMM SDK only — **NO custom Rust, NO Anchor program of our own.**
**Status at brief time (2026-11-28):** scaffold only (Next.js shell + keeper skeleton, no market logic). Build starts Dec 1.

## 0. Hard constraints (never break these)

1. **Standalone Solana only.** No connection to Nyan, Elysium, BNB, Robinhood, or any existing Lyso launch. No link, no shared wallet, no shared contract.
2. **Devnet only.** All markets, money, and wallets are devnet test money (mUSDC + devnet SOL). Never paste a mainnet wallet's secret key anywhere. Never run the keeper or the app against mainnet.
3. **pm-AMM is CORE, not a side feature.** Every trade is a pm-AMM swap; the factory + keeper + auto-resolution + leaderboard is the product, the pm-AMM is the engine. If the pitch reads as "a frontend on someone else's AMM", we lose — lead every pitch/README line with the machine: *a market every 5 minutes, created and resolved by machines, no human in the loop.*
4. **Honest traction only.** Never invent users, volume, or partnerships. Report devnet numbers as devnet numbers, with Solscan links.
5. **No paid steps.** $0 capital. Faucet money + free OrbitFlare RPC (claim Dec 1, see §6).

## 1. Facts (verified 2026-11-27, from `pm-amm-kit/` in this repo dir)

| | |
|---|---|
| pm-AMM program ID | `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` (same devnet + mainnet — always pass devnet mint + devnet RPC) |
| Devnet mUSDC mint | `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ` (6 decimals) |
| Devnet RPC (default) | `https://api.devnet.solana.com` (rate-limited, 429 — see §2) |
| Faucet | `POST https://pm-amm-devnet.vercel.app/api/faucet` `{"wallet":"<pubkey>"}` → 1,000 mUSDC + 0.2 devnet SOL, 1 claim/wallet/hour (429 tells you how long to wait; do NOT loop on it) |
| Reference app | https://pm-amm-devnet.vercel.app — market page `/market/<marketId>` (numeric id, not PDA) |
| Market duration | **exactly 300 s** (on-chain minimum; our cadence is 300 s) |
| Seed price | 50% (`initialPriceBps: 5000`) |
| Swap fee | 2% on the USDC leg (50% protocol DAO / 50% market creator); YES↔NO is free |
| Resolution | **Manual, by the market creator** (`send.resolveMarket(market, "yes" | "no")` after `endTs`). There is no oracle — the keeper IS the resolver. |
| SDK | `npm i @pm-amm/sdk @solana/web3.js @anchor-lang/core @solana/spl-token` |
| Full API reference | `pm-amm-kit/llms.txt` (complete, machine-readable) + `pm-amm-kit/hackathon.md` (entry point) |

Key SDK calls (see `llms.txt` for exact signatures):
- `PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT)` — signing client.
- `client.send.createMarket({ name, durationSecs: 300, initialPriceBps: 5000, depositUsdc: 50 })` → `{ marketId, marketPda, signature }`.
- `client.send.swap(market, "usdcToYes" | "usdcToNo" | ..., amountInMicro, minOutputMicro)` — swap takes **RAW 6-dp units** (`5_000_000` = 5 mUSDC); `send.*` otherwise takes **human** units.
- `client.send.resolveMarket(market, "yes" | "no")` — authority-only, after `endTs`.
- `client.send.claimWinnings(market)` — 1 mUSDC per winning token. `market.winningSide`: 0 unresolved, 1 YES, 2 NO.
- `client.fetchAllMarkets(443)` — 443 filters to the current Market layout; devnet holds ~46 expired test markets, filter on `endTs` / `resolved`.

## 2. Gotchas (read before debugging — all from the kit)

- **Node + ESM:** `@anchor-lang/core` is CJS; `import { … } from "@pm-amm/sdk"` under raw Node ESM fails on `BN`. Keeper uses `require()` (`.cjs`) — see `keeper/src/index.cjs`. Next.js (bundler) is fine.
- **Quotes & `minOutput`:** NEVER hand-roll quotes. Use vendored `app/src/lib/pm-amm/pm-amm-helpers.ts` — `quoteSwap(market, direction, amountIn)` (2% fee included) + `minOutput(quote)` (1% slippage). Stored reserves date from `lastAccrualTs`; quoting them raw over-promises 15–80% and the swap fails with `SlippageExceeded (6007)`. `estimateSwapOutput` covers buys only and ignores the fee.
- **`ix.swap` needs BOTH YES and NO token accounts** of the user, whatever the direction (else `AccountNotInitialized (3012)`). `send.swap` creates them — prefer `send.*`.
- **Public devnet RPC = rate-limited (429).** Batch reads (`fetchMarkets` in helpers, `getMultipleParsedAccounts`), poll every ≥ 15 s, pause when the tab is hidden. Back off on 429, never hammer.
- **Browser `Buffer`:** Next.js has a polyfill; if a Vite/plain path is ever used, polyfill first.
- **One copy of web3.js:** peer deps — two copies break `PublicKey instanceof`.
- **Market names:** 1..64 bytes. Keep names short: `SOL > $X · HH:MM UTC` style.
- **Creating a market costs ~0.04–0.05 SOL** (rent + fees). Keeper wallet must hold devnet SOL; top up via faucet (1/hour) — plan funding before Day 4's all-day run.

## 3. Product spec (what "done" looks like)

**The loop (every 5 min, 24/7 during the hackathon):**
1. Keeper reads Pyth SOL/USD price → strike = current price at creation.
2. Keeper creates binary market `"Will SOL be above $X in 5 minutes?"`, 300 s, seeded 50%, deposit 50 mUSDC (tune on Day 1 spike if rent/fee reality differs).
3. Traders buy YES/NO in one tap with burner wallets (auto-funded 1,000 mUSDC + 0.02 SOL, no install).
4. At `endTs`, keeper resolves from the Pyth SOL price at expiry, then winners claim.
5. Next market is already live. Leaderboard updates every market (most wins, best streak, most volume — off-chain from indexed on-chain reads; a simple "recent winners" list is the cut).

**Resolution rules (decided 2026-11-28, from `REFERENCES-2026-11-28.md` §C — do not change without a parent decision):**
- **Strike** = Pyth aggregate price (`price.price`) at creation time.
- **Resolve price** = Pyth **EMA price** (`price.ema_price`) at/after `endTs` — EMA is time-weighted, so a final-second wick cannot decide the market (same reason Polymarket resolves on TWAP). Fall back to the aggregate price only if `ema_price` is absent.
- **Tie rule: YES wins on a tie** (`resolvePrice >= strike` → YES), matching Polymarket. State it in the README and on the market page — never leave it ambiguous.
- **Freshness:** the resolve price's `publish_time` must be within 60 s of `endTs`; if stale, re-fetch up to 3 times with backoff, then resolve with the freshest available and log the staleness. Never resolve on a price older than the market itself.
- **Record everything:** strike, resolve price, both publish times, and the tx hash go in the keeper state file and on the status page, so any resolution is re-checkable from Hermes data alone.

**Frontend (Next.js, Vercel):** live market front and center with countdown + YES price, one-tap YES/NO, claim button, just-settled market, leaderboard, keeper-health status line. Burner wallet auto-funded on first load.
**Keeper (Node, runs on a server/VM during judging):** create → wait → resolve → next, with idempotency (one market per 5-min slot, resolve-once — a state file recording marketId per slot), retry with backoff, crash recovery (on restart: resolve any ended-but-unresolved markets it owns, then resume the cadence), and a health endpoint/status page showing last creation, last resolution, and any missed slot.

**Cuts if short (in this order):** leaderboard → simple "recent winners" list; chart → price as a number + countdown; multi-outcome → binary only (already the plan).

## 4. Five-day plan (Dec 1–5)

- **Day 1 — Spike + skeletons.** (a) FIRST: create a Pyth API key at https://app.pyth.com/signup (Pyth Terminal signup — free trial included per docs, paid plans from $500/mo for ongoing use; trial length/card requirement unverified, check at signup; Jupiter Price API v3 is the verified free fallback if the trial is blocked — see `REFERENCES-2026-11-28.md` §B) and set `PYTH_API_KEY` — Hermes returns 401 without it, the keeper cannot read any price (verified Nov 28). (b) Run `keeper/spike/` quickstart: full create → trade → resolve → claim cycle on devnet, record every tx hash + Solscan link in `PROGRESS.md`. (c) Read the Pyth SOL/USD price off-chain via `@pythnetwork/hermes-client` — feed ID `0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d` (verified live Nov 28, see `REFERENCES-2026-11-28.md` §B). (d) Repo + Vercel skeleton live (deploy the shell, confirm the URL loads). **Day-1 done =** full cycle proven on-chain + Vercel URL live + Pyth price readable.
- **Day 2 — Factory + keeper hardened.** Strike-from-Pyth at creation, resolve-from-Pyth at `endTs`, idempotency + retry + crash recovery, market-feed API (live + settled). **Done =** keeper runs 1 hour unattended creating + resolving every 5 min with zero missed slots.
- **Day 3 — Frontend.** Live market view + countdown, one-tap YES/NO (burner), claim, leaderboard. **Done =** a fresh browser (no wallet installed) can open the URL, get funded, trade, and claim.
- **Day 4 — Live + traction.** Keeper live on devnet all day (the market stream IS the demo); end-to-end test; traction push: X post, Solana hackathon Discord, invite real testers to trade the live stream. Record every real devnet trade with links. **Done =** 24h-ish unbroken market stream + real testers trading.
- **Day 5 — Ship.** Pitch video ≤ 3 min filmed against the LIVE market stream, tech walkthrough ≤ 3 min, README, submission (public repo + deployed devnet URL + videos). **Done =** submitted + submission receipt saved.

## 5. Submission checklist (confirm Dec 1 when the form opens)

- [ ] Public GitHub repo (mandatory in practice)
- [ ] Deployed devnet URL with burner wallets (judges trade in one tap)
- [ ] Pitch video ≤ 3 min (first 30 s: the machine, not the UI)
- [ ] Tech walkthrough ≤ 3 min (architecture, Solana integration, design decisions)
- [ ] README: what it is, how to run, live links, devnet program/tx links on Solscan
- [ ] OrbitFlare RPC claimed Dec 1 (free Developer plan, no card — sign up + Discord ticket)
- [ ] Traction evidence: real devnet trades from real testers, reported as devnet numbers with Solscan links

## 6. Prizes / rubric (why this shape)

Main track $100,000 (1st $50k / 2nd $30k / 3rd $20k, judged by Solana Foundation, no published rubric). PREDICT pm-AMM bounty: **$1,000 INVESTMENT + Spark support to raise up to $25,000 on Backable**. Its rubric weights **Traction heaviest** (real on-chain users/trades/volume/fees — "show us the numbers"), then Why pm-AMM, Narrative, Depth of integration, Product today, Standalone potential. pm-AMM must be CORE. CORRECTION (verified Nov 28, see `REFERENCES-2026-11-28.md` §F): Polymarket DOES run 5-minute crypto windows — the gap is **no 5-minute market on Solana, and no on-chain AMM 5-minute market**. Pitch it that way, never claim 5-min is new globally. (Kalshi/CFTC shortest is still 15 min.) That gap + Solana's <400 ms finality is the "why Solana" answer in one sentence.

**Pitch angle — Solana Requests for Startups (Lyso tap 2026-12-01, "Y pakai").** Frame FlashMarkets under the Foundation's [Requests for Startups](https://solana.com/request-for-startups) (published 9 Nov 2026, 11 ideas): PRIMARY **"Perps and onchain trading"** — "Build perp exchanges, trading apps, or infrastructure that attract traders and keep them coming back" (proposed by Toly); CATEGORY **"Game-day mode for prediction markets"** (Kyle Samani). Say it honestly: the game-day item is sports/game-day, ours is SOL-price prediction — so the perps/trading item is the pitch anchor, prediction markets the category. Use this framing in the README, the app tagline, and the pitch video. NOTE (verified live 2026-12-01): the screenshot Lyso sent numbers these #7/#11, but the live page lists them 11th and 4th — cite items by TITLE, never by number.

## 7. Working rules

- **Slow down, summarize first, list what was checked / ruled out / unchecked, proof attached to every proven claim, one status per item.** (ARTEX-5, Lyso standing rule — canonical copy in the Hermes shared dir; apply the spirit here: no claim without its tx hash, log line, or screenshot.)
- **A PROVEN claim is never relayed until its test output / tx hash is attached and checked against the real source, not the report's own words.** A sketch, plan, or un-run test is UNPROVEN.
- **Stale-plan check** (Lyso order 2026-11-26): on EVERY resume, and before EVERY destructive action (submit / file / paid call / approval): (1) STAMP what your plan is based on (PROGRESS.md state + last log time + Lyso orders last seen) in PROGRESS.md; (2) CHECK for changes since the stamp (new Lyso messages, new files, queue changes); (3) STALE → stop, replan against CURRENT state, record the replan — never execute or submit from a stale plan; (4) missing evidence stays BLOCKED, never assumed clean.
- **Stop conditions:** 429/rate-limit → back off and do other work, never loop retries; faucet 429 → wait the stated time; a sim/tx that fails twice with the same error → stop retrying and diff against a known-good transaction instead of guessing.
- **Keep PROGRESS.md current** (what ran, tx hashes, what is blocked, next step). The parent reads it, not your memory.
- **Local slot:** the Dec 1 build worker needs a local slot — coordinate with the parent before launching; do not assume a free slot.

## 8. Scaffold map (what exists now, 2026-11-28)

- `app/` — Next.js shell: placeholder live-market page, `/api/health`, devnet constants in `src/lib/constants.ts`, vendored kit in `src/lib/pm-amm/` (`pm-amm-helpers.ts`, `burner.ts`, `useBurnerWallet.ts`). No market logic yet.
- `keeper/` — Node CJS skeleton: `src/config.cjs` (env parsing), `src/index.cjs` (heartbeat loop, NO chain calls), `spike/` (vendored quickstart = Day-1 spike starting point, NOT run yet).
- `REFERENCES-2026-11-28.md` — best references, verified live Nov 28: pm-AMM SDK current (0.2.0), Pyth SOL/USD feed ID + the 401/API-key finding, Polymarket/Strikepit UX patterns, Colosseum winning patterns, OrbitFlare claim steps. Corrects the Nov 27 "no 5-min contract anywhere" claim (Polymarket has 5-min; the gap is Solana-native/on-chain).
- `pm-amm-kit/` — the pm-AMM hackathon kit as received (read-only reference).
- `.env.example` — every env var the app + keeper need (copy to `.env.local` / `.env`, never commit secrets; keeper keypair is devnet-only and gitignored).
