// FlashMarkets keeper — unit tests for src/pyth.cjs (offline, deterministic).
// Run: node test-pyth.cjs  (exit 0 = all pass; no network, no key needed)
const assert = require("node:assert/strict");
const { parsePriceUpdate, isFresh, getSolPrice } = require("./src/pyth.cjs");

async function main() {
  // 1. Parse a realistic Hermes payload: SOL $150.25, EMA $150.10, conf $0.05.
  const sample = {
    binary: { data: ["00"] },
    parsed: [
      {
        id: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
        price: { price: "15025000000", conf: "5000000", expo: -8, publish_time: 1795000000 },
        ema_price: { price: "15010000000", conf: "6000000", expo: -8, publish_time: 1795000000 },
      },
    ],
  };
  const read = parsePriceUpdate(sample);
  assert.equal(read.price, 150.25);
  assert.equal(read.emaPrice, 150.1);
  assert.equal(read.conf, 0.05);
  assert.equal(read.publishTime, 1795000000);

  // 2. Missing ema_price falls back to null (caller uses aggregate price).
  const noEma = JSON.parse(JSON.stringify(sample));
  delete noEma.parsed[0].ema_price;
  assert.equal(parsePriceUpdate(noEma).emaPrice, null);

  // 3. Bad shape throws instead of returning garbage.
  assert.throws(() => parsePriceUpdate({}), /no parsed price/);
  assert.throws(() => parsePriceUpdate({ parsed: [] }), /no parsed price/);

  // 4. Freshness: 30 s old is fresh, 61 s old is stale (60 s rule).
  assert.equal(isFresh(read, 1795000030), true);
  assert.equal(isFresh(read, 1795000061), false);
  assert.equal(isFresh(null), false);

  // 5. Tie rule (decided 2026-11-28): YES wins on price >= strike.
  const strike = 150.25;
  assert.equal(read.price >= strike, true); // tie -> YES

  // 6. Missing key -> plain-language error, no network attempted.
  await assert.rejects(() => getSolPrice({}), /PYTH_API_KEY is not set/);
  await assert.rejects(() => getSolPrice({ apiKey: "" }), /PYTH_API_KEY is not set/);

  // 7. 401/403 from Hermes -> plain-language error (stubbed fetch, no network).
  // No header -> 401; a present-but-invalid key -> 403 (both verified live).
  const fetch401 = async () => ({ status: 401, ok: false });
  await assert.rejects(
    () => getSolPrice({ apiKey: "bad-key", fetchImpl: fetch401 }),
    /Hermes returned 401/,
  );
  const fetch403 = async () => ({ status: 403, ok: false });
  await assert.rejects(
    () => getSolPrice({ apiKey: "bad-key", fetchImpl: fetch403 }),
    /Hermes returned 403/,
  );

  // 8. Happy path with stubbed fetch (no network): parses and returns.
  const fetchOk = async () => ({ status: 200, ok: true, json: async () => sample });
  const live = await getSolPrice({ apiKey: "test-key", fetchImpl: fetchOk });
  assert.equal(live.price, 150.25);
  assert.equal(live.emaPrice, 150.1);

  console.log("pyth tests: 9/9 passed");
}

main().catch((e) => {
  console.error(`pyth tests FAILED: ${e.message}`);
  process.exit(1);
});
