# FlashMarkets — Best References (researched 2026-11-28)

Every fact below was verified live on 2026-11-28 (search + direct endpoint checks).
Supersedes the Nov 27 baseline where noted. The Dec 1 build worker reads this
alongside `BUILD-BRIEF.md`.

## A. pm-AMM — the engine (current)

- **SDK is current.** `@pm-amm/sdk` latest = **0.2.0** (published 2026-09-24);
  the scaffold already installs 0.2.0. No newer version exists.
- **Program ID confirmed again:** `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`.
  The kit's "34 instructions" is the current count — the MetaDAO/Spark page
  saying "26 instructions" is older text; trust the kit (`pm-amm-kit/llms.txt`).
- **Hackathon page, live Nov 28:** 875 registered (was 859 on Nov 27),
  0 submissions, starts Dec 1. OrbitFlare free Developer plan confirmed on
  the page (see §E).
- **Sibling pm-AMM app to study:** oraclemarkets.app — "reply 'bet?' and the
  bot opens a market" on X, built on the pm-AMM. It is the closest live
  example of a thin-but-real pm-AMM app; our pitch must show we are more
  than that (the factory + keeper is the product).
- Links: https://predict-pm-amm.dev · https://github.com/sparkfun-labs/pm-amm ·
  https://metadao.fi/companies/predict ·
  https://hackathons.solana.com/hackathons/perps-and-prediction-markets ·
  https://recheckable.com/p/oraclemarkets

## B. Pyth SOL/USD — the price source (TWO verified findings)

### Finding 1 — feed ID VERIFIED live
`SOL/USD = 0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d`
— confirmed by three independent sources AND by a live query to Hermes
itself (`GET /v2/price_feeds?query=SOL/USD` returned this ID, symbol
`Crypto.SOL/USD`). Same ID on every chain. **Fill this into
`PYTH_SOL_USD_FEED_ID` — the TODO in the brief/.env is now resolved.**

### Finding 2 — a FREE API KEY is REQUIRED for live prices (new blocker)
- `GET /v2/updates/price/latest` returns **HTTP 401 "unauthorized"** without
  a key (tested Nov 28, twice). The feed-listing endpoint works keyless, the
  price endpoint does not.
- Pyth docs: since **Aug 26, 2026**, every `hermes.pyth.network` request
  requires a Pyth API key (`Authorization: Bearer $PYTH_API_KEY`, or
  `accessToken` in the SDK client). The drop-in mirror
  `https://pyth.dourolabs.app/hermes` returns 401 too — same key.
- **Action (Day 1):** create a key at
  https://app.pyth.com/signup?utm_source=developer-hub&utm_campaign=llms-txt&utm_content=llms-price-feeds-core
  (Pyth Terminal signup) and set `PYTH_API_KEY`. NUANCE (checked Nov 28):
  docs say a **free trial is included**, but paid data plans start at
  **$500/month** for ongoing use — trial length and whether a card is asked
  are NOT verified; check at signup. For the 5-day hackathon the trial
  should cover it. **Fallback (verified live Nov 28):** if the trial is
  blocked, the keeper can read SOL/USD from the Jupiter Price API v3 —
  free, no key: `GET https://api.jup.ag/price/v3?ids=So11111111111111111111111111111111111111112`
  (responds with `usdPrice`). Same resolve rules apply, but the README must
  then say "resolved from Jupiter" — never claim Pyth when it isn't.
- **Usage (off-chain read — all the keeper needs):**
  ```ts
  import { HermesClient } from "@pythnetwork/hermes-client";
  const client = new HermesClient("https://hermes.pyth.network", {
    accessToken: process.env.PYTH_API_KEY,
  });
  const updates = await client.getLatestPriceUpdates([SOL_USD_FEED_ID]);
  // price = parsed[0].price.price * 10 ** parsed[0].price.expo
  ```
  Install: `npm install @pythnetwork/hermes-client`.
  The keeper reads prices OFF-chain and signs `resolveMarket` itself — no
  on-chain Pyth account, no pull-oracle transaction needed. (The old push
  model — fixed on-chain `Crypto.SOL/USD` account — is deprecated; ignore
  any tutorial showing it.)
- Links: https://docs.pyth.network/llms-price-feeds-core.txt ·
  https://github.com/locallaunchsc-cloud/solana-dev-skills/blob/HEAD/pyth-oracle/SKILL.md

