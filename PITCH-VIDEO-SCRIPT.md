# FlashMarkets — Pitch Video Script (≤3 min)

- **Duration:** ~2:30 spoken (~350 words at ~150 wpm) + demo pauses — safely under 3:00.
- **Language:** English (judges are international).
- **Format:** talking head + screen recording of the live site. One continuous demo take.
- **Links (end card):** flashmarkets.vercel.app · github.com/agungvg/flashmarkets

## Script

### [0:00–0:15] HOOK — visual: live site, countdown ticking
> Every five minutes, Solana's price moves — and right now, there's nowhere on Solana to bet on that move. Polymarket does five-minute windows, but not on-chain, and not on Solana. FlashMarkets fixes that.

### [0:15–0:40] PROBLEM — visual: live site, markets grid
> Prediction markets are huge, but the fast ones live off-chain. On Solana, markets are slow to create, need manual resolution, or they just don't exist for short windows. If you think SOL moves in the next five minutes, you have no on-chain way to say so.

### [0:40–1:25] SOLUTION + LIVE DEMO — visual: screen recording, do it for real
> FlashMarkets creates a new SOL price market every five minutes, automatically. Here's the live site. I create a burner wallet in one tap — no install, no sign-up. I fund it with test money, and I buy YES on "SOL above $72.25 in five minutes" — ten dollars. The payout if I win, the loss if I lose, it's all right there before I tap Trade. And I can sell anytime before the window closes.

### [1:25–2:00] HOW IT WORKS — visual: keeper log / Solscan tx
> Under the hood, there's no custom program. Markets run on pm-AMM, and a keeper bot does the boring work: it creates each market with the strike set from Pyth's live SOL price, then resolves it five minutes later on Pyth's EMA price — YES wins ties. Winners claim one mUSDC per share, on-chain. The keeper has settled over one hundred markets on devnet so far, every one resolved and claimed.

### [2:00–2:30] TRACTION — visual: Positions tab / Solscan
> And this isn't a mockup. I've traded it myself — I put in 100 mUSDC, won, and claimed 133 back on-chain. Every trade, every resolution, every claim is a real devnet transaction you can check on Solscan.

### [2:30–2:50] CLOSE — visual: site + end card with links
> FlashMarkets is live on Solana devnet today, and the same design scales to mainnet and to any price feed. Try it — flashmarkets.vercel.app. Code's open at github.com/agungvg/flashmarkets. Five minutes. One tap. Your call.

## Production notes (read before recording)

1. **Pre-fund the demo burner FIRST.** The faucet gives 1,000 mUSDC but 0 SOL — an unfunded wallet can't trade on camera. Send 0.02 SOL from the keeper (`node keeper/send-sol.cjs <burner-address> 0.02`) before you hit record.
2. **Strike price:** replace "$72.25" with whatever strike is live on screen when you record.
3. **If the demo trade loses, keep it.** Show the Positions tab ("worth $0") honestly — do NOT re-record until you win. A loss on camera is fine; a faked win is not.
4. **Say "devnet" / "test money"** whenever balances are on screen.
5. **Never say "first 5-minute market ever".** Polymarket has 5-minute windows. The claim is: first on Solana, fully on-chain with an AMM.
6. **Numbers in the script are verified:** 100+ keeper markets settled (history 101 at 2026-12-02 ~17:50 WIB); Lyso's own 100 → 133.09 mUSDC winning claim is on-chain; demo trade $10 is an example amount.
