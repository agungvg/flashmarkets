/**
 * Retry helper for idempotent RPC reads against the public devnet RPC.
 *
 * The public devnet RPC rate-limits per IP (429 "Connection rate limits
 * exceeded"). The FlashMarkets page alone makes ~11 direct RPC calls per
 * 15s poll (getProgramAccounts + 5 fetchMarket + 5 vault balances), plus
 * wallet-panel polls, claimable checks, and every trade's reads — so a
 * trade's very first read can 429 even when nothing is wrong (proven
 * 2026-12-02: Lyso's $50 trade failed on the gas-check getBalance with a
 * 429). A 429 is transient: retrying after 1–4s usually succeeds.
 *
 * Only use this for IDEMPOTENT READS (getBalance, fetchMarket,
 * getAccountInfo, getLatestBlockhash, getTokenAccountBalance, and the
 * confirm-poll, which only checks a signature that is already sent).
 * NEVER retry sendRawTransaction — a retried send can land twice.
 */
export async function withRpcRetry<T>(
  fn: () => Promise<T>,
  opts?: { attempts?: number; baseMs?: number },
): Promise<T> {
  const attempts = opts?.attempts ?? 3;
  const baseMs = opts?.baseMs ?? 1000;
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (!isRateLimitError(e) || i === attempts - 1) throw e;
      await new Promise((r) => setTimeout(r, baseMs * 2 ** i));
    }
  }
  throw lastErr;
}

export function isRateLimitError(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return /429|rate limit/i.test(msg);
}

/**
 * Confirm a signature fast: poll getSignatureStatuses every ~700ms.
 * web3.js's confirmTransaction polls ~2s and can leave a Trade/Claim
 * button locked for 10s+ on a slow RPC, so the user taps again and thinks
 * nothing executes (proven 2026-12-02: Lyso's back-to-back trades felt
 * stuck). Throws if the tx errored on-chain; returns "timeout" after
 * `timeoutMs` — a timeout does NOT mean the tx failed (usually the RPC
 * is just slow), so callers must still show the tx link and tell the
 * user to check Solscan instead of re-tapping.
 */
export async function confirmSignatureFast(
  conn: import("@solana/web3.js").Connection,
  signature: string,
  timeoutMs = 30_000,
): Promise<"confirmed" | "timeout"> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const res = await withRpcRetry(() => conn.getSignatureStatuses([signature]), {
      attempts: 2,
      baseMs: 500,
    });
    const st = res.value[0];
    if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") {
      return "confirmed";
    }
    if (st?.err) {
      throw new Error(`Transaction failed on-chain: ${JSON.stringify(st.err)}`);
    }
    if (Date.now() >= deadline) return "timeout";
    await new Promise((r) => setTimeout(r, 700));
  }
}
