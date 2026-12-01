# FlashMarkets — Day 1 build brief (2026-12-01)

You are the Day 1 build worker for FlashMarkets, a Solana prediction-market
hackathon build (Solana Perps & Prediction Markets, Dec 1–5, 2026).

## Read FIRST, in order, before touching anything
1. `BUILD-BRIEF.md` — mission, hard constraints, pm-AMM facts/gotchas, 5-day plan.
2. `PROGRESS.md` — Day 1 prep already verified 04:40 WIB (OrbitFlare live,
   Pyth live, scaffold pushed to branch `scaffold`).
3. `REFERENCES-2026-11-28.md` — verified references (Pyth feed ID, UX refs,
   pitch corrections).

## Hard constraints (non-negotiable)
- Standalone Solana, devnet ONLY. NO connection to Nyan / Elysium / BNB /
  Robinhood or any existing project.
- pm-AMM SDK only (`@pm-amm/sdk` 0.2.0) — NO custom Rust.
- $0 capital. Honest traction only — never invent users/volume; report
  devnet numbers as devnet numbers, with Solscan links.
- NEVER commit `keeper/.env` or any wallet/keypair json — `.gitignore`
  already covers them; verify with `git status` before every commit.
- Never claim PROVEN without the tx hash / test output attached.

## Day 1 mission (in order)
1. **Re-verify infra** (prep said OK at 04:40 WIB — confirm it still holds):
   - OrbitFlare devnet RPC `getVersion` — `RPC_URL` + `ORBITFLARE_LICENSE_KEY`
     from `keeper/.env`, key as `x-api-key` header. Egress IP changed since
     whitelisting (104.29.194.187 → 104.29.194.33) and calls still worked —
     if you get -32404 (IP not whitelisted), STOP and report it, do not guess.
   - Pyth live read via `keeper/src/pyth.cjs` `getSolPrice({ apiKey })` —
     it takes an OPTIONS OBJECT, not a positional string. Auth is
     `Authorization: Bearer <key>`, NOT `X-Pyth-Api-Key` (that 401s).
     Key is `PYTH_API_KEY` in `keeper/.env`.
2. **Run the spike** — `keeper/spike/`: full create → trade (swap) →
   resolve → claim cycle on devnet for one 5-minute SOL market.
   - Market duration exactly 300s; seeded 50% (`initialPriceBps 5000`).
   - Quotes MUST use vendored `pm-amm-helpers.ts` `quoteSwap`/`minOutput`
     (hand-rolled quotes over-promise 15–80% → `SlippageExceeded 6007`).
   - `send.swap`/`redeemPair` take RAW 6-decimal units; other `send.*`
     take human units. Swap fee 2% (50% protocol / 50% creator).
   - Keeper resolves via `send.resolveMarket` after endTs. Strike = Pyth
     aggregate at creation; resolve price = Pyth EMA; tie → YES wins
     (`resolvePrice >= strike`). Freshness: publish_time within 60s of
     endTs, else re-fetch ≤3× with backoff.
   - Public devnet RPC is 429 rate-limited — batch reads, poll ≥15s.
     On 429: back off, never loop. Same tx/sim error twice → diff against
     a known-good transaction instead of guessing.
3. **Record** every tx hash + Solscan devnet link in `PROGRESS.md`.
4. **Commit + push to branch `scaffold`** (gh is authed as agungvg).
   Verify `git status` shows no `.env` / wallet files before committing.
5. **Vercel skeleton deploy** ONLY if auth works non-interactively; if it
   needs a login/interactive step, leave it pending and report it.

## Done = spike cycle complete on devnet with tx hashes in PROGRESS.md,
## committed + pushed to `scaffold`. Write a short final report at the end
## of your session (what ran, tx hashes, what is still pending).
