// FlashMarkets keeper — SKELETON (pre-hackathon scaffold, 2026-11-28).
//
// Heartbeat loop only. NO market logic yet: no createMarket, no swap, no
// resolveMarket, no chain reads, no keypair loading. The Day-1 spike lives in
// ../spike/ (vendored pm-AMM quickstart, not run yet); the create → wait →
// resolve loop lands Day 2 per BUILD-BRIEF.md.
//
// Usage:
//   node src/index.cjs          # heartbeat loop (Ctrl-C to stop)
//   node src/index.cjs --once   # validate config and exit 0
const { loadConfig } = require("./config.cjs");

function main() {
  let cfg;
  try {
    cfg = loadConfig();
  } catch (e) {
    console.error(`keeper config error: ${e.message}`);
    process.exit(1);
  }

  console.log("flashmarkets keeper — scaffold (no market logic yet)");
  console.log(`  rpc: ${cfg.rpcUrl}`);
  console.log(`  market duration: ${cfg.durationSecs}s, seed: ${cfg.seedUsdc} mUSDC`);
  console.log(
    `  pyth SOL/USD feed: ${cfg.pythSolUsdFeedId} (API key still needed for live prices — see REFERENCES §B)`,
  );
  if (!cfg.pythApiKey) {
    console.log("  WARNING: PYTH_API_KEY is not set — price reads will 401 (free key: app.pyth.com/signup)");
  }

  if (process.argv.includes("--once")) {
    console.log("config OK — exiting (--once)");
    process.exit(0);
  }

  console.log(
    `heartbeat every ${cfg.heartbeatSecs}s — Day 2 wires the 5-min create/resolve loop here`,
  );
  const timer = setInterval(() => {
    console.log(
      `[${new Date().toISOString()}] keeper alive — scaffold, no markets created`,
    );
  }, cfg.heartbeatSecs * 1000);
  // No unref(): the interval is what keeps the keeper process alive.

  const shutdown = () => {
    clearInterval(timer);
    console.log("keeper stopping (scaffold)");
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main();
