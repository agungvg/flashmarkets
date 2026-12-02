// FlashMarkets keeper — real chain adapter (Day 2 §1f).
//
// Thin wrapper around @pm-amm/sdk's send.* methods.
// Handles: keypair loading, provider setup, ATA vs non-ATA token accounts,
// faucet re-check (once/hour), and the exact deps expected by core.cjs.
//
// NOTE: The faucet creates a NON-ATA token account for the keeper wallet.
// This adapter does NOT touch swap/trade; it only does createMarket, resolveMarket,
// claimWinnings. Those don't need the mUSDC account to be an ATA (the deposit
// is routed through the program's vault logic). But if we ever add trading,
// use getTokenAccountsByOwner on public RPC to find the correct token account.
const fs = require("fs");
const { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } = require("@solana/web3.js");
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const { PmAmmClient } = require("@pm-amm/sdk");
const { getSolPrice } = require("./pyth.cjs");
const { loadConfig } = require("./config.cjs");

const FAUCET_URL = "https://pm-amm-devnet.vercel.app/api/faucet";
const PUBLIC_RPC = "https://api.devnet.solana.com";

/** Confirm a transaction via HTTP getSignatureStatuses polling (avoids WS SSL issues). */
async function confirmHttp(conn, signature, maxAttempts = 60, delayMs = 2000) {
  for (let i = 0; i < maxAttempts; i++) {
    const status = await conn.getSignatureStatuses([signature]);
    const val = status.value[0];
    if (val?.confirmationStatus === "confirmed" || val?.confirmationStatus === "finalized") return;
    if (val?.err) throw new Error(`tx failed: ${JSON.stringify(val.err)}`);
    await new Promise((r) => setTimeout(r, delayMs));
  }
  throw new Error(`tx not confirmed after ${maxAttempts * delayMs}ms`);
}

/**
 * @param {object} cfg - from loadConfig()
 * @param {string} stateFile - path to keeper state (for lastFaucetTs)
 * @returns {object} deps for KeeperEngine
 */
async function makeChainDeps(cfg, stateFile) {
  // Load keypair.
  const secret = JSON.parse(fs.readFileSync(cfg.keypairPath, "utf8"));
  const kp = Keypair.fromSecretKey(Uint8Array.from(secret));

  // Connection: use public devnet RPC (WS disabled due to SSL issues in this VM).
  // We monkey-patch confirmTransaction to use HTTP polling.
  const connection = new Connection(PUBLIC_RPC, { commitment: "confirmed", wsEndpoint: false });
  // Override confirmTransaction to use HTTP polling instead of WS.
  connection.confirmTransaction = async (signature, commitment) => {
    await confirmHttp(connection, signature);
    return { value: { err: null } };
  };

  const provider = new AnchorProvider(connection, new Wallet(kp), { commitment: "confirmed" });
  const client = PmAmmClient.fromProvider(provider, cfg.programId, cfg.usdcMint);

  // State reference for faucet timestamp.
  const store = { state: { lastFaucetTs: 0 } };
  if (fs.existsSync(stateFile)) {
    try {
      store.state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    } catch {}
  }

  const log = (m) => console.log(`[keeper ${new Date().toISOString()}] ${m}`);

  // Persist the faucet throttle timestamp (success OR 429) so the next
  // re-check is in an hour, not on the next 30s tick. Before this fix the
  // 429 path never updated the timestamp: the keeper POSTed the faucet
  // every tick (~120 pointless 429s/hour, seen in stream-day4d.log).
  function persistFaucetTs(nowSecs) {
    store.state.lastFaucetTs = nowSecs;
    // Merge into the FRESH on-disk state and write atomically: the engine
    // may have saved a newer active market since startup, and a raw
    // write of our startup snapshot would wipe it (restart -> double-create).
    let current = {};
    try {
      current = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    } catch {}
    current.lastFaucetTs = nowSecs;
    const tmp = `${stateFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(current, null, 2));
    fs.renameSync(tmp, stateFile);
  }

  // Faucet re-check (max once per hour, §1f). Returns true if faucet was called.
  async function maybeFaucet(nowSecs) {
    if (nowSecs - (store.state.lastFaucetTs || 0) < 3600) return false;
    log("faucet re-check (≥1h since last claim)...");
    try {
      const res = await fetch(FAUCET_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet: kp.publicKey.toBase58() }),
      });
      const body = await res.json();
      if (!res.ok) {
        log(`faucet ${res.status}: ${body.error || body}`);
        // A 429 means "already used, try again later" — throttle for an
        // hour instead of retrying on the next 30s tick.
        persistFaucetTs(nowSecs);
        return false;
      }
      // Confirm via HTTP polling (public RPC WS has SSL issues in this env).
      await confirmHttp(connection, body.signature);
      if (body.sol) log(`faucet also sent ${body.sol} devnet SOL`);
      persistFaucetTs(nowSecs);
      log(`faucet ok: ${body.amount} mUSDC, sol=${body.sol || 0}`);
      return true;
    } catch (e) {
      log(`faucet error: ${e.message}`);
      return false;
    }
  }

  return {
    now: () => Date.now(),
    log,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),

    getPyth: async () => {
      const read = await getSolPrice({ apiKey: cfg.pythApiKey });
      // Return exactly the shape core expects.
      return {
        price: read.price,
        emaPrice: read.emaPrice,
        publishTime: read.publishTime,
      };
    },

    createMarket: async ({ name, durationSecs, initialPriceBps, depositUsdc }) => {
      const { marketId, marketPda, signature } = await client.send.createMarket({
        name,
        durationSecs,
        initialPriceBps,
        depositUsdc,
      });
      // endTs not directly returned; compute from chain fetch for accuracy.
      const mkt = await client.fetchMarket(new PublicKey(marketPda));
      return {
        marketId: marketId.toNumber ? marketId.toNumber() : Number(marketId),
        marketPda,
        signature,
        endTs: mkt.endTs.toNumber(),
      };
    },

    resolveMarket: async (marketPda, side) => {
      const sig = await client.send.resolveMarket(new PublicKey(marketPda), side);
      return sig;
    },

    claimWinnings: async (marketPda) => {
      const sig = await client.send.claimWinnings(new PublicKey(marketPda));
      return sig;
    },

    claimLpResiduals: async (marketPda) => {
      const sig = await client.send.claimLpResiduals(new PublicKey(marketPda));
      return sig;
    },

    // Creator residuals (the keeper seeds the market, so it owns them).
    // Mirrors claimWinnings; core calls it best-effort after winnings.
    claimLpResiduals: async (marketPda) => {
      const sig = await client.send.claimLpResiduals(new PublicKey(marketPda));
      return sig;
    },

    // Extras for status / debugging
    _client: client,
    _connection: connection,
    _wallet: kp.publicKey,
    maybeFaucet,
    store,
  };
}

module.exports = { makeChainDeps, FAUCET_URL };