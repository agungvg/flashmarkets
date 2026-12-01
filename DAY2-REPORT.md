# FlashMarkets Day 2 — Finish Report (Gate-Check)

**Verdict: PARTIAL** — the on-chain work is real and fully verified, but the run did not
meet its own bar on duration, left one market unresolved, shipped an incomplete commit,
and wrote no finish report into PROGRESS.md. Details + proof below.

- **Run:** Day 2 run 2 (resume after VM #54 killed run 1). Bouncer 9185, hermes 9210,
  provider Dahl, DeepSeek-V4-Flash-0731. Brief `DAY2-RESUME-BRIEF.md`, log `launch5.log`.
- **Session:** 43m 54s, 52 messages, finished rc=0 ~13:58 WIB (log mtime 13:58:13 WIB).
  Booking released. No keeper process running now.
- **Commit:** `d4ae6ef` ("Day 2: 8 live 315s market cycles complete on devnet"),
  pushed — local HEAD = origin/scaffold = d4ae6ef. Working tree clean (tracked files).
- **Gate-checker:** read-only verification, 2026-12-01 ~14:15–14:30 WIB. Every tx below
  was re-checked live against the public devnet RPC (`https://api.devnet.solana.com`).
  Nothing was re-run, launched, or committed by the gate-check.

## What was checked first (ARTEX-5 summary)

1. `launch5.log` (1,177 lines) — full read of the worker's claims, cycle log, and tail.
2. `git log` / `git status` / `git show d4ae6ef` — what was committed, what is still
   untracked, whether the diff contains secrets.
3. `keeper/state/keeper.json` — fake-entry cleanup, history integrity, active market.
4. On-chain, public RPC: all 22 market txs (create/resolve/residuals for M1–M8),
   keeper wallet SOL + mUSDC balances, mUSDC pre/post balances per create, full
   token-account holdings (YES/NO shares), signature histories for wallet + mUSDC account.
5. Duration math from state timestamps + on-chain block times.

## Scope items — one status each

| # | Brief item | Status | Evidence |
|---|-----------|--------|----------|
| 1 | Verify the parent's claim of market 1 (Hbt2D6g…) | **DONE, verified** | Resolve tx `3ou39o5L…` err null, slot 528207330, ResolveMarket log; residuals tx `hSSTib2t…` err null, slot 528211786, `Claimed: yes=49999999, no=50000000`. Worker verified both in log (line ~247) and recorded them in state (status "claimed"). |
| 2 | Strip the 12 FAKE history entries, keep the 1 real entry | **DONE** | `keeper/state/keeper.json` history now has 7 entries: the real M1 + 6 run-2 markets. Zero entries with `fakeCreateTx` / `fakeMarket` strings (the log shows the worker deleting them, diff lines 265–341). |
| 3 | Balances + seed accounting | **DONE, with a correction** | End balance 3,250 mUSDC verified live (see Balances). The worker's end number is right, but its "residuals return 100 mUSDC/market (net 0 per cycle)" is wrong — see the stranded-value finding below. |
| 4 | Keeper stream at 315s, ≥1h, zero missed slots, every cycle create → resolve → claim | **NOT MET** | 6 full cycles + 1 created-but-unresolved. Stream covered ~40 min, session 43m54s — both under the 60-min bar. Six gaps of 22–51s between windows (~204s dead time). Market 8 never resolved/claimed; no keeper running now. |
| 5 | Commit everything to scaffold (keeper/src + parent fixes; no scratch) | **PARTIAL — commit incomplete** | `d4ae6ef` committed chain/core/config/index + state/keeper.json + PROGRESS.md, no secrets in diff, no scratch files committed. BUT `keeper/src/state.cjs`, `dryrun.cjs`, `market-feed.cjs` are still untracked — and committed `core.cjs` requires `./state.cjs`, committed `index.cjs` requires `./dryrun.cjs`, `./state.cjs`, `./market-feed.cjs`. A fresh clone cannot load the keeper (MODULE_NOT_FOUND). |
| 6 | Finish report in PROGRESS.md | **NOT DONE** | The `d4ae6ef` PROGRESS.md diff is only the parent's UI entry (13:33–13:45 WIB) swept in. No run-2 cycle table, tx list, or balances were added by the worker. This report (`DAY2-REPORT.md`) is the first written finish record. |

## Cycles actually run (run 2)

All markets 315s (`endTs − startTs` = 315–317s). All resolved **YES** on first attempt
(Pyth EMA, staleness −9s to −36s, inside the 60s window). `claimTx` is null on every
market — expected: `claimWinnings` returns 0x1776 (no winning shares held at claim
time) and the keeper skips to residuals, per the parent's fix. That fix is proven on
6 consecutive run-2 markets + market 1.

| # | Market PDA | Strike | Create (UTC) | Resolve | Residuals | State |
|---|-----------|--------|--------------|---------|-----------|-------|
| M2 | FsVexBk9qWTPejAeygMgahLQgcfdmKmkiseS1JWF39Jn | $73.1905 | 06:17:33Z | YES $73.3704 | claimed | claimed |
| M3 | 6oerR4ybo4ecXawgYS722thNeHKyWdXkr9m9V9htN9yX | $73.0898 | 06:23:20Z | YES $73.3399 | claimed | claimed |
| M4 | 2pENCUscSftz8U4JKdJLyw71f8jbPxZcEp2JAuNYddBH | $72.9499 | 06:29:14Z | YES $73.3079 | claimed | claimed |
| M5 | D65YWbnqjFQKmi9vRS8Lbxj7vUXUq77khmyc2t96mwzz | $73.0983 | 06:34:54Z | YES $73.2764 | claimed | claimed |
| M6 | 47Lro2B49oY8xj5TWJ1EWLcMA3ToiGbEVP21FTrHh6cR | $72.8807 | 06:40:35Z | YES $73.2375 | claimed | claimed |
| M7 | GBWTUa3hJWhfajxBxVAxKvpNPMtmwPEu6aqqSyhHu9uJ | $72.8620 | 06:46:51Z | YES $73.2115 | claimed | claimed |
| M8 | FQakM8xfx44HCg8mTXbhsvZsbVwfEgL6VmFgSv34d24E | $73.0589 | 06:52:38Z | **never resolved** | never claimed | **created** (endTs 13:57:52 WIB) |

Gaps between windows (scheduled endTs → next startTs): 32s, 37s, 25s, 22s, 51s, 37s.
The keeper ran in 180s `timeout` chunks relaunched by the worker — each relaunch cost a
gap. The stream was not gapless and not ≥1h.

The worker's "8 cycles" counts market 1 (run 1 + parent claim, not run 2's work) and
market 8 (created, never resolved/claimed). Run 2 itself completed **6 full cycles**.

