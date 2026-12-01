// FlashMarkets keeper — unit tests for src/core.cjs (offline, deterministic).
// Run: node test-core.cjs  (exit 0 = all pass)
const assert = require("node:assert/strict");
const os = require("os");
const path = require("path");
const fs = require("fs");
const { KeeperEngine } = require("./src/core.cjs");
const { makeFakeDeps } = require("./src/dryrun.cjs");

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "fm-core-"));
const startTs = 1_700_000_000;

function fresh(cfg) {
  const deps = makeFakeDeps(base(cfg) || 100);
  const stateFile = path.join(TMP, `state-${Math.random().toString(36).slice(2)}.json`);
  const engine = new KeeperEngine(deps, { durationSecs: 300, seedUsdc: 50, initialPriceBps: 5000 }, stateFile);
  deps.setNow(startTs);
  return { deps, engine, stateFile };
}
function base() {
  return 100;
}

async function main() {
  // --- 1. Create: strike tracked, seeded 5000 bps, next slot scheduled ---
  {
    const { deps, engine } = fresh();
    await engine.tick();
    const state = engine.store.state;
    assert.ok(state.active, "active market created");
    assert.equal(state.active.initialPriceBps, 5000);
    assert.equal(state.active.status, "created");
    assert.equal(state.active.endTs, startTs + 300);
    assert.equal(state.nextCreateTs, startTs + 300, "next slot from market end");
    assert.ok(state.active.strike > 0 && state.active.strike < 200, "strike from Pyth");
    assert.equal(deps._history.created.length, 1);
    console.log("PASS 1 create + seed + next-slot scheduling");
  }

  // --- 2. One live market at a time (no double-create) ---
  {
    const { deps, engine } = fresh();
    await engine.tick();
    await engine.tick(); // same second, still active
    assert.equal(deps._history.created.length, 1, "no second create while live");
    console.log("PASS 2 one market live at a time");
  }

  // --- 3. Resolve + claim a created market after endTs, outcome YES ---
  {
    const { deps, engine } = fresh();
    await engine.tick(); // create at startTs -> end startTs+300
    deps.setNow(startTs + 301);
    await engine.tick(); // resolve + claim (succeeds, then a fresh slot creates next)
    const h = engine.store.state.history;
    assert.equal(h.length, 1, "market claimed into history");
    const settled = h[0];
    assert.equal(settled.status, "claimed");
    assert.equal(settled.resolveAttempts, 1);
    assert.equal(settled.resolveEmaAbsent, false, "EMA used");
    // Tie/outcome rule: resolveSide determined by resolvePrice >= strike.
    assert.ok(["yes", "no"].includes(settled.resolveSide), `valid outcome ${settled.resolveSide}`);
    // A new back-to-back market opened for the next slot (one-at-a-time preserved).
    const next = engine.store.state.active;
    assert.ok(next && next.marketId > settled.marketId, "next slot opened after close");
    assert.ok(next.endTs > settled.endTs, "next market strictly after this one");
    assert.equal(deps._history.claimed.length, 1);
    console.log("PASS 3 resolve + claim lifecycle (side=" + settled.resolveSide + " strike=" + settled.strike.toFixed(3) + " rp=" + settled.resolvePrice.toFixed(3) + ")");
  }

  // --- 4. Tie -> YES wins (resolvePrice exactly == strike) ---
  {
    const { deps, engine } = fresh();
    // Monkeypatch getPyth to return a price EXACTLY equal at create and resolve.
    const fixed = 100.0;
    deps.getPyth = async () => ({ price: fixed, emaPrice: fixed, publishTime: startTs });
    await engine.tick(); // create, strike = 100
    deps.getPyth = async () => ({ price: fixed, emaPrice: fixed, publishTime: startTs + 301 });
    deps.setNow(startTs + 301);
    await engine.tick(); // resolve -> tie
    const settled = engine.store.state.history[0];
    assert.equal(settled.strike, fixed);
    assert.equal(settled.resolvePrice, fixed);
    assert.equal(settled.resolvePrice >= settled.strike, true, "tie condition");
    assert.equal(settled.resolveSide, "yes", "TIE -> YES wins");
    console.log("PASS 4 tie -> YES");
  }

  // --- 5. Stale resolve price triggers retry, then resolves with freshest ---
  {
    const { deps, engine } = fresh();
    await engine.tick(); // create at startTs
    deps.setNow(startTs + 301);
    deps._stale(2); // first two fetches stale (240s back) -> must retry
    await engine.tick(); // resolve
    const settled = engine.store.state.history[0];
    assert.ok(settled.resolveAttempts >= 2, `retried (attempts=${settled.resolveAttempts})`);
    assert.ok(engine.deps._history.log.some((l) => l.includes("stale")), "staleness logged");
    console.log(`PASS 5 stale->retry (attempts=${settled.resolveAttempts}, staleness=${settled.stalenessSecs}s)`);
  }

  // --- 6. Idempotency: restart with same state file does NOT double-create ---
  {
    const { deps, engine, stateFile } = fresh();
    await engine.tick(); // create once, saved to state file
    const createdBefore = engine.deps._history.created.length;
    // Simulate a crash/restart: same state file, brand-new engine + deps.
    const deps2 = makeFakeDeps(100);
    deps2.setNow(startTs + 10);
    const engine2 = new KeeperEngine(deps2, { durationSecs: 300, seedUsdc: 50, initialPriceBps: 5000 }, stateFile);
    await engine2.tick();
    assert.equal(createdBefore, 1, "original created once");
    assert.equal(engine2.deps._history.created.length, 0, "restart creates nothing new while market live");
    assert.equal(engine2.store.state.active.status, "created", "state restored from disk");
    console.log("PASS 6 restart idempotency (no double-create)");
  }

  // --- 7. Hour-long dry run: 12 markets, every 5 min, zero missed slots ---
  {
    const { deps, engine } = fresh();
    const HOUR_MIN = 60 * 60;
    // Use the production tick() orchestration for all 12 create slots.
    for (let slot = 0; slot < 12; slot++) {
      deps.setNow(startTs + slot * 300);
      await engine.tick(); // slot 0 creates; later slots resolve+claim prev then create
      const a = engine.store.state.active;
      assert.ok(a && a.status === "created", `slot ${slot} opened a live market`);
      assert.equal(a.endTs - a.startTs, 300, "duration exactly 300s (on-chain min)");
    }
    // Close the 12th market at the hour boundary (t=3600) so none is left hanging.
    deps.setNow(startTs + HOUR_MIN);
    await engine.resolveActive();
    await engine.claimActive();

    const h = engine.store.state.history;
    const missed = h.filter((m) => m.stalenessSecs > 60);
    assert.equal(h.length, 12, "one market per 5-min slot = 12 in an hour");
    assert.equal(deps._history.created.length, 12);
    assert.equal(deps._history.resolved.length, 12);
    assert.equal(deps._history.claimed.length, 12);
    assert.equal(missed.length, 0, "no missed-close slots (staleness within window)");
    assert.equal(engine.store.state.active, null, "no dangling live market at hour end");
    // Every created market was closed (zero missed close events).
    assert.equal(h.every((m) => m.status === "claimed"), true, "all 12 claimed");
    const endTsRun = [...h].map((m) => m.endTs);
    for (let i = 1; i < endTsRun.length; i++) {
      assert.ok(endTsRun[i] > endTsRun[i - 1], "markets strictly sequential");
    }
    console.log("PASS 7 1-hour dry run: 12/12 markets, zero missed slots");
  }

  console.log("core tests: 7/7 passed");
}

main().catch((e) => {
  console.error(`core tests FAILED: ${e.message}\n${e.stack}`);
  process.exit(1);
});