## C. UX references — what the best short-window markets look like

Polymarket now HAS 5-minute windows (see §F correction). Study these, copy
the patterns, beat them on Solana-native speed + on-chain settlement:

- **Polymarket Up/Down (BTC, 15-min + 60-min on US app; 5-min windows exist
  via the terminal ecosystem):** the screen centers on a live candle chart,
  the strike ("price to beat"), a countdown timer, and two buttons — Up /
  Down — each showing live odds. Cash out early is supported. Live chat
  lights up around cash-outs. Resolution: Chainlink TWAP at window start
  sets the strike, TWAP at end sets the final price; **a tie goes to Up**.
- **Strikepit (terminal for Polymarket 5-/15-min windows):** one screen —
  window, index vs strike, order book, one-click bet. Shows the leader, the
  cheaper side's price, and payout per share. Past windows open for review.
  This is the closest UX model to copy for FlashMarkets.
- **Kalshi (CFTC):** shortest crypto contract is 15 min — still true, and
  the reason "no 5-min on any CFTC exchange" stays valid.
- **Patterns to copy into our Day-3 frontend:**
  1. Strike line on the chart + **S−K distance** (how far the index is
     from the strike, signed) — the number traders actually watch.
  2. Countdown + live odds ON the YES/NO buttons + payout per share.
  3. Past windows reviewable (result + your P&L).
  4. One-tap trade (burner wallet = our version of Polymarket's
     one-click/session-key flow).
  5. **Define the tie rule in the README before Day 2:** Polymarket gives
     ties to Up. Recommend the same (YES wins on `price >= strike`), stated
     explicitly — never leave it ambiguous.
  6. **TWAP vs spot (design decision, Day 2):** Polymarket resolves on
     TWAP, not last price, so a final-second wick cannot decide the market.
     Our keeper uses a Pyth spot read — consider Pyth EMA price, or
     averaging the last N seconds, for the expiry read. At minimum, document
     which price the keeper uses and why.
- Links: https://strikepit.com/docs ·
  https://www.actionnetwork.com/prediction-markets/polymarket/up-down ·
  https://www.polysyncer.com/blog/polymarket-15-minute-crypto-markets ·
  https://www.crypticorn.com/ultimate-guide-polymarket-crypto-trading/

## D. What wins hackathons (Colosseum record, refreshed)

- **The pitch video is the first thing judges see** — and the most important
  element. Six things in under 3 min: team, product + working demo, market,
  how you reach first users.
- **Only ~5.4% of submissions win** (293 winners / 5,428 projects,
  Renaissance→Cypherpunk). What separates winners is NOT more code or longer
  one-liners — it is building in public: **96% of winners have a linked X
  account vs 80% of non-winners.** Post progress from Day 1.
- **Story beats editing.** "A clear and well-structured narrative is more
  valuable than professional video editing." Winning one-liners name the user
  and the exact job, no adjectives.
