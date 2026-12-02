// FlashMarkets keeper — production entry point (Day 2).
//
// Modes:
//   node src/index.cjs --once                # validate config, exit 0
//   node src/index.cjs --dry-run [--hours N] # accelerated simulation (N hours, default 1)
//   node src/index.cjs                       # real on-chain loop (Ctrl-C to stop)
//
// The dry-run uses fake deps (no chain calls) and a virtual clock. It logs
// every would-be action (create strike, resolve price, outcome) to prove the
// loop without spending SOL. This is the Day-2 "done proof" while SOL was 0.
//
// Real mode runs the 5-minute market stream with on-chain execution. It
// also does a faucet re-check max once per hour (§1f). If SOL lands mid-run,
// the first cycle completes fully and we log every tx hash + Solscan link.
const fs = require("fs");
const os = require("os");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const { loadConfig } = require("./config.cjs");
const { KeeperEngine } = require("./core.cjs");
const { makeChainDeps } = require("./chain.cjs");
const { makeFakeDeps } = require("./dryrun.cjs");
const { StateStore } = require("./state.cjs");
const { feedFromState } = require("./market-feed.cjs");

const DEFAULT_STATE_FILE = path.join(__dirname, "..", "state", "keeper.json");

async function runDryRun(hours = 1) {
  console.log(`=== FlashMarkets keeper — DRY RUN (${hours}h simulated) ===`);
  const cfg = loadConfig();
  // NEVER touch the live state file: an earlier dry-run wrote fake markets
  // into state/keeper.json (fakeMarket1/2 still sit in its history). The
  // dry-run gets its own temp state file.
  const dryStateFile = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), "fm-dryrun-")),
    "keeper.json",
  );
  const deps = makeFakeDeps({ base: 100, amplitude: 5, period: 2400, seed: 42 });
  const engine = new KeeperEngine(deps, {
    durationSecs: cfg.durationSecs,
    seedUsdc: cfg.seedUsdc,
    initialPriceBps: cfg.initialPriceBps,
  }, dryStateFile);

  const SIM_HOUR_MS = 60 * 60 * 1000; // virtual ms per simulated hour
  const realStart = Date.now();
  let virtualNow = 0; // virtual unix seconds

  // Tick at 1 real second per simulated 5-min slot (12 slots/hour).
  // We'll drive the loop manually for the dry-run to show the market feed at each step.
  for (let hour = 0; hour < hours; hour++) {
    for (let slot = 0; slot < 12; slot++) {
      virtualNow = hour * 3600 + slot * 300;
      deps.setNow(virtualNow);
      await engine.tick();

      const state = engine.store.state;
      const a = state.active;
      const feed = feedFromState(state, virtualNow);
      console.log(
        `[slot ${hour * 12 + slot + 1}/${hours * 12}] ${a?.marketId || "—"} ` +
          (a ? `strike=$${a.strike.toFixed(4)} end=${a.endTs} status=${a.status}` : "waiting"),
      );
      if (a && a.status === "resolved") {
        console.log(
          `  → RESOLVED ${a.resolveSide?.toUpperCase()} @ $${a.resolvePrice?.toFixed(4)} ` +
            `(strike $${a.strike.toFixed(4)}, staleness ${a.stalenessSecs}s, ema=${!a.resolveEmaAbsent})`,
        );
      }
    }
  }

  // Close the last market at the final boundary.
  virtualNow = hours * 3600;
  deps.setNow(virtualNow);
  await engine.resolveActive();
  await engine.claimActive();

  // Final report
  const h = engine.store.state.history;
  console.log(`\n=== DRY RUN COMPLETE (${hours}h) ===`);
  console.log(`Markets created:  ${deps._history.created.length}`);
  console.log(`Markets resolved: ${deps._history.resolved.length}`);
  console.log(`Markets claimed:  ${deps._history.claimed.length}`);
  console.log(`Zero missed slots: ${h.every((m) => m.stalenessSecs <= 60) ? "YES" : "NO"}`);
  console.log(`All sequential: ${h.slice(1).every((m, i) => m.endTs > h[i].endTs) ? "YES" : "NO"}`);
  console.log(`Last market endTs: ${h.length ? h[h.length - 1].endTs : "N/A"}`);
}

async function runReal() {
  console.log(`=== FlashMarkets keeper — LIVE (devnet) ===`);
  const cfg = loadConfig();
  const stateFile = DEFAULT_STATE_FILE;
  const deps = await makeChainDeps(cfg, stateFile);

  console.log(`wallet: ${deps._wallet.toBase58()}`);
  console.log(`rpc: ${cfg.rpcUrl}`);
  console.log(`market duration: ${cfg.durationSecs}s, seed: ${cfg.seedUsdc} mUSDC`);
  console.log(`pyth feed: ${cfg.pythSolUsdFeedId}`);
  console.log(`state file: ${stateFile}`);
  console.log("starting 5-minute market stream... (Ctrl-C to stop)");

  const engine = new KeeperEngine(deps, {
    durationSecs: cfg.durationSecs,
    seedUsdc: cfg.seedUsdc,
    initialPriceBps: cfg.initialPriceBps,
  }, stateFile);

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log("\nshutting down gracefully...");
    deps._client?.program?.close?.();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  const tickEveryMs = 30 * 1000; // poll every 30s
  while (!shuttingDown) {
    const nowSecs = Math.floor(Date.now() / 1000);
    try {
      await deps.maybeFaucet(nowSecs);
      await engine.tick();
    } catch (e) {
      // A failed tick (e.g. one create rejected with InvalidDuration when
      // the VM clock swings behind chain time) must NEVER kill the stream:
      // log it and retry on the next tick. The stream died this way on
      // 2026-12-02 ~00:00 UTC after 37 good markets (one 0x177c).
      console.error(
        `[keeper ${new Date().toISOString()}] tick failed (will retry): ${e.message}`,
      );
    }
    if (!shuttingDown) await deps.sleep(tickEveryMs);
  }
}

async function main() {
  const args = process.argv.slice(2);

  if (args.includes("--once")) {
    try {
      loadConfig();
      console.log("config OK — exiting (--once)");
      process.exit(0);
    } catch (e) {
      console.error(`keeper config error: ${e.message}`);
      process.exit(1);
    }
  }

  if (args.includes("--dry-run")) {
    let hours = 1;
    const hIdx = args.indexOf("--hours");
    if (hIdx >= 0 && args[hIdx + 1]) hours = parseInt(args[hIdx + 1], 10);
    await runDryRun(hours);
    process.exit(0);
  }

  await runReal();
}

main().catch((e) => {
  console.error(`keeper fatal: ${e.message}`);
  console.error(e.stack);
  process.exit(1);
});