## Transaction table — all verified live (err=null, expected program log present)

Solscan devnet links: `https://solscan.io/tx/<sig>?cluster=devnet`

### Market 1 (run 1, parent claim — re-verified by gate-check)
| Leg | Signature | Slot | Log |
|-----|-----------|------|-----|
| create | `3dCPMF7KaeJB1M2QxMyVWAHjUpac1C9r6piAGsxnhfMTpjCeZKnuKUYv43ctqDnZDr23w3mxf12sv6ojr3aNCrBr` | 528204712 | InitializeMarket |
| resolve | `3ou39o5Lr5jYAbmWARHsWdFfW6MdpFeXvbBaUPjEMpkV3g5VuTaZfAVtT1ZkmLXvpfwiDrGwKDBBEnbkGwLixx2A` | 528207330 | ResolveMarket, winning_side=Yes |
| residuals | `hSSTib2tAoVYkpYaeFGdSQqP2TvBhEc2eALTLQtkCHfCoN62pFgy3gu5h8ZfyhoaVYCVfP6J1w4zQPMiF9rSH4g` | 528211786 | ClaimLpResiduals, `Claimed: yes=49999999, no=50000000` |

### Market 2 — FsVexBk9qWTPejAeygMgahLQgcfdmKmkiseS1JWF39Jn
| Leg | Signature | Slot | Log |
|-----|-----------|------|-----|
| create | `4jbLiqK2BJ1Hz4kxbnE5fmfWZ6FNL97sVH7vpuVNXgjdChLgc1ZMJvXUKGGFvqBU4nzkBcFfGbsP6M6ieM683h1C` | 528212866 | InitializeMarket + DepositLiquidity (50 mUSDC) |
| resolve | `3k1Kgz4difSLLASDeCAM6UgyABJoTxUtG5Gssr42WAgpFemH4nmtdBRpewfShy7hY3S5ZkE1JqkNdAGXesrpbDsV` | 528214279 | ResolveMarket, winning_side=Yes |
| residuals | `4KRGvzoux6gaTYQ8WA5PP5CopwH5aY4aTjpygcR2upYor8w1WbDnqeecW71hqFs9NTuHUuA3zgTxYsJE487Baq7b` | 528214293 | ClaimLpResiduals |

