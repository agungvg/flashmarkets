# FlashMarkets Day 2 — RESUME (fresh launch after VM replacement #54)

## Why this brief exists
VM replacement #54 (2026-12-01 ~13:06 WIB) killed the Day 2 worker (Dahl, launched
11:56, bouncer 233438) mid-run. Its session is wiped — resume is impossible, so this
is a FRESH launch that continues Day 2 from the on-disk state. You own the Solana
slot (reserved for FlashMarkets; the other local slot is the SynFutures auth-pass
relaunch from main chat — do not take a third slot).

## What is already done (do NOT redo — verify and record)
- **First live market cycle COMPLETE on-chain.** Market
  `Hbt2D6gAnNGf7XQ932bdDZsfppLjxjHHeMVyPJuAYdea`, strike $73.4075, seed 50 mUSDC.
  Create tx `3dCPMF7KaeJB1M2QxMyVWAHjUpac1C9r6piAGsxnhfMTpjCeZKnuKUYv43ctqDnZDr23w3mxf12sv6ojr3aNCrBr`
  (slot 528204712, InitializeMarket). Resolved YES 12:54:51 WIB — resolvePrice Pyth
  EMA $73.4339, resolve tx
  `3ou39o5Lr5jYAbmWARHsWdFfW6MdpFeXvbBaUPjEMpkV3g5VuTaZfAVtT1ZkmLXvpfwiDrGwKDBBEnbkGwLixx2A`
  (winningSide 1, parent-verified). Claimed by the parent ~13:13 WIB via the Engine's
  claimActive: claimWinnings returned program error 0x1776 (no winning shares held —
  expected, keeper only holds the LP seed), claimLpResiduals tx
  `hSSTib2tAoVYkpYaeFGdSQqP2TvBhEc2eALTLQtkCHfCoN62pFgy3gu5h8ZfyhoaVYCVfP6J1w4zQPMiF9rSH4g`
  (verified on-chain: err null, slot 528211786, log `Claimed: yes=49999999,
  no=50000000`). Market is archived in `keeper/state/keeper.json` history (13
  entries: 12 fakes + this 1 real).
- **5 duration-bisect test markets cleaned up by the parent** (~13:04 WIB): all
  resolved YES + claimLpResiduals all OK (seed recovered). Tx hashes are in
  PROGRESS.md (Day 2 section). Their PDAs: 599s AnH8iXZw…, 450s 4RPDYtz…, 360s
  81g8YCum…, 330s 7S2yCxNa…, 315s 9So5pog1… — do not touch them again.
- **Parent fixes in the working tree (uncommitted — you commit them at finish):**
  `keeper/src/core.cjs` — claimActive treats 0x1776 as "no winning shares held"
  (log + continue to residuals + mark claimed; other claim errors still throw and
  retry). Proven live on the first market's claim above. `keeper/src/chain.cjs` —
  maybeFaucet state-clobber fix (fresh-read merge + atomic write) + claimLpResiduals
  dep. `keeper/src/config.cjs` — default duration now **315** + explicit
  initialPriceBps 5000. `keeper/src/index.cjs` — dry-run uses a temp state file.
  Offline tests 25/25 pass after all fixes (core 7/7, state 4/4, market-feed 5/5,
  pyth 9/9).
- **Duration: use 315s, NEVER 300, NEVER 600.** The on-chain minimum is in
  (305, 315] seconds (300 and 305 fail with InvalidDuration 6012; 315 works).
  `keeper/.env` already says `MARKET_DURATION_SECS=315` and the config default is
  315. Do not "fix" this back to 300.
- **Chart is LIVE on the site** (parent, commit 5938448): `app/src/app/live-price.tsx`
  fetches real SOL-USD 1m candles from Coinbase Exchange, draws the real line +
  strike line, live SOL now + S−K, refresh 15s. Do not touch the app unless a
  market-feed bug is yours to fix. Do NOT deploy to Vercel.
- **Mobile fix verified live** ~13:01 WIB (fm-live-grid in served HTML).

## Your scope (in order)
1. **Verify the parent's claim** (resolve + residuals txs above) against the public
   RPC (`https://api.devnet.solana.com` — OrbitFlare free node cannot do
   getTransaction). Record the verified result in PROGRESS.md.
2. **Clean the state file** (`keeper/state/keeper.json`): strip the 12 FAKE history
   entries (marketId 1, 2… / "fakeMarket1" — left by an early dry-run that polluted
   the live file). Keep the 1 REAL entry (Hbt2D6g…). The keeper is dead, so no
   in-memory state can re-write the fakes. Verify the file parses and the real
   entry + `nextCreateTs` survive.
3. **Check balances** (public RPC): keeper wallet
   `GHGvRiYq5KvD3kQRPFEv56z6MgUQXJ98jUcGRsNjXR1u` — SOL + mUSDC (token account
   `EsLGXtDDwrkbtN892exfrHRhpbz6G26En46keAiB6omP`, NOT the ATA). Settle the seed
   accounting: the residuals log claimed yes=49,999,999 + no=50,000,000 micro-mUSDC
   — reconcile against the wallet balance and state how much mUSDC one 315s market
   costs net. Faucet re-check max 1/hour.
4. **Run the keeper stream at 315s** (real mode, `node src/index.cjs`, in 180s
   `timeout` chunks you relaunch — the loop is the proof). Target: **≥1 hour of
   continuous 315s markets, zero missed slots**, every cycle create → resolve →
   claim with tx hashes logged. If a cycle fails twice with the same error, stop
   retrying it and diff against a known-good tx (the create/resolve/claim txs
   above) instead of guessing.
5. **Commit + push everything to branch `scaffold`** (never force-push; local branch
   `main` tracks `origin/scaffold`, push with `git push origin HEAD:scaffold`):
   `keeper/src/*.cjs` (currently untracked), the parent's modified files
   (config.cjs, chain.cjs, index.cjs, core.cjs), PROGRESS.md. Do NOT commit scratch
   files (`keeper/resolve-test-markets.cjs`, `keeper/claim-active.cjs`, Day 1
   scratch `airdrop-sol.cjs`, `check-*.cjs`, `faucet-*.cjs`, `new-wallet*.cjs`,
   `print-env*.cjs`, `spike-no-airdrop.cjs`, `keeper/keeper/`). Verify before every
   commit: no secret in the diff (Pyth key + OrbitFlare key live ONLY in
   `keeper/.env`, mode 600, gitignored — never paste them into any doc/log).
6. **Finish report** (your final message + PROGRESS.md): cycles completed, every tx
   hash + Solscan devnet link, balances before/after, any error and how it was
   fixed. When you finish, the Solana slot returns to the bounty queue — say so
   explicitly so main chat can fill it.

## Constraints (non-negotiable)
- Devnet only. Secrets only in `keeper/.env`. No Vercel deploy by you.
- Use **curl** for live HTTP targets, never the Hermes Fetch tool (this VM's DNS is
  synthetic — Fetch refuses live targets; a Fetch "blocked" is NOT a network block).
- AnchorProvider `sendAndConfirm` hangs on WebSocket here — the monkey-patched
  HTTP `getSignatureStatuses` polling in `chain.cjs` is what works; do not revert it.
- 429 → back off, never loop. Same tx/sim error twice → diff against a known-good tx.
- Honest traction only: report devnet numbers as devnet numbers with Solscan links;
  never invent users/volume. Demo UI values stay DEMO-labeled.
- ARTEX-5 (in every brief): slow down; summarize scanner output first; list what
  was checked / ruled out / unchecked; proof attached to every proven candidate;
  one status per candidate.
- You submit NOTHING to any platform. The report + committed code is the deliverable.