- Judging criteria (Crypto World's Fair / Colosseum): product quality + code
  quality, market size + ecosystem impact, novelty, how blockchain makes it
  better, open code + composability, viable business + team that can build it.
- **Only work done during the hackathon is judged;** pre-existing work must
  be honestly disclosed. Our scaffold is pre-work — disclose it in the
  submission (it is a shell, no market logic; all product code is Dec 1–5).
- Links: https://plinthdeck.vercel.app/decks/talk-5428-projects.html ·
  https://github.com/superteamcanada/how-to-win-colosseum-hackathon/commit/b86beb7c9e6446268a2b6523a3f029d70fdee92f ·
  https://aifa.works/news/aifa-memory-colosseum-crypto-worlds-fair-2026

## E. OrbitFlare RPC — claim steps (confirmed on hackathon page)

1. Sign up at orbitflare.com **once the hackathon starts (Dec 1)**.
2. Join their Discord, open a support ticket with your account email +
   the hackathon name.
3. Upgraded to **Developer Plan for 7 days, no card**.
- Developer plan: 50 requests/s, 10 transactions/s, devnet gRPC, staked
  connections. Free tier (fallback): 10 RPS / 1 TPS.
- Docs: https://docs.orbitflare.com/products · pricing:
  https://api.orbitflare.com/pricing

## F. Corrections to the Nov 27 baseline

1. **"No 5-minute contract exists anywhere" is NO LONGER TRUE.**
   Polymarket runs 5-minute crypto windows (via its terminal ecosystem;
   US app has 15-min + 60-min; 5-min exists since the Sep 2025 Chainlink
   launch). **The gap is now: no 5-minute market ON SOLANA, and no on-chain
   AMM 5-minute market.** Pitch it that way — "the fastest prediction
   market that actually settles on-chain" — never claim 5-min is new
   globally. (Kalshi/CFTC 15-min shortest stays true.)
2. pm-AMM instruction count: kit says 34, older MetaDAO page says 26 —
   kit is current.
3. Registered: 859 (Nov 27) → 875 (Nov 28).

## G. Open items for Dec 1 (Day 1)

- [ ] Create free Pyth API key (see §B) — blocks ALL price reads.
- [ ] Claim OrbitFlare Developer plan (see §E).
- [ ] Verify the submission form when it opens (requirements were not
  published on Nov 27; assume public repo + deployed devnet URL + videos).
- [x] Tie rule + TWAP-vs-spot decision — DECIDED 2026-11-28 (see §C.5–6 and
  BUILD-BRIEF.md §3): tie → YES wins (`price >= strike`); resolve on Pyth
  EMA price, strike on aggregate price, 60 s freshness rule. Implemented as
  `keeper/src/pyth.cjs` + `keeper/test-pyth.cjs` (9/9 offline tests pass;
  live 401-no-key + 403-bad-key paths both verified and handled).


## H. Setup log — 2026-11-28 (Pyth + OrbitFlare, done early)

- **Pyth key SAVED + LIVE-TESTED ~10:27 WIB.** Key `flashmarkets-keeper`
  (Active, Demo trial to ~12 Dec 2026) in `keeper/.env` (mode 600,
  gitignored). Live Hermes read OK: aggregate + EMA returned, publish time
  seconds old. Key value recorded NOWHERE else.
- **OrbitFlare free plan ACTIVE ~10:32 WIB.** Account via Google as
  pujilestarieni8@gmail.com, GitHub @agungvg connected (needed for the free
  claim — Google-only sign-in was rejected at checkout). Solana Free, $0/mo,
  New York, renews 28 Dec 2026. Devnet RPC `http://devnet.rpc.orbitflare.com`,
  WS `ws://devnet.rpc.orbitflare.com`. Limits: 10 RPS / 1 TPS / 1M CU /
  devnet gRPC / 24h logs. License key in `keeper/.env`
  (`ORBITFLARE_LICENSE_KEY`).
- **VERIFIED LIVE (not as documented): the endpoint needs the license key as
  an `x-api-key` header.** Plain URL → `missing API key` (-32401). Header
  without whitelisted IP → `IP not whitelisted` (-32404). The dashboard's
  "API Key Mode Active — usable from any IP" did NOT by itself lift the IP
  check in live tests. Fix applied: VM IPv4 104.29.194.187 whitelisted on
  Devnet (Free plan = 1 devnet IP slot total; IPv6 cannot coexist — adding
  it replaced the IPv4, so IPv4 stays). After whitelisting, live test OK:
  `getVersion` solana-core 4.4.1, `getSlot` + `getHealth` ok — including
  through the exact `Connection` construction the keeper spike uses.
- **Wiring:** `keeper/spike/index.cjs` now builds its Connection with
  `{ commitment: "confirmed", httpHeaders: { "x-api-key": ORBITFLARE_KEY } }`
  (key from `ORBITFLARE_LICENSE_KEY`, empty headers fall back to public RPC
  behaviour). The app (`useBurnerWallet.ts`) does NOT send the key: it must
  never ship to the browser as `NEXT_PUBLIC_*` (any visitor could burn the
  quota) — Day 3 needs a Next.js API-route proxy (`/api/rpc`) injecting the
  header server-side. Until then `app/.env.local` stays on the public devnet
  RPC and the keeper (heavy polling) uses OrbitFlare.
- **Still Dec 1 only:** the free Developer upgrade (50 RPS / 10 TPS) via
  Discord ticket with account email + hackathon name.
- **Fragility note:** the whitelisted IP is this VM's egress IPv4. If the VM
  is replaced and the egress IP changes, the whitelist breaks — re-check
  `getVersion` after any replacement and re-whitelist if it 32404s.
