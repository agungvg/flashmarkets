# FlashMarkets — Technical Video Script (≤5 min)

- **Duration:** ~4:00 spoken (~600 words at ~150 wpm) + visual pauses — safely under 5:00.
- **Language:** English.
- **Format:** screen recording / screenshots with voiceover. No talking head needed — show the code, the chain, and the logs.
- **Links (end card):** flashmarkets.vercel.app · github.com/agungvg/flashmarkets

## Script

### [0:00–0:30] STACK — visual: repo tree on GitHub
> FlashMarkets is a five-minute SOL price prediction market on Solana devnet. Three pieces. A Next.js frontend. A Node keeper that creates and resolves every market. And the pm-AMM program, which holds the markets — we wrote no custom Rust. Prices come from Pyth, reads go through OrbitFlare RPC. Everything runs on devnet.

### [0:30–1:30] MARKET LIFECYCLE — visual: Solscan create tx, then swap tx
> A market's life is four on-chain calls through the pm-AMM SDK. One: the keeper calls createMarket, seeds 50 mUSDC at 50-50, strike set from Pyth's live SOL price. Two: traders swap — mUSDC for YES or NO shares — priced by quoteSwap with a 2 percent fee, half to the protocol, half to the creator. Three: at expiry the keeper calls resolveMarket with the Pyth EMA price at close — YES wins ties. Four: winners call claimWinnings, one mUSDC per winning share, and the keeper claims its LP residuals. Every one of those calls is a real transaction — I'll link them below.

### [1:30–2:30] KEEPER — visual: keeper log (create → resolve → claim), config file
> The keeper is the interesting part. It runs a 330-second market — the chain minimum is just over 300, so we keep margin against clock skew. Each tick it checks the active market: create if none is live, resolve when the window closes. Two things we learned the hard way. First, one bad tick used to kill the whole stream — an InvalidDuration revert stopped the keeper for an hour — so the tick loop is now wrapped in try-catch and the stream survives. Second, if the keeper dies mid-market, the restart resolves the dangling market from the historical Pyth EMA at its exact close time, never the live price hours later. That's the difference between resolving correctly and resolving wrong.

### [2:30–3:30] FRONTEND — visual: useSwap.ts / useClaim.ts on GitHub, then live site trade
> The frontend is a burner wallet in the browser — keypair in localStorage, no install, no sign-up. Three things we learned here too. One: never route a browser write through Anchor's sendAndConfirm — our claim calls silently failed that way; we hand-assemble every transaction now and confirm by polling signature status over HTTP. Two: the swap needs the YES and NO token accounts created first, and 800,000 compute units — 400,000 runs out mid-swap. Three: the public devnet RPC rate-limits hard, so reads retry with backoff, pre-send reads run in parallel, and the quote is re-read fresh from chain right before sending — a stale quote is how a second trade in a row reverts on slippage.

### [3:30–4:20] VERIFICATION — visual: Solscan tx list, keeper state (history count), Positions tab
> How do you know any of this works? Count it. The keeper has settled over one hundred markets on devnet — every create, resolve, and claim is on-chain with a transaction hash. A fresh browser with no wallet can open the site, get funded, buy, sell back, and watch the market resolve. And I traded it myself: 100 mUSDC in, won, claimed 133.09 back on-chain. No mocks, no simulated prices — the only demo numbers on the site are labeled DEMO.

### [4:20–4:40] CLOSE — visual: end card with links
> That's FlashMarkets: five-minute markets, on-chain AMM, keeper-resolved, one-tap trading. Live on devnet at flashmarkets.vercel.app, code open at github.com/agungvg/flashmarkets.

## Production notes

1. **Visuals must be real:** GitHub file pages, Solscan transactions, keeper log lines, the live site. No AI-generated UI, no edited numbers.
2. **Real tx hashes to show (all devnet, all err null):**
   - First market create: `3dCPMF7KaeJB1M2QxMyVWAHjUpac1C9r6piAGsxnhfMTpjCeZKnuKUYv43ctqDnZDr23w3mxf12sv6ojr3aNCrBr`
   - A resolve: `3ou39o5Lr5jYAbmWARHsWdFfW6MdpFeXvbBaUPjEMpkV3g5VuTaZfAVtT1ZkmLXvpfwiDrGwKDBBEnbkGwLixx2A`
   - Lyso's winning buy (100 mUSDC → 133.09 YES): `D7hqW6Hoxx9nuT18Bo9w1nm856L18CT8BPpkbeBCTcZ1YTngbUDMKtBMNKtm98YbNhFXxBrde1eQkTtJ76RdviG`
   - Video demo trade (pitch video burner, $10 YES → 17.5195 shares): `5itaDv1SNDVNprzZdj2d4SBrJxyjhwwVxe8TbPJMka95se6a3LxgqiS92FcY4XAb2UpfD5yycMWq765HHtcScz2Y`
3. **Code files to show:** `keeper/src/index.cjs` (runReal / tick loop), `keeper/src/core.cjs` (claimActive — residuals FIRST, then winnings), `keeper/src/chain.cjs` (faucet + HTTP confirm patch), `app/src/app/hooks/useSwap.ts`, `app/src/app/hooks/useClaim.ts`, `app/src/app/api/rpc/route.ts`, `app/src/lib/rpc-retry.ts`.
4. **Numbers are verified:** keeper history 101 settled markets at 2026-12-02 ~17:50 WIB (use "over 100"); market duration 330s; seed 50 mUSDC; fee 2% (50/50); compute budget 800,000; Lyso's 100 → 133.09 mUSDC claim is on-chain.
5. **Say "devnet" whenever balances or txs are on screen.** Never claim 5-minute markets are globally new (Polymarket has 5-min windows) — the claim is: first on Solana, fully on-chain with an AMM.
