// FlashMarkets keeper — crash-safe state store (Day 2).
//
// All keeper side-effects are recorded here so a restart never double-creates,
// double-resolves, or re-claims a market. The file lives in keeper/state/
// (gitignored). Writes are atomic: write to a temp file, then rename.
//
// Shape (single active market at a time; settled ones move to history):
// {
//   version: 1,
//   nextCreateTs: <unix s>,
//   active: null | {
//     marketId, marketPda, name, strike,
//     initialPriceBps, createAggPrice, createTx,
//     startTs, endTs,
//     status: "created" | "resolved" | "claimed",
//     resolveTx, resolveSide, resolvePrice, resolveEma,
//     resolvePublishTime, stalenessSecs, resolveAttempts, resolveEmaAbsent,
//     claimTx
//   },
//   history: [ <same shape as active for settled markets> ],
//   lastRunTs: 0,
//   lastFaucetTs: 0,          // §1f: faucet re-check max once per hour
//   liquidityInitialized: false   // ATA transfer of the non-ATA mUSDC done
// }
const fs = require("fs");
const path = require("path");

const DEFAULTS = () => ({
  version: 1,
  nextCreateTs: 0,
  active: null,
  history: [],
  lastRunTs: 0,
  lastFaucetTs: 0,
  liquidityInitialized: false,
});

class StateStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.state = DEFAULTS();
  }

  load() {
    try {
      const raw = fs.readFileSync(this.filePath, "utf8");
      const parsed = JSON.parse(raw);
      // Merge over defaults so forward/added fields don't disappear.
      this.state = { ...DEFAULTS(), ...parsed, history: parsed.history || [] };
      if (!this.state.active) this.state.active = null;
      this.state.history = this.state.history || [];
    } catch (e) {
      // Missing or corrupt file -> start fresh. Corrupt is logged by caller.
      this.state = DEFAULTS();
    }
    return this.state;
  }

  save() {
    if (!this.filePath) return;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2));
    fs.renameSync(tmp, this.filePath);
  }

  get active() {
    return this.state.active;
  }
  get history() {
    return this.state.history;
  }
}

module.exports = { StateStore, DEFAULTS };
