// FlashMarkets keeper — factory + resolve engine (Day 2).
//
// Pure scheduling/decision logic with injected deps, so it is unit-testable
// offline AND drives both the simulated 1-hour dry-run (mocked deps) and the
// real on-chain loop (chain.cjs deps).
//
// Rules (BUILD-BRIEF §3 / DAY2-BRIEF §1):
// - One binary market live at a time; duration = config (>=300s on-chain min).
// - Strike = Pyth SOL/USD aggregate at creation. Seeded at initialPriceBps 5000.
// - Resolve at/after endTs from Pyth EMA price (fallback: aggregate).
// - Resolve publish_time within 60s of endTs else re-fetch <=3x with backoff;
//   still stale -> resolve with freshest price and log staleness.
// - Tie (resolvePrice >= strike) -> YES wins.
// - Next creation scheduled from the previous market's endTs (one at a time).
// - Idempotency: every side-effect is gated on state so restart never
//   double-creates / double-resolves / double-claims.
const path = require("path");
const { StateStore } = require("./state.cjs");

const STALENESS_WINDOW_SECS = 60;
const MAX_RESOLVE_FETCHES = 3; // initial + up to 2 retries is also fine; we use 1 + 3 retries cap
const RESOLVE_BACKOFF_MS = [400, 1500, 4000];

/**
 * @param {object} deps
 *  now(): unix seconds
 *  getPyth(): Promise<{price, emaPrice?, publishTime}>
 *  createMarket({name,durationSecs,initialPriceBps,depositUsdc}):
 *     Promise<{marketId, marketPda, signature, endTs}>
 *  resolveMarket(marketPda, side): Promise<signature>
 *  claimWinnings(marketPda): Promise<signature>
 *  log(msg): void
 *  sleep(ms): Promise<void>
 */
class KeeperEngine {
  constructor(deps, cfg, stateFile) {
    this.deps = deps;
    this.cfg = cfg;
    this.store = new StateStore(stateFile);
    this.store.load();
  }

  now() {
    return Math.floor((this.deps.now ? this.deps.now() : Date.now()) / 1000);
  }
  log(m) {
    if (this.deps.log) this.deps.log(`[keeper ${new Date().toISOString()}] ${m}`);
  }

  /** True when a new market may be created right now (no live market, slot due). */
  shouldCreate(state, now) {
    if (state.active) return false;
    return now >= (state.nextCreateTs || 0);
  }

  async createMarket() {
    const state = this.store.state;
    const now = this.now();
    if (!this.shouldCreate(state, now)) return null;
    const pyth = await this.deps.getPyth();
    const strike = pyth.price; // aggregate at creation
    const name = `SOL > $${strike.toFixed(2)} @${now}`;
    const res = await this.deps.createMarket({
      name,
      durationSecs: this.cfg.durationSecs,
      initialPriceBps: this.cfg.initialPriceBps,
      depositUsdc: this.cfg.seedUsdc,
    });
    const startTs = now;
    const endTs = res.endTs || startTs + this.cfg.durationSecs;
    state.active = {
      marketId: res.marketId,
      marketPda: res.marketPda,
      name,
      strike,
      initialPriceBps: this.cfg.initialPriceBps,
      createAggPrice: pyth.price,
      createTx: res.signature,
      startTs,
      endTs,
      status: "created",
    };
    state.nextCreateTs = endTs; // next slot from this market's end
    this.log(
      `CREATE market ${res.marketPda} (id ${res.marketId}) strike $${strike.toFixed(4)} ` +
        `end ${endTs} tx ${res.signature}`,
    );
    this.store.save();
    return state.active;
  }

  /** Fetch a resolution-ready SOL/USD read, retrying on staleness. */
  async fetchResolvePrice(endTs) {
    const first = await this.deps.getPyth();
    let read = first;
    let attempts = 1;
    const stale = (r) => Math.abs(endTs - r.publishTime) > STALENESS_WINDOW_SECS;
    while (stale(read) && attempts < MAX_RESOLVE_FETCHES) {
      const backoff = RESOLVE_BACKOFF_MS[attempts - 1] || 4000;
      this.log(`resolve read stale (pub ${read.publishTime} vs end ${endTs}) — retry ${attempts}` + ` in ${backoff}ms`);
      if (this.deps.sleep) await this.deps.sleep(backoff);
      read = await this.deps.getPyth();
      attempts += 1;
    }
    return { read, attempts };
  }