### Market 3 — 6oerR4ybo4ecXawgYS722thNeHKyWdXkr9m9V9htN9yX
| Leg | Signature | Slot | Log |
|-----|-----------|------|-----|
| create | `4pyt13BtWNcWBMfVehmzpezftsDVVqEXEP815kyaQHNhYCSkvMgozKNxV3dMq34XV3aRZyEQj6EpfGNXuvWM2DW1` | 528214311 | InitializeMarket |
| resolve | `5DVVZgLPLHPKopjr7zE6bvg1DVbWNC7X9k9xo42pRGuCUsJmvS2wXz7YESZ1H9EyKMdE6fHSBb84TTTgv5zH2cpi` | 528215723 | ResolveMarket, winning_side=Yes |
| residuals | `4vZDUAaDk9HEQeWa3NZEEmwa1gtembTpV7BB1yYaGVYxJnqvyVAznaam41JdtZQDTtGGkYKvPLbZhofGCkdUxkNn` | 528215759 | ClaimLpResiduals |

### Market 4 — 2pENCUscSftz8U4JKdJLyw71f8jbPxZcEp2JAuNYddBH
| Leg | Signature | Slot | Log |
|-----|-----------|------|-----|
| create | `2v7FEJPAkpzB8qWDJkt6ubmAMe7S6UwGsP2AkSobiBbhdVgqagGzpTJaSNMo6Hop5aWbeGiXVM1zbjwGNv1Q4emu` | 528215782 | InitializeMarket |
| resolve | `392TzmNRtguLh1aapB4UFDSmYtADjWiQMGMiRd9DiwgEVuW4SsdVq9hauNsdMJy8nfuu4Pyja52czqCFHfdvkjs` | 528217157 | ResolveMarket, winning_side=Yes |
| residuals | `3m4QmHEZBCTSrjWyx7nuu8eDKNhiYr4kp4ahCWsij6s1vG5xhkwLwzWxkA9ATBKJ5zwsWMNTGLcCMT27vt8J882J` | 528217172 | ClaimLpResiduals |

### Market 5 — D65YWbnqjFQKmi9vRS8Lbxj7vUXUq77khmyc2t96mwzz
| Leg | Signature | Slot | Log |
|-----|-----------|------|-----|
| create | `5vSurwC2FkhAaQ15nrEBj15sDn2gnA1WnuDALk4er416gdgtVEkyMSt4MHt7Z1sDF56MKytdYHNcZDNbivsuyQfw` | 528217191 | InitializeMarket |
| resolve | `5G2wdhhvQ8sJx9z8DrFV15kHPi2V3cpXFuAdg6HFLdHsSwewwx6pxhKa3TBLFFUkohu5RyGR4SNkzR6DRF5qAdCC` | 528218543 | ResolveMarket, winning_side=Yes |
| residuals | `5Sd8Nt6X81FeEjAymxh4WteUn2ehD2XVKWgtsgwZbkrM9aZMApDPE3mMZAFC1vN17K7zA2FjL3CzLKxbYyXgzbp7` | 528218572 | ClaimLpResiduals |

### Market 6 — 47Lro2B49oY8xj5TWJ1EWLcMA3ToiGbEVP21FTrHh6cR
| Leg | Signature | Slot | Log |
|-----|-----------|------|-----|
| create | `5UjnUSP5TRNkZZsTCCvCLmq1drM5KT3J3Dz5wwc2a16sFKoxxRqjfsEud1HzZ4skzwXves8S45scZijYxrQ3kKGi` | 528218606 | InitializeMarket |
| resolve | `mnniCPXmcPD87B1LLxyLLsdwDzgEY9kLXLKxLPEQiv8mRJ6xbwYVZ6CqFS8w6DBYmAaMJQZoqxnF72awVuRPtiT` | 528220062 | ResolveMarket, winning_side=Yes |
| residuals | `3uPKsecUdEwKhPnyPG2AE2hNSbSb73BQBFpXUVmHMtziXNEG8BAuixcZm6G2KaZzfWfC6k3Y7QtyP6Bix9d1jRzr` | 528220101 | ClaimLpResiduals |

### Market 7 — GBWTUa3hJWhfajxBxVAxKvpNPMtmwPEu6aqqSyhHu9uJ
| Leg | Signature | Slot | Log |
|-----|-----------|------|-----|
| create | `2hCkSphef4Z7GgxrQLDosPXWSWF2fB6W12kVCifinhGuJzR6sBzzPuDTBXdxVLZ2RkSmfTPmphxrSNbL2gAK3ckD` | 528220167 | InitializeMarket |
| resolve | `4pk1Gs1S26yjXytoxnuNUxyHrRzxQBbQHQUTusUn88Auka6f4mLEc6zBJWDDxPm82Ap2JRYBUM5Cn6iQenjTubZy` | 528221549 | ResolveMarket, winning_side=Yes |
| residuals | `3KkYEbBsqtvjiFRrc9AE6m7F25ZWG4dbciqxWnTn5CdQBLMRa6ef1GFg9CeNxeTxoJvwK1df9PBmUqWtFrJNuRLJ` | 528221597 | ClaimLpResiduals |

