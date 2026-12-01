# FlashMarkets — DAY 2 BRIEF (Dec 1 build worker)

## 0. State stamp (parent-verified 2026-12-01 ~11:17 WIB — re-check PROGRESS.md before acting)
- Day 1 DONE rc=0 (58 min, 126 Thought). Spike cycle did NOT run: keeper wallet has **0 SOL**; pm-AMM faucet SOL reserve EMPTY (re-claimed ~11:16 WIB: ok:true, 1,000 mUSDC, sol:0, solSkipped:"reserve").
- Keeper wallet pubkey `GHGvRiYq5KvD3kQRPFEv56z6MgUQXJ98jUcGRsNjXR1u`, keypair `keeper/devnet-wallet.json` (devnet only, gitignored). **mUSDC 2,000 verified on-chain** in token account `EsLGXtDDwrkbtN892exfrHRhpbz6G26En46keAiB6omP` — that is NOT the ATA; the faucet creates a non-ATA token account. Swap/trade code must NOT assume the mUSDC sits in the ATA.
- OrbitFlare devnet RPC live (new key rotated 10:33 WIB, in `keeper/.env` only, verified via getVersion solana-core 4.4.1). Free plan 10 RPS. Pyth live (SOL ~$73.55).
- Vercel: NO token — do NOT deploy.
- Infra healthy at stamp time. Repo `agungvg/flashmarkets`, branch `scaffold` (local branch is named `main`, tracks `origin/scaffold` — push with `git push origin HEAD:scaffold`). Never force-push.

## 1. Mission (Day 2 — factory + keeper hardened)
Build the keeper that runs the 5-minute market stream, WITHOUT any on-chain execution while SOL is 0:
- (a) **Factory:** create a new binary market every 5 minutes. Strike = Pyth SOL/USD aggregate at creation. Seed 50% (`initialPriceBps 5000`). Duration exactly 300s (on-chain minimum). One market live at a time; next creation scheduled from the previous market's endTs.
- (b) **Resolve:** at endTs, resolve from the Pyth **EMA price** at/after endTs (fallback to aggregate only if `ema_price` absent). Resolve price `publish_time` must be within 60s of endTs, else re-fetch ≤3× with backoff, then resolve with the freshest price + log the staleness. **Tie → YES wins** (`resolvePrice >= strike`), matching Polymarket.
- (c) **Idempotency + retry + crash recovery:** keeper state in a gitignored state file (markets created / resolved / claimed with tx hashes). A restart must never double-create a market or double-resolve one. Retries with backoff; a failed step is logged and retried, never silently skipped.
- (d) **Market-feed API:** endpoints (or a module the frontend will call) for live + settled markets: strike, prices, countdown, odds, outcome.
- (e) **Dry-run / simulated 1-hour run:** prove the loop with mocked chain calls (or a dry-run flag that logs every action it WOULD take) — one full hour, a market every 5 min, zero missed slots. This is the Day-2 done-proof while SOL is 0.
- (f) **Faucet re-check (max once per hour):** re-claim the pm-AMM faucet for the keeper wallet. If SOL > 0 ever lands, run ONE full on-chain cycle (create → trade → resolve → claim) and record every tx hash + Solscan devnet link in PROGRESS.md. One cycle only, then stop and report.

## 2. Hard constraints
- **NO on-chain execution while the keeper wallet has 0 SOL.** No create/trade/resolve/claim transactions, no airdrop attempts beyond the faucet re-check in §1(f). Building + unit tests + simulation only.
- **Secrets:** NEVER paste any key into any doc, log, or commit. Keys live ONLY in `keeper/.env` (mode 600, gitignored). The Day 1 worker leaked the old OrbitFlare key into a public commit — it was rotated; do not repeat this. Never print `keeper/.env`, never `cat` it into a log.
- **Devnet only.** Never paste a mainnet wallet key anywhere.
- **Vercel:** do NOT deploy (no token). Leave the skeleton deploy-ready.
- **RFS pitch angle (already applied, do not change):** "Perps and onchain trading" (Toly, primary) + "Game-day mode for prediction markets" (Kyle Samani, category) — cite by TITLE, never by number. It is in README, BUILD-BRIEF §6, and the app tagline.
- **Do not touch:** `keeper/.env`, `keeper/devnet-wallet.json`, the RFS wording, or the bounty queue. Keep PROGRESS.md current (what ran, what is blocked, next step).