  async resolveActive() {
    const state = this.store.state;
    const active = state.active;
    if (!active || active.status !== "created") return { resolved: false };
    const now = this.now();
    if (now < active.endTs) return { resolved: false }; // not due yet

    const { read, attempts } = await this.fetchResolvePrice(active.endTs);
    const emaAbsent = read.emaPrice == null;
    const price = emaAbsent ? read.price : read.emaPrice; // EMA, fallback aggregate
    const staleness = Math.round(active.endTs - read.publishTime);
    const side = price >= active.strike ? "yes" : "no"; // tie -> YES
    const sig = await this.deps.resolveMarket(active.marketPda, side);
    active.status = "resolved";
    active.resolveTx = sig;
    active.resolveSide = side;
    active.resolvePrice = price;
    active.resolveEma = read.emaPrice;
    active.resolvePublishTime = read.publishTime;
    active.stalenessSecs = staleness;
    active.resolveAttempts = attempts;
    active.resolveEmaAbsent = emaAbsent;
    state.nextCreateTs = active.endTs;
    this.log(
      `RESOLVE ${active.marketPda} -> ${side} @ $${price.toFixed(4)} (strike $${active.strike.toFixed(4)}, ` +
        `pub ${read.publishTime}, staleness ${staleness}s, emaAbsent ${emaAbsent}) tx ${sig}`,
    );
    if (staleness > STALENESS_WINDOW_SECS) {
      this.log(`WARN stale resolve (staleness ${staleness}s > ${STALENESS_WINDOW_SECS}s), used freshest available`);
    }
    this.store.save();
    return { resolved: true, side, sig };
  }

  async claimActive() {
    const state = this.store.state;
    const active = state.active;
    if (!active || active.status !== "resolved") return { claimed: false };
    // claimWinnings rejects with 0x1776 when the caller holds no winning
    // shares — observed 5/5 on no-trader markets (the keeper only holds the
    // LP seed). That is "nothing to claim", NOT a failure: it must not block
    // the residuals claim or strand the market in "resolved" (the old code
    // threw here, which crashed the keeper loop on every claim). Any other
    // error still throws so the next tick retries.
    let sig = null;
    try {
      sig = await this.deps.claimWinnings(active.marketPda);
    } catch (e) {
      if (/0x1776/.test(e.message || "")) {
        this.log(`CLAIM winnings: none held (0x1776), skipping to residuals`);
      } else {
        throw e;
      }
    }
    active.status = "claimed";
    active.claimTx = sig;
    // Creator residuals: the keeper seeded this market, so it owns them.
    // Best-effort only — a residuals failure must never fail the claim step
    // (e.g. zero residuals, or a dep without the method like the fake deps).
    if (this.deps.claimLpResiduals) {
      try {
        const rSig = await this.deps.claimLpResiduals(active.marketPda);
        active.lpResidualTx = rSig;
        this.log(`LP-RESIDUALS ${active.marketPda} tx ${rSig}`);
      } catch (e) {
        this.log(`LP residuals claim skipped/failed (winnings already claimed): ${e.message}`);
      }
    }
    this.log(`CLAIM ${active.marketPda} tx ${sig} — moving to history`);
    state.history.push({ ...active });
    state.active = null;
    this.store.save();
    return { claimed: true, sig };
  }

  /** One pass: resolve/claim due markets, else create the next slot. */
  async tick() {
    const state = this.store.state;
    this.store.state.lastRunTs = this.now();
    // 1. Resolve a created market once its end passes.
    if (state.active && state.active.status === "created") {
      await this.resolveActive();
    }
    // 2. Claim a resolved market (moves it to history).
    if (state.active && state.active.status === "resolved") {
      await this.claimActive();
    }
    // 3. Create the next market if a slot is due.
    if (!state.active) {
      await this.createMarket();
    }
    this.store.save();
  }

  /** Run `tick` until maxWallMs elapses (or forever if 0). Returns count. */
  async runStream({ maxWallMs = 0, tickEveryMs = 5000 } = {}) {
    const started = Date.now();
    let ticks = 0;
    for (;;) {
      await this.tick();
      ticks += 1;
      if (maxWallMs && Date.now() - started >= maxWallMs) break;
      if (this.deps.sleep) await this.deps.sleep(tickEveryMs);
    }
    return ticks;
  }
}

module.exports = { KeeperEngine, STALENESS_WINDOW_SECS, MAX_RESOLVE_FETCHES };