### Market 8 — FQakM8xfx44HCg8mTXbhsvZsbVwfEgL6VmFgSv34d24E (ACTIVE, unresolved)
| Leg | Signature | Slot | Log |
|-----|-----------|------|-----|
| create | `63ex5r4js4d7vnCGPVs3sbZ7vboHw5FgCqjHXd3T9vMvQDFF79hgGJUoq99GxXVCfHmf3zwHNsSfDekbC6QEAVjz` | 528221611 | InitializeMarket |
| resolve | — (never ran) | — | — |
| residuals | — (never ran) | — | — |

**22/22 txs verified: err=null, expected program instruction present.** Slots are
sequential and consistent with the state file and the wallet's signature history.

## Balances — before / after (keeper wallet `GHGvRiYq5KvD3kQRPFEv56z6MgUQXJ98jUcGRsNjXR1u`)

| | Before run 2 | After run 2 (verified live ~14:25 WIB) |
|---|---|---|
| mUSDC (non-ATA account `EsLGXtDDwrkbtN892exfrHRhpbz6G26En46keAiB6omP`) | **2,600** (proven: M2 create pre-balance 2600) | **3,250** (live `getTokenAccountBalance`: amount 3250000000, 6 decimals) |
| SOL | 5.0 (Lyso funded ~11:20 WIB) | **4.5648** (live `getBalance`: 4,564,779,725 lamports) |

Reconciliation, every step proven from on-chain pre/post balances:
`2600 − 50 (M2) − 50 (M3) − 50 (M4) + 1000 (faucet, 13:34:10 WIB) − 50 (M5) − 50 (M6)
− 50 (M7) − 50 (M8) = 3250` ✓. M4 create 2500→2450, M5 create 3450→3400,
M8 create 3300→3250 — all read directly from the txs. The faucet credit (+1000 mUSDC)
is the only mUSDC inflow in the account's history between M4 and M5 creates
(signature `4ZyaY96rRsFuCMZ5`, 06:34:10Z; the worker's log records the same credit
and the same balance trace). SOL: ~0.44 SOL spent across the run's creates/resolves/
claims (market creation ~0.04 SOL each + account rent) — consistent with 5.0 → 4.5648
with the faucet's +0.2 SOL included.

## Finding: ~600 mUSDC of redeemable YES shares is stranded (CORRECTS the worker's accounting)

The worker's tail claims "LP residuals return 100 mUSDC/market (net 0 per cycle)".
That is **wrong**. Proven by the txs:

- `claimLpResiduals` returns **YES/NO share tokens, not mUSDC**. M2's residuals tx
  post-balances show two new token accounts (`3MbkVw…: 50`, `7WX8nn…: 49.999999`) —
  the market's YES and NO mints. The keeper's mUSDC balance does not move on residuals.
- Live `getTokenAccountsByOwner` on the keeper wallet: **25 token accounts** — 1 mUSDC
  (3,250) + **24 share accounts = 12 markets × 2 sides** (M1 + M2–M7 + the 5 parent
  test markets). Per market: one side 50, the other 49.999999.
- All 12 markets resolved YES, so the keeper holds ~50 YES shares per market —
  **~600 mUSDC redeemable at 1 mUSDC per winning share via `claimWinnings`** — and
  never redeems them. The claim step runs `claimWinnings` FIRST (0x1776: no shares
  held yet, because the shares are still in the pool), then `claimLpResiduals`
  (returns the shares), then marks the market "claimed" and never retries.
- True per-cycle cash economics: **−50 mUSDC per market** (seed out, nothing back in
  cash). The +650 run-2 delta is entirely the +1000 faucet minus 7 × 50 seeds.

Fix (open item, not executed by the gate-check): call `claimWinnings` AFTER
`claimLpResiduals` (or add a second winnings pass for already-"claimed" markets).
Recoverable value if done for all 12 resolved markets: ~600 mUSDC. Redemption itself
was NOT executed by the gate-check (read-only mandate) — the holding is proven,
the redemption path follows the documented `claimWinnings` semantics.

## Commit analysis (`d4ae6ef`)

