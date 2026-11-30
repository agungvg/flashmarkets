# FlashMarkets keeper

Creates a new 5-minute SOL-price market every 5 minutes and resolves it at expiry from the Pyth SOL price. The market stream is the product; the frontend is just the door.

## Status

**Skeleton (2026-11-28).** Heartbeat loop only — no market logic yet.

- Day 1: run the spike in `spike/` (vendored pm-AMM quickstart) — full create → trade → resolve → claim cycle on devnet, record tx hashes in `PROGRESS.md`. Resolve the Pyth SOL/USD **devnet** feed ID from Pyth docs.
- Day 2: the create → wait → resolve loop lands in `src/index.cjs`, with idempotency (one market per 5-min slot, resolve-once — state file in `state/`, gitignored), retry with backoff, and crash recovery (on restart: resolve any ended-but-unresolved markets it owns, then resume the cadence).

## Run

```bash
cp ../.env.example .env   # devnet only; keypair file is gitignored
npm install
node src/index.cjs --once # validate config
npm start                 # heartbeat loop
```

## Rules

- Devnet only. Never load a mainnet keypair here.
- The keeper wallet is the market authority: it creates AND resolves. Keep its keypair file out of git (see root `.gitignore`).
- Faucet: 1 claim/wallet/hour — never loop on a 429.
- Public devnet RPC is rate-limited: batch reads, poll ≥ 15 s, back off on 429.

## Price rules (decided 2026-11-28, see BUILD-BRIEF.md §3 + REFERENCES §C)

- Source: Pyth SOL/USD, read off-chain from Hermes (`keeper/src/pyth.cjs`).
  Feed ID `0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d`.
  A free `PYTH_API_KEY` is required — Hermes 401s without it.
- Strike = Pyth aggregate price at creation. Resolve price = Pyth EMA price
  at/after `endTs` (EMA is time-weighted, so a final-second wick can't decide
  the market); fall back to aggregate only if `ema_price` is absent.
- **Tie: YES wins** (`resolvePrice >= strike`), matching Polymarket.
- Freshness: resolve price's `publish_time` within 60 s of `endTs`, else
  re-fetch up to 3 times with backoff, then resolve with the freshest
  available and log the staleness.
- Record strike, resolve price, both publish times, and the tx hash in the
  keeper state file and on the status page.
