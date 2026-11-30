// FlashMarkets — devnet constants. Single source of truth for the app.
// Same program ID runs on devnet + mainnet: ALWAYS pass the devnet mUSDC mint
// and a devnet RPC. Never paste a mainnet wallet key anywhere.
import { PublicKey } from "@solana/web3.js";

export const PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_PM_AMM_PROGRAM_ID ??
    "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y",
);

export const MUSDC_MINT = new PublicKey(
  process.env.NEXT_PUBLIC_MUSDC_MINT ??
    "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ",
);

export const RPC_URL =
  process.env.NEXT_PUBLIC_RPC_URL ?? "https://api.devnet.solana.com";

export const FAUCET_URL = "https://pm-amm-devnet.vercel.app/api/faucet";

/** Market cadence: one new market every 5 minutes; duration is exactly 300 s. */
export const MARKET_DURATION_SECS = 300;
/** Seed price: 50% YES. */
export const INITIAL_PRICE_BPS = 5000;
/** Liquidity seeded per market (mUSDC, human units). Tuned on the Day-1 spike. */
export const SEED_USDC = 50;
