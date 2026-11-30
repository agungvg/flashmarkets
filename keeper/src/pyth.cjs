// FlashMarkets keeper — Pyth price reader (scaffold, 2026-11-28).
//
// Reads SOL/USD off-chain from Hermes (Pyth's price service). The keeper only
// needs off-chain reads: it signs resolveMarket itself, so no on-chain Pyth
// account and no pull-oracle transaction are involved.
//
// Verified facts (2026-11-28, see REFERENCES-2026-11-28.md §B):
// - SOL/USD feed ID is the same on every chain:
//   0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d
// - Since Aug 26, 2026 Hermes REQUIRES a free API key for price updates:
//   GET /v2/updates/price/latest returns HTTP 401 without one. The feed
//   listing endpoint works keyless; the price endpoint does not. The
//   drop-in mirror (pyth.dourolabs.app/hermes) needs the same key.
// - Get a free key at https://app.pyth.com/signup (no card).
//
// Plain fetch on purpose: no extra dependency, and no ESM/CJS friction in
// this CJS keeper. Node 18+ ships a global fetch.
//
// Price rules (decided 2026-11-28, BUILD-BRIEF.md §3):
// - Strike = aggregate price at creation. Resolve price = EMA price at/after
//   endTs (time-weighted, so a final-second wick can't decide the market);
//   fall back to aggregate only if ema_price is absent.
// - Tie: YES wins (resolvePrice >= strike). Publish time must be within
//   60 s of endTs or the read is stale.

const HERMES_URL = "https://hermes.pyth.network";

const SOL_USD_FEED_ID =
  "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";

/** Scale a Hermes price component ({price, expo}) to a plain number. */
function scale(component) {
  return Number(component.price) * 10 ** component.expo;
}

/**
 * Parse one Hermes /v2/updates/price/latest response body into a price read.
 * Pure function — unit-tested in test-pyth.cjs, no network.
 * Returns { feedId, price, emaPrice, conf, publishTime } (prices in USD).
 */
function parsePriceUpdate(body) {
  const parsed = body && body.parsed && body.parsed[0];
  if (!parsed || !parsed.price) {
    throw new Error("Hermes response has no parsed price (unexpected shape)");
  }
  const price = scale(parsed.price);
  const emaPrice = parsed.ema_price ? scale(parsed.ema_price) : null;
  return {
    feedId: parsed.id,
    price,
    emaPrice,
    conf: parsed.price.conf != null ? scale({ price: parsed.price.conf, expo: parsed.price.expo }) : null,
    publishTime: parsed.price.publish_time,
  };
}

/** True when the read was published within maxAgeSecs of `nowSecs`. */
function isFresh(read, nowSecs = Math.floor(Date.now() / 1000), maxAgeSecs = 60) {
  if (!read || typeof read.publishTime !== "number") return false;
  return nowSecs - read.publishTime <= maxAgeSecs;
}

/**
 * Fetch the latest SOL/USD read from Hermes.
 * Throws a plain-language error on: missing key, 401 (bad/missing key),
 * any other non-200, or a bad response shape. Never returns a stale or
 * partial read silently.
 */
async function getSolPrice({ apiKey, fetchImpl = fetch } = {}) {
  if (!apiKey) {
    throw new Error(
      "PYTH_API_KEY is not set — Hermes returns 401 without it. " +
        "Get a free key at https://app.pyth.com/signup and set PYTH_API_KEY.",
    );
  }
  const url =
    `${HERMES_URL}/v2/updates/price/latest?ids[]=${SOL_USD_FEED_ID}`;
  let res;
  try {
    res = await fetchImpl(url, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
  } catch (e) {
    throw new Error(`Hermes request failed: ${e.message}`);
  }
  if (res.status === 401 || res.status === 403) {
    // No header at all -> 401; a present-but-invalid key -> 403 (verified
    // live Nov 28 with a dummy key). Both mean the same thing: fix the key.
    throw new Error(
      `Hermes returned ${res.status} — Pyth API key missing or invalid. ` +
        "Get a free key at https://app.pyth.com/signup and set PYTH_API_KEY.",
    );
  }
  if (!res.ok) {
    throw new Error(`Hermes returned HTTP ${res.status} for SOL/USD`);
  }
  return parsePriceUpdate(await res.json());
}

module.exports = { HERMES_URL, SOL_USD_FEED_ID, scale, parsePriceUpdate, isFresh, getSolPrice };
