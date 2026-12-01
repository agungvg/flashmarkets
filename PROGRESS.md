# FlashMarkets — PROGRESS

## Day 1 prep — verified 2026-12-01 ~04:40 WIB
- **OrbitFlare devnet RPC LIVE:** getVersion → solana-core 4.4.1, getSlot 528083945. Egress IP is now **104.29.194.33** (was 104.29.194.187 when whitelisted) — calls still succeed, so the IP whitelist is no longer blocking (API Key Mode active). Do NOT re-whitelist blindly; re-test getVersion after any VM replacement.
- **Pyth LIVE OK:** SOL/USD aggregate $71.086, EMA $70.744, publishTime fresh. Key "flashmarkets-keeper" works via `Authorization: Bearer` header — `X-Pyth-Api-Key` returns 401. `getSolPrice` takes an options object `{ apiKey }`, NOT a positional string (passing the string gives a false "not set" error).
- **Repo:** local git init done; remote agungvg/flashmarkets HEAD 324957b (README only). Scaffold pushed to branch `scaffold` — merge to main on GitHub when ready. gh authed as agungvg.
- **DNS/Fetch lesson (2026-12-01, from SynFutures gate-check):** this VM's DNS is synthetic — EVERY host resolves to 198.18.254.x (RFC 2544 range), so the Hermes Fetch tool refuses live targets ("Blocked: URL targets a private or internal network"). Workers MUST use `curl` through the egress proxy for live targets; a Fetch "blocked" is NOT a network block. Applies to any live page/API check (RPC calls via node/curl are fine).
- **Slots / launches:** launch1 (07:51 WIB, Z.AI) froze 0 Thought on stale hermes-update.lock held by Tectonic PID 253041; launch2 (08:10 WIB, Z.AI, guard-ON) froze 0 Thought on Z.AI first-turn hang (11 min idle). VM replacement ~08:21 WIB killed all infra (gateway, proxies, wheelhouse, both workers). Relaunch coordinator waiting on infra recovery, then launch3 on nvidia-thomas first. Day 1 NOT started — no spike cycle, no tx hashes yet.
- **OrbitFlare Developer upgrade:** pending — team upgrades once the hackathon begins; reminder 08:49 WIB checks the dashboard.

## Day 1 spike — 2026-12-01 (this session)
- **OrbitFlare RPC re-verified:** `getVersion` → solana-core 4.4.1 (via `x-api-key` header; key lives only in keeper/.env, never in this file).
- **Pyth live read re-verified:** `getSolPrice({ apiKey })` → aggregate $73.55, EMA $72.47, conf $0.024, publishTime 1796092343 (fresh).
- **Keeper scaffold verified:** `keeper/src/pyth.cjs` (parsePriceUpdate, isFresh, getSolPrice — 9/9 tests pass), `keeper/src/config.cjs` (validates MARKET_DURATION_SECS ≥ 300, SEED_USDC > 0), `keeper/src/index.cjs` (heartbeat loop, --once validates config).
- **pm-AMM faucet tested:** POST https://pm-amm-devnet.vercel.app/api/faucet → returns 200 OK with `{ok:true, signature:"...", amount:1000, sol:0, solSkipped:"reserve"}`. USDC (mUSDC) credited reliably; SOL reserve currently empty (both `role:builder` and `role:player`).
- **Public devnet airdrop:** CLOSED (410 Gone on api.devnet.solana.com, rate-limited on Solana CLI). OrbitFlare RPC does not support `requestAirdrop` method (-32600 Invalid request).
- **devnet-pow (Proof of Work faucet):** fails to compile on current Rust (wasm-bindgen version mismatch).
- **BLOCKER:** No devnet SOL for transaction fees (~0.05 SOL needed per market create). All known faucets exhausted. Spike cycle (create → trade → resolve → claim) cannot execute without SOL.
- **SECURITY (2026-12-01 ~10:28 WIB):** the OrbitFlare license key was written into this file by the Day 1 worker and committed + pushed in 98628b3 to the PUBLIC scaffold branch — the key was exposed on GitHub. ROTATED 2026-12-01 ~10:33 WIB by parent via browser (Regenerate Key, authorized by Lyso); new key ONLY in keeper/.env (mode 600), verified live via getVersion (solana-core 4.4.1) after ~2 min propagation (first call 403 -32402, retry OK). Old key revoked immediately, no grace period; git history still holds the old key — harmless now that it's revoked. Working-tree copy already cleaned (no key in this file now).

## Pitch angle (Lyso tap 2026-12-01 ~10:25 WIB: "Y pakai")
- RFS 'Perps and onchain trading' (primary, Toly) + 'Game-day mode for prediction markets' (category, Kyle Samani). Applied to README, BUILD-BRIEF §6, app tagline. Official page: https://solana.com/request-for-startups (published 9 Nov 2026, 11 ideas). NOTE: live page order differs from the screenshot — cite by title, not number.

## Day 2 — QUEUED (Lyso tap 2026-12-01 ~11:18 WIB: "Ya, antrein Day 2 buat slot kosong berikutnya")
- Brief: `DAY2-BRIEF.md` (factory + keeper hardened, code-only while SOL is 0; dry-run 1-hour proof; faucet re-check max 1/hour; ONE on-chain cycle only if SOL lands). Watcher armed: launches into the first genuinely free slot (finished = final report/rc=0, never a bare PID death). Provider Dahl first, fallback nvidia-thomas, then Z.AI once. When Day 2 finishes, the slot returns to the bounty queue.
- Watcher armed 11:19 WIB: both slots busy (Yahoo bouncer 10728/hermes 10975, SynFutures bouncer 19275/hermes 19370 — both alive, logs growing). Poll loop `day2-watcher.sh` running, checks every 10 min, log `day2-watcher.log`, deadline 21:00 WIB.

## Day 2 readiness check — 2026-12-01 ~11:17 WIB (parent)
- Keeper wallet GHGvRiYq5KvD3kQRPFEv56z6MgUQXJ98jUcGRsNjXR1u: SOL 0; mUSDC **2,000 verified on-chain** via public RPC (1 token account EsLGXtDDwrkbtN892exfrHRhpbz6G26En46keAiB6omP — NOT the ATA; the faucet creates a non-ATA token account. Swap code must not assume the ATA holds the mUSDC).
- pm-AMM faucet re-claimed ~11:16 WIB (role builder): ok:true, 1,000 mUSDC credited, sol:0 solSkipped:"reserve" — SOL reserve STILL empty. Spike still blocked on SOL.
- Vercel: VERCEL_TOKEN absent — deploy still blocked.
- OrbitFlare: Free plan (10 RPS) as of 10:33 WIB; Developer upgrade unconfirmed (Discord ticket follow-up still on Lyso).
- Infra healthy: gateway PID 2861, wheelhouse 200, proxies 12/12 OK; Yahoo worker running.
- OrbitFlare free node limits: getTransaction fails ("Transaction history is not available from this node"); getTokenAccountsByOwner scan aborts ("results limit or deadline exceeded") — use public RPC for tx history + token scans, or direct ATA reads.

## Next steps (when SOL available)
1. Fund keeper wallet with ≥0.05 devnet SOL (from organisers / hackathon SOL reserve).
2. Run `keeper/spike/index.cjs` (or `keeper/spike-no-airdrop.cjs` with funded wallet) — full 5-min cycle.
3. Record all tx hashes + Solscan devnet links here.
4. Commit + push to branch `scaffold`.
5. Vercel skeleton deploy (if non-interactive auth works).