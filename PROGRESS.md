# FlashMarkets — PROGRESS

## Day 1 prep — verified 2026-12-01 ~04:40 WIB
- **OrbitFlare devnet RPC LIVE:** getVersion → solana-core 4.4.1, getSlot 528083945. Egress IP is now **104.29.194.33** (was 104.29.194.187 when whitelisted) — calls still succeed, so the IP whitelist is no longer blocking (API Key Mode active). Do NOT re-whitelist blindly; re-test getVersion after any VM replacement.
- **Pyth LIVE OK:** SOL/USD aggregate $71.086, EMA $70.744, publishTime fresh. Key "flashmarkets-keeper" works via `Authorization: Bearer` header — `X-Pyth-Api-Key` returns 401. `getSolPrice` takes an options object `{ apiKey }`, NOT a positional string (passing the string gives a false "not set" error).
- **Repo:** local git init done; remote agungvg/flashmarkets HEAD 324957b (README only). Scaffold pushed to branch `scaffold` — merge to main on GitHub when ready. gh authed as agungvg.
- **Slots: BOTH FULL** — Dropbox (slot 1) + Chia (slot 2) running. FlashMarkets build worker launches when a slot frees. Tectonic brief also queued behind them.
- **OrbitFlare Developer upgrade:** pending — team upgrades once the hackathon begins; reminder 08:49 WIB checks the dashboard.

## Day 1 spike (when worker launches)
- Run `keeper/spike/` — full create → trade → resolve → claim cycle on devnet; record tx hashes + Solscan links here.
- Then: keeper skeleton hardening, repo + Vercel skeleton deploy.
