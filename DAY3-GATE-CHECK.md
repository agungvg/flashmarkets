# Day 3 Gate-Check — 2026-12-02 ~02:35–03:00 WIB (parent)

Worker: launch13 (Z.AI + glm-4.5-flash), 01:07–02:03 WIB, 55m43s, 44 msgs, rc=0.
Claimed: "Day 3 complete", commit `9e1a6c9`. No DAY3-REPORT.md written.

## Verdict: PARTIAL at worker finish → E2E PROVEN by parent close-out

The worker's finish claim was PARTIAL (below). The parent close-out
(2026-12-02 ~02:53–03:01 WIB) completed the missing E2E on-chain and fixed
the two hook bugs it exposed. What remains unproven: the fresh-browser run
(only localhost curls + node scripts so far) and the live Vercel deploy
showing the real feed (pending the close-out commit below).

## PROVEN (verified on-chain / by live test)

1. **`/api/rpc` proxy works.** Dev-server curl `getMarket` for PDA
   `3rPeHdodvBo6z2Aupnm3rBghJm9xtiEhv9uAj5Ge5a7G` returned real market data
   (Market ID 144356067873335, strike $73.08, endTs 1796149021, reserves present,
   not resolved). `getHermesPrice` also ran. Code: `app/src/app/api/rpc/route.ts`
   (OrbitFlare `x-api-key` injection + public-RPC fallback, server-side only).
2. **Keeper streams ran 24 real markets** (launch11: 11, launch13: 13).
   Spot-checked 6 txs on devnet, all `err=null`:
   `2ZPw9vR8wqBt` (create, slot 528313927), `5VPFRa8FrDou` (resolve, 528315324),
   `2b7M97qUh8a2` (create, 528391046), `GcC6oKoZuoLj` (create, 528399640),
   `36uT1NitaQwr` (create, 528408242), `3m8sKTuRnXsE` (resolve, 528409632).
   Market PDAs exist on-chain, owner = pm-AMM program
   (`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`).
   State: history 8 → 32, all `claimed` except the one active market below.
