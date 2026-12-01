// FlashMarkets keeper — market-feed view (Day 2 §1d).
//
// Turns keeper state into the JSON shape the frontend / API will consume:
// live market (strike, prices, countdown, odds, outcome) + settled history.
// Pure function over state — offline-testable, no chain calls.
//
// Optional `liveOdds(marketPda)` dep injects a live AMM YES price when the
// frontend wires the feed; offline it defaults to the seeded 50%.

function oddsFromResolve(side) {
  if (side === "yes") return 100;
  if (side === "no") return 0;
  return 50; // unresolved -> seeded 50%
}

function feedFromState(state, nowSecs = Math.floor(Date.now() / 1000), liveOdds = null) {
  const live = state.active
    ? (() => {
        const a = state.active;
        const countdownSecs = Math.max(a.endTs - nowSecs, 0);
        return {
          marketId: a.marketId,
          marketPda: a.marketPda,
          name: a.name,
          strike: a.strike,
          initialPriceBps: a.initialPriceBps,
          startTs: a.startTs,
          endTs: a.endTs,
          countdownSecs,
          expired: countdownSecs === 0,
          status: a.status, // created | resolved | claimed
          oddsYes: a.status === "created" && liveOdds ? liveOdds : oddsFromResolve(a.resolveSide),
          currentAgg:
            a.status === "resolved" || a.status === "claimed" ? a.resolvePrice : a.createAggPrice,
          outcome: a.resolveSide ? (a.resolveSide === "yes" ? "YES" : "NO") : null,
          stalenessSecs: a.stalenessSecs != null ? a.stalenessSecs : null,
          createTx: a.createTx,
          resolveTx: a.resolveTx || null,
          claimTx: a.claimTx || null,
        };
      })()
    : null;

  const settled = (state.history || []).map((a) => ({
    marketId: a.marketId,
    marketPda: a.marketPda,
    name: a.name,
    strike: a.strike,
    endTs: a.endTs,
    outcome: a.resolveSide ? (a.resolveSide === "yes" ? "YES" : "NO") : null,
    resolvePrice: a.resolvePrice != null ? a.resolvePrice : null,
    resolveEma: a.resolveEma != null ? a.resolveEma : null,
    resolvePublishTime: a.resolvePublishTime != null ? a.resolvePublishTime : null,
    stalenessSecs: a.stalenessSecs != null ? a.stalenessSecs : null,
    resolveAttempts: a.resolveAttempts != null ? a.resolveAttempts : null,
    createTx: a.createTx,
    resolveTx: a.resolveTx || null,
    claimTx: a.claimTx || null,
  }));

  return {
    generatedAt: nowSecs,
    keeperPubkey: state.keeperPubkey || null,
    live,
    settledCount: settled.length,
    settled,
  };
}

module.exports = { feedFromState, oddsFromResolve };
