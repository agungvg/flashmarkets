// FlashMarkets keeper — config (scaffold, 2026-11-28).
// Env only; no secrets in code, no chain calls here.
const { PublicKey } = require("@solana/web3.js");

const PROGRAM_ID = new PublicKey(
  "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y",
);
const USDC_MINT = new PublicKey(
  "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ",
);

function loadConfig(env = process.env) {
  // Brief: duration exactly 300s (on-chain minimum). The old 600 default was
  // a footgun — a missing env key silently made 10-min markets.
  const durationSecs = Number(env.MARKET_DURATION_SECS || 315);
  const seedUsdc = Number(env.SEED_USDC || 50);
  const initialPriceBps = Number(env.INITIAL_PRICE_BPS || 5000);
  if (!Number.isInteger(durationSecs) || durationSecs < 300) {
    throw new Error(
      `MARKET_DURATION_SECS must be an integer >= 300 (on-chain minimum), got ${env.MARKET_DURATION_SECS}`,
    );
  }
  if (!Number.isFinite(seedUsdc) || seedUsdc <= 0) {
    throw new Error(`SEED_USDC must be > 0, got ${env.SEED_USDC}`);
  }
  return {
    rpcUrl: env.RPC_URL || "https://api.devnet.solana.com",
    keypairPath: env.KEEPER_KEYPAIR_PATH || "./devnet-wallet.json",
    durationSecs,
    seedUsdc,
    initialPriceBps,
    // Verified live 2026-11-28 via Hermes listing endpoint (same ID every chain).
    pythSolUsdFeedId:
      env.PYTH_SOL_USD_FEED_ID ||
      "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
    // Free key from https://app.pyth.com/signup — Hermes 401s without it.
    // Warned, not fatal, in the scaffold heartbeat; getSolPrice() enforces it.
    pythApiKey: env.PYTH_API_KEY || "",
    programId: PROGRAM_ID,
    usdcMint: USDC_MINT,
    // Heartbeat only in the scaffold; the 5-min create/resolve loop lands Day 2.
    heartbeatSecs: Number(env.KEEPER_HEARTBEAT_SECS || 60),
  };
}

module.exports = { loadConfig };