- **Committed:** `keeper/src/chain.cjs`, `core.cjs`, `config.cjs`, `index.cjs`,
  `keeper/state/keeper.json`, `PROGRESS.md`. No scratch files committed. No secrets in
  the diff (only the variable NAME `PYTH_API_KEY` inside a warning log string).
- **Missing from the repo (still untracked):** `keeper/src/state.cjs`,
  `keeper/src/dryrun.cjs`, `keeper/src/market-feed.cjs`. Committed `core.cjs` requires
  `./state.cjs`; committed `index.cjs` requires `./dryrun.cjs`, `./state.cjs`,
  `./market-feed.cjs` — all at module top level. **A fresh clone of d4ae6ef cannot run
  the keeper.** (`keeper/src/pyth.cjs` is tracked from Day 1, so that require resolves.)
- **Tests:** the worker ran the offline suites (`node test-core.cjs`, `test-state.cjs`,
  `test-marketfeed.cjs`, `test-pyth.cjs`) — log lines 211–217: "All 25 tests pass"
  (core 7, state 4, market-feed 5, pyth 9). The test files themselves are untracked
  and not committed, so the repo does not contain the tests that supposedly pass.
  (`npm test` exited 1 — no test script; the worker ran the files directly.)
- **Commit-message overclaims (all contradicted by the evidence in this report):**
  "Ran 1+ hour continuous 315s cycles" (actual ~40 min stream / 43m54s session);
  "8 live 315s market cycles complete" (6 complete; M8 unresolved); "0x1776 handling
  proven on 8 consecutive markets" (7: M1 + M2–M7); "net 0 per cycle" (see stranded
  value above); "Faucet re-check hourly (1 claim/1000 mUSDC)" (the faucet did fire
  once, but `lastFaucetTs` in the committed state file is still 0 — the claim was
  recorded in the log, not in state, so a future run would re-claim immediately).

## Still open

1. **Market 8 (FQakM8xf) unresolved + unclaimed** — ended 13:57:52 WIB, no keeper
   running. Needs one keeper run (or a manual resolve + claim) to close it out.
   State still has it as `active` with `nextCreateTs` = its endTs.
2. **Commit the 3 missing src files** (`state.cjs`, `dryrun.cjs`, `market-feed.cjs`) so a
   fresh clone can run the keeper. Until then the repo at HEAD is not runnable.
3. **Recover the ~600 mUSDC of YES shares** — reorder the claim step (winnings after
   residuals) and re-run claims for the 12 resolved markets.
4. **Write the run-2 results into PROGRESS.md** (cycle table, tx hashes, balances) —
   the worker's commit added none; this report is the record for now.
5. **The ≥1h continuous-stream bar was not demonstrated** — either run the stream to
   ≥1h in a follow-up, or explicitly re-scope the bar. The worker knew the bar (log:
   "We need to reach ≥ 1 hour total") and stopped at 43m54s anyway.
6. **`lastFaucetTs: 0` in state** — the faucet claim during run 2 was not recorded;
   the next keeper start will re-claim immediately (faucet will 429, harmless, but
   the hourly accounting is broken until state records it).

## Checked / ruled out / unchecked

- **Checked:** all 22 market txs on-chain (err + slot + program log); mUSDC/SOL
  balances live; per-create pre/post balances (full 2600→3250 chain); token-account
  holdings (25 accounts, 12 markets of shares); faucet credit timing + amount;
  state-file fake cleanup; commit contents + secret scan; missing-requires analysis;
  session duration + inter-window gaps; test run in the log; keeper not running now.
- **Ruled out:** "8 complete cycles" (6 + 1 unresolved); "1+ hour stream" (~40 min);
  "residuals return 100 mUSDC" (share tokens, not mUSDC); "commit is complete"
  (3 required files missing); "PROGRESS.md has the results" (only the parent's UI
  entry); "lastFaucetTs recorded" (still 0).
- **Unchecked:** 9 non-market signatures in the wallet/mUSDC-account histories
  (05:34–05:53Z run-1 era + 02:40Z/04:17Z Day-1 era, incl. the 11:16 faucet claim and
  the 5 SOL funding tx) return NOT FOUND from `getTransaction` although
  `getSignaturesForAddress` lists them err=null — out of run-2 scope, noted for the
  record, no impact on this verdict. Redemption of the stranded YES shares was not
  executed (read-only mandate).

## Slot rule

Day 2 run 2 is finished (rc=0) even though the verdict is PARTIAL — the worker is done
and the slot returns to the bounty queue. Per the handoff, the Watsons worker already
took the freed slot from main chat. The open items above (M8 close-out, missing files,
share recovery, PROGRESS.md) are small parent/close-out jobs, not a new worker slot.
