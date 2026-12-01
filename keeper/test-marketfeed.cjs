// FlashMarkets keeper — unit tests for src/market-feed.cjs (offline).
// Run: node test-marketfeed.cjs  (exit 0 = all pass)
const assert = require("node:assert/strict");
const { feedFromState, oddsFromResolve } = require("./src/market-feed.cjs");

const NOW = 1_700_000_500;

function liveState(over = {}) {
  return {
    keeperPubkey: "GHRx",
    active: {
      marketId: 11,
      marketPda: "pda11",
      name: "SOL > $100 @1700000000",
      strike: 100,
      initialPriceBps: 5000,
      startTs: 1700000000,
      endTs: 1700000300,
      status: "created",
      createAggPrice: 100.1,
      createTx: "tx1",
      resolveSide: null,
      stalenessSecs: null,
      ...over,
    },
    history: [],
  };
}

async function main() {
  // 1. Live created market: countdown, odds 50 (unresolved), no outcome.
  {
    const feed = feedFromState(liveState(), NOW);
    assert.ok(feed.live, "live present");
    assert.equal(feed.live.countdownSecs, 0, "market expired at NOW");
    assert.equal(feed.live.marketPda, "pda11");
    assert.equal(feed.live.status, "created");
    assert.equal(feed.live.oddsYes, 50);
    assert.equal(feed.live.outcome, null);
    assert.equal(feed.live.expired, true);
    console.log("PASS 1 live created market feed (expired at NOW)");
  }

  // 2. Expired live market reports countdown 0.
  {
    const st = liveState({ endTs: 1700000400 });
    const feed = feedFromState(st, 1700000500);
    assert.equal(feed.live.countdownSecs, 0);
    assert.equal(feed.live.expired, true);
    console.log("PASS 2 expired -> countdown 0");
  }

  // 3. Resolved live market shows outcome + resolved odds.
  {
    const st = liveState({
      status: "resolved",
      resolveSide: "yes",
      resolvePrice: 101.2,
      stalenessSecs: 2,
      createTx: "tx1",
      resolveTx: "txR",
    });
    const feed = feedFromState(st, NOW);
    assert.equal(feed.live.outcome, "YES");
    assert.equal(feed.live.oddsYes, 100);
    assert.equal(feed.live.resolveTx, "txR");
    console.log("PASS 3 resolved live -> outcome YES, odds 100");
  }

  // 4. Settled history entries shaped for the frontend.
  {
    const st = liveState();
    st.active = null;
    st.history.push({
      marketId: 5,
      marketPda: "pda5",
      name: "SOL > $90 @x",
      strike: 90,
      endTs: 1700000000,
      resolveSide: "no",
      resolvePrice: 88.4,
      resolveEma: 88.41,
      resolvePublishTime: 1700000001,
      stalenessSecs: 1,
      resolveAttempts: 1,
      createTx: "tc",
      resolveTx: "tr",
    });
    const feed = feedFromState(st, NOW);
    assert.equal(feed.live, null);
    assert.equal(feed.settledCount, 1);
    assert.equal(feed.settled[0].outcome, "NO");
    assert.equal(feed.settled[0].resolvePrice, 88.4);
    assert.equal(feed.settled[0].stalenessSecs, 1);
    console.log("PASS 4 settled history feed");
  }

  // 5. oddsFromResolve edge mapping.
  assert.equal(oddsFromResolve("yes"), 100);
  assert.equal(oddsFromResolve("no"), 0);
  assert.equal(oddsFromResolve(null), 50);
  console.log("PASS 5 oddsFromResolve mapping");

  console.log("market-feed tests: 5/5 passed");
}

main().catch((e) => {
  console.error(`market-feed tests FAILED: ${e.message}`);
  process.exit(1);
});
