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
