// FlashMarkets keeper — unit tests for src/state.cjs (offline).
// Run: node test-state.cjs  (exit 0 = all pass)
const assert = require("node:assert/strict");
const os = require("os");
const path = require("path");
const fs = require("fs");
const { StateStore } = require("./src/state.cjs");

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "fm-state-"));

async function main() {
  // 1. Missing file -> defaults, no throw.
  {
    const s = new StateStore(path.join(TMP, "missing.json"));
    s.load();
    assert.equal(s.state.active, null);
    assert.deepEqual(s.state.history, []);
    console.log("PASS 1 missing file -> defaults");
  }

  // 2. Save + reload round-trips an active market.
  {
    const file = path.join(TMP, "roundtrip.json");
    const s = new StateStore(file);
    s.load();
    s.state.active = {
      marketId: 7,
      marketPda: "pda7",
      name: "SOL > $100 @1",
      strike: 100,
      status: "created",
      endTs: 123456,
    };
    s.save();
    const s2 = new StateStore(file);
    s2.load();
    assert.equal(s2.state.active.marketId, 7);
    assert.equal(s2.state.active.strike, 100);
    assert.equal(s2.state.active.endTs, 123456);
    console.log("PASS 2 save + reload round-trip");
  }

  // 3. Corrupt file -> fresh defaults, no crash.
  {
    const file = path.join(TMP, "corrupt.json");
    fs.writeFileSync(file, "{not json!!");
    const s = new StateStore(file);
    s.load();
    assert.equal(s.state.active, null);
    console.log("PASS 3 corrupt file -> defaults (crash-safe)");
  }

  // 4. History persists across reload.
  {
    const file = path.join(TMP, "hist.json");
    const s = new StateStore(file);
    s.load();
    s.state.history.push({ marketId: 1, status: "claimed" });
    s.state.history.push({ marketId: 2, status: "claimed" });
    s.save();
    const s2 = new StateStore(file);
    s2.load();
    assert.equal(s2.state.history.length, 2);
    console.log("PASS 4 history persists");
  }

  console.log("state tests: 4/4 passed");
}

main().catch((e) => {
  console.error(`state tests FAILED: ${e.message}`);
  process.exit(1);
});