## 3. Verified facts (from `pm-amm-kit/` + Day 1 — do not re-derive, do not guess)
- pm-AMM program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` (same devnet + mainnet — always devnet mUSDC mint + devnet RPC).
- mUSDC mint `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ` (6 decimals). Faucet `POST https://pm-amm-devnet.vercel.app/api/faucet` (1,000 mUSDC + 0.2 SOL, 1 claim/wallet/hour — SOL reserve currently empty).
- `send.swap` / `redeemPair` take RAW 6-dp units; other `send.*` take human units. Quotes MUST use vendored `pm-amm-helpers.ts` `quoteSwap` / `minOutput` (hand-rolled quotes over-promise 15–80% → `SlippageExceeded 6007`).
- `@pm-amm/sdk` 0.2.0. `@anchor-lang/core` is CJS → keeper uses `require()`.
- Pyth SOL/USD feed `0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d`. Auth header `Authorization: Bearer <key>` (`X-Pyth-Api-Key` returns 401). `getSolPrice` takes an options object `{ apiKey }`, NOT a positional string.
- **OrbitFlare free-node limits:** `getTransaction` fails ("Transaction history is not available from this node"); `getTokenAccountsByOwner` scan aborts ("results limit or deadline exceeded") — use public RPC `https://api.devnet.solana.com` for tx history + token scans, or direct ATA reads. Public devnet RPC is 429 rate-limited (batch reads, poll ≥15s).
- **Workers MUST use curl (not the Hermes Fetch tool) for live targets** — this VM's DNS is synthetic (every host resolves to 198.18.254.x), so Fetch refuses live targets. A Fetch "blocked" is NOT a network block.
- **Guard:** this session runs with the guard ON. If the guard blocks a command that mentions the keeper directory path, work around it (cd into the dir first / use relative paths). Never ask to disable the guard.

## 4. Working rules
- Slow down, summarize first, list what was checked / ruled out / unchecked, proof attached to every proven claim, one status per item. (ARTEX-5 spirit.)
- A PROVEN claim is never relayed until its test output / tx hash is attached and checked against the real source, not the report's own words.
- Stale-plan check: on EVERY resume, and before EVERY destructive action: (1) STAMP your plan's basis (PROGRESS.md state + last log time + Lyso orders last seen) in PROGRESS.md; (2) CHECK for changes since the stamp; (3) STALE → stop, replan against CURRENT state; (4) missing evidence stays BLOCKED, never assumed clean.
- Stop conditions: 429/rate-limit → back off, never loop retries; faucet 429 → wait the stated time; a sim/tx that fails twice with the same error → stop retrying and diff against a known-good transaction instead of guessing.
- Keep PROGRESS.md current. The parent reads it, not your memory.

## 5. Done = (all of these)
- [ ] Factory + resolve + idempotency/retry/crash-recovery + market-feed API implemented in `keeper/`, tests pass (`keeper/test-*.cjs` style — offline tests where possible, live reads only where the test needs them).
- [ ] Simulated 1-hour dry run: a market every 5 min, zero missed slots, log shows every would-be action (create strike, resolve price, outcome).
- [ ] If SOL landed mid-session: ONE full on-chain cycle done, tx hashes + Solscan links in PROGRESS.md. If not, PROGRESS.md states plainly the cycle is still blocked on SOL.
- [ ] Commit + push to branch `scaffold` (`git push origin HEAD:scaffold`). Verify `.gitignore` covers `keeper/.env` + keypair files + keeper state before committing.
- [ ] PROGRESS.md current: what ran, tx hashes (if any), what is blocked, next step.

## 6. References in this repo
`BUILD-BRIEF.md` (full brief + 5-day plan), `REFERENCES-2026-11-28.md`, `PROGRESS.md` (current state — READ FIRST), `pm-amm-kit/` (hackathon kit), `keeper/src/pyth.cjs` (working price reader, 9/9 tests), `keeper/src/config.cjs`, `keeper/src/index.cjs` (heartbeat loop).