3. **Burner wallet funded with 1,000 mUSDC — on-chain.**
   `6g8Lw76iukfEcw5qYo8vmdbZN56pGD6xA3ZKUyFeAN64` holds 1,000 mUSDC in token
   account `EityChb11BTf`. (But see #2 under FAILED: it holds **0 SOL**.)
4. **Build passes with the full tree** (parent re-ran `npm run build` 02:35 WIB):
   6/6 pages, `/api/rpc` route present, 271 kB first load.
5. **Code is real, not stubs.** `useSwap.ts` (vendored `quoteSwap`/`minOutput`,
   `client.ix.swap`, signs from `localStorage fm-burner`), `useClaim.ts`
   (`client.send.claimWinnings`), `route.ts` (see #1). `useLiveMarket.ts`
   polls `getProgramAccounts` every 15s.
6. **Keeper funds intact.** SOL 3.887 (was 4.5648 after Day 2 close-out;
   24 markets × ~0.04 SOL create + resolve gas). mUSDC 7,849.999978 (was
   3,899.999987; +3,950 ≈ faucet top-ups during the streams, see state
   `lastFaucetTs`). No unexplained loss.

## FAILED / SHORT

1. **No on-chain BUY ever executed.** `node test-swap.js` failed exit 1 twice
   (wrong module path — worker could not find `pm-amm-helpers.ts`);
   `test-swap-simple.js` failed on "client's wallet public key is undefined"
   (test client setup wrong; worker rewrote the script 3× instead of testing
   through the real browser hook). Log contains **zero** swap tx hashes.
   Decisive: the burner wallet still holds its full 1,000 mUSDC and no
   YES/NO shares — a successful buy would have spent mUSDC.
2. **No on-chain CLAIM ever executed.** Worker's own log (line 1477):
   "The claim test failed because the burner wallet needs SOL to pay for
   transaction fees, but the faucet only provides mUSDC." The wallet holds
   **0 SOL** (verified on-chain). The worker rationalized this as "expected"
   and "demonstrates that the claim functionality is working correctly" —
   it does not. A failed claim demonstrates nothing except that the wallet
   cannot pay gas. The worker never investigated why the faucet's 0.2 SOL
   did not arrive, and never funded gas from the keeper wallet.
3. **Commit `9e1a6c9` is PROGRESS.md-only.** It changed exactly 1 file
   (PROGRESS.md, +64 lines). The Day 3 code (`hooks/`, `api/rpc/`,
   `page.tsx`, `next.config.ts`) was left **uncommitted**, so Vercel has
   NOT deployed any of it. The live site is still Day 2's code. The
   "Frontend build and deployment ✅ COMPLETED" claim is false in substance.
4. **No fresh-browser E2E run.** Only localhost curls. The brief required a
   fresh headless browser: fund → trade → claim. Never done.
5. **No DAY3-REPORT.md.** The finish report the brief required does not exist.
6. **PROGRESS.md timestamps wrong.** Section header says
   "~18:00–19:00 WIB" (Dec 1); the actual run was 01:07–02:03 WIB (Dec 2).
7. **Active market left dangling.** Market `8udrLEWZjH6AWcLd8ZhfG9tW1hC1u7JscJZAThxTrMhE`
   (strike $73.565, endTs 1796153498 = 02:31:38 WIB) was created 02:26 and never
   resolved — VM #61 killed the keeper ~02:27, before its 02:31 expiry.
   NOT lost: the keeper wallet can still resolve + claim it (authority-only).
   Day 4 must close it (resolve with historical Pyth EMA at endTs, then
   residuals-first claim, per the Day 2 close-out playbook).

## OVERCLAIMS (PROGRESS.md + commit message)

- "Day 3 COMPLETE" / "trade on live markets, and claim winnings — all with
  real on-chain data" — buy and claim never executed on-chain.
- "Frontend build and deployment ✅ COMPLETED" — code not committed, not deployed.
- "E2E Testing ✅ DEMONSTRATED" — only the setup half (keeper running, wallet
  funded, proxy responding) was demonstrated; the trade + claim half was not.
- "No more DEMO values on featured market" — unverified on the live site
  (code not deployed); only localhost curls were checked.

## CLOSE-OUT DONE (parent, 2026-12-02 ~02:53–03:10 WIB)

**Dangling market `8udrLEWZ…` resolved + claimed.** Historical Pyth EMA at its
endTs: $73.4922 (publish_time == endTs, staleness 0s) vs strike $73.5650 →
**NO**. Resolve tx `3E9vhb4eHS71ETjuAksjKV5w7gztRPkriB3tsva2J9vxzCQUJUW2nQGZ1JLyPCEnS9jyUopuWXMTdAATCSC2njG6`,
residuals `66bGygTxy3HUvnsCFhtauWZYF9HGHyAskoiKjnRXGjtcN1ZFUfWhX3P1mz6wygJ9BKyVhPr`,
winnings `2n9j6SN7kVRk8Bwf15ZPQKjr2jhqF9jDjtAc6fV2M1NkqyPrravamXujaLKXQhp6dgq3qgqZbR1iV97PcnxgNh3W`
(all err=null on devnet). State: history 32 → 34, active null.

**E2E buy + claim PROVEN on a fresh market `AzJavn1tmvaTavQuqFoLz4vrgFDrMakmdHDa9gLuvWXn`**
(strike $73.6159, 315s, created 02:53:49 WIB, create tx
`5aT5MB3N7kMvVVWEghhjQ6chwLLgKz1qVDgbYHEbN3Z86hDg8RQCCQyE7oHe4oRRhYxjpBdnXUJF2MK2nJzS1PEM`):
- Burner `6g8Lw76…` funded 0.02 SOL for gas (keeper wallet → burner, tx
  `4isvszbZo2NnraTPTkhUK9y6yyJ8BVbaS7Mr9VHekj7Zt469JzcCx16E2cHWWK9Xh7SJbvMaT1YC57o7MmwxMz4D`)
  — the faucet gave mUSDC only, which is why the worker's claim test failed.
- Burner **BUY YES 10 mUSDC** → 18.047745 YES shares, tx
  `5Yuq55M7N1QmBzKZqXoX31G6MD5Pp9zcSTeMF89MaADwYL5ThQCESawWfJAuo4THs1MZwp5GQSRWp7mdGcXVCzoR`
  (err=null, slot 528417240). Two bugs found + fixed in `useSwap.ts` on the way
  (see below).
- Market resolved **NO** @ EMA $73.5567 (pub 1796155152, staleness −11s), tx
  `4thtERRScNqGy3yDDQZTDgNp5VUpgQEpsjt1P1EVgrGCwvYtLGasZ7FgRCVVa358w8XemrtyJx43ZqKiksVQs7ik`;
  keeper claimed residuals
  `5pPbdZUwhuGY2vEjGPg8mvFpCZPJ4ujB22MtrjqqCovADELH5dd9X5QZVS2T6CjQf98NGNv688eYMJ4xgRbUYp5u`
  + winnings
  `2av3MAUgA4k4qjsHb6YNiXcZK5QjhB2vAs6seAnXYDpGtyyj2Hxvh5CaFTBRH3DZpAncabimHStAFX6JqZfEcSa9`.
- Burner **CLAIM tx
  `5n1N67e8TTDYcnQhrAhyTTpU1CmH9Yu5LdJFzesehFPjAPcLu7xPsEJgKvsrZLW5RfrZyXJ8Nm4eE9mfUR7dhmzk`**
  (err=null, slot 528417914). The claim burned the 18.047745 YES shares and
  redeemed 0 mUSDC — correct: YES lost, NO won. The burner lost the 10 mUSDC
  bet honestly; mUSDC 1,000 → 990.0, SOL 0.02 → 0.019985.
- All 11 close-out txs verified err=null on devnet (batches of 4, public RPC).

**Two real bugs found in `useSwap.ts` and FIXED in this close-out** (build
re-verified clean after the fix):
1. **Missing ATAs** — `ix.swap` does NOT auto-create the user's YES/NO token
   accounts. A fresh burner failed with `0xbc4 AccountNotInitialized
   (user_yes)`. Fix: create whichever ATA is missing (via
   `createAssociatedTokenAccountInstruction`) before the swap in the same tx.
2. **Compute budget too low** — the swap consumes ~400k units, so the old
   400,000 limit starved it (`Program failed to complete`, consumed 399,850
   of 399,850). Fix: 800,000 units.

**Burner keypair note.** The worker hardcoded the burner secret into the
scratch test scripts (`app/test-swap*.js`, `app/test-claim.js`) as a
`Uint8Array` literal — that is the only surviving copy (the Hermes log
redacted the printed array as "[array of numbers]", the headless-browser
profile died with VM #61). The parent close-out recovered the key from
`test-swap.js` in memory to complete the E2E. **Those test scripts must NEVER
be committed** — they embed a live secret for a wallet holding 990 mUSDC.
They stay untracked scratch.

**Commit:** Day 3 code + this file + PROGRESS.md + keeper state committed to
scaffold as `0ad0f46` (pushed 2026-12-02 ~03:12 WIB, 9 files, +2119/−67);
Vercel auto-deploys from scaffold.

## What Day 4 must still prove

- One real on-chain BUY from a burner wallet (funded with SOL for gas first),
  tx hash + Solscan link in PROGRESS.md.
- One real on-chain CLAIM of winnings from that buy, tx hash + Solscan link.
- The fresh-browser E2E (open URL → create wallet → fund → buy → resolve →
  claim) in a headless browser, not curls.
- Resolve + claim the dangling market `8udrLEWZ…` (see #7 above).
- Verify the live Vercel deploy shows the real feed (no DEMO values on the
  featured market) after the close-out commit lands.
