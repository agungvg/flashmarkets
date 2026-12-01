// FlashMarkets keeper — fake deps for the offline / dry-run simulation (Day 2 §1e).
//
// Deterministic, in-memory stand-ins for the chain adapter + Pyth so the keeper
// engine can be proven WITHOUT any on-chain execution while SOL is short. The
// fake price follows a real-ish path so both YES and NO (and on request, a tie)
// outcomes occur.
function makeFakeDeps({ base = 100, amplitude = 5, period = 2400, seed = 1 }) {
  const log = [];
  const created = [];
  const resolved = [];
  const claimed = [];
  let nowMs = 0; // ms, like Date.now() — core divides down to unix seconds
  let marketSeq = 0;
  let txSeq = 0;
  let staleLeftFetches = 0; // when >0, getPyth returns a stale publish_time (for retry tests)

  // Deterministic pseudo-random from seed (mulberry32).
  const rnd = (() => {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  })();

  const priceAt = (t) => base + amplitude * Math.sin((2 * Math.PI * t) / period) + (rnd() - 0.5) * 0.01;

  const secs = () => Math.floor(nowMs / 1000);
  const deps = {
    now: () => nowMs,
    setNow: (t) => {
      nowMs = t * 1000;
    },
    log: (m) => log.push(m),
    sleep: async () => {}, // no real waiting needed
    getPyth: async () => {
      const price = priceAt(secs());
      const ema = price - 0.02;
      let publishTime = secs();
      if (staleLeftFetches > 0) {
        staleLeftFetches -= 1;
        publishTime = secs() - 240; // >60s stale -> resolver must retry
      }
      return { price, emaPrice: ema, publishTime };
    },
    createMarket: async ({ name, durationSecs, initialPriceBps, depositUsdc }) => {
      marketSeq += 1;
      txSeq += 1;
      const rec = {
        marketId: marketSeq,
        marketPda: `fakeMarket${marketSeq}`,
        signature: `fakeCreateTx${txSeq}`,
        endTs: secs() + durationSecs,
      };
      created.push({ ...rec, name, initialPriceBps, depositUsdc });
      return rec;
    },
    resolveMarket: async (marketPda, side) => {
      // Optional: force the first (or first N) fetches to be stale before this
      // resolve by shifting what getPyth returned earlier — handled via a flag.
      txSeq += 1;
      const sig = `fakeResolveTx${txSeq}`;
      resolved.push({ marketPda, side, sig });
      return sig;
    },
    claimWinnings: async (marketPda) => {
      txSeq += 1;
      const sig = `fakeClaimTx${txSeq}`;
      claimed.push({ marketPda, sig });
      return sig;
    },
    // Test instrumentation + result accessors.
    _stale: (n) => {
      staleLeftFetches = n;
    },
    _history: { created, resolved, claimed, log },
  };
  return deps;
}

module.exports = { makeFakeDeps };
