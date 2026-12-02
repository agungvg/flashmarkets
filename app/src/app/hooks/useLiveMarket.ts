/**
 * useLiveMarket — reads the active pm-AMM market directly from the chain
 * in the browser via getProgramAccounts + SDK IDL decode.
 *
 * No keeper state file needed — reads from on-chain state.
 * Falls back to null when no active market exists (pre-market or between windows).
 *
 * Polling: every 15s when tab is visible, pauses when hidden (Page Visibility API).
 * Rate-limited public RPC: on 429, doubles the poll interval up to 60s.
 * Uses /api/rpc proxy for reads (OrbitFlare with API key when available).
 */
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Connection, PublicKey } from "@solana/web3.js";
import type { MarketAccount } from "@pm-amm/sdk";
import { PmAmmClient } from "@pm-amm/sdk";
import { capitalPhi } from "@pm-amm/sdk/math";
import { withRpcRetry } from "@/lib/rpc-retry";
import { PROGRAM_ID, MUSDC_MINT } from "@/lib/constants";

const PUBLIC_RPC = "https://api.devnet.solana.com";
const RPC_PROXY = "/api/rpc";
const POLL_BASE_MS = 15_000;
const POLL_MAX_MS = 60_000;

// The market account data size (from IDL) — used to filter with getProgramAccounts
// so we only get Market accounts, not all program accounts.
const MARKET_DATA_SIZE = 443;

// The keeper wallet that creates FlashMarkets' own stream (public; see
// keeper/devnet-wallet.json). The featured card + settled list show ONLY the
// keeper's markets: the program holds 2,513 accounts from many creators, and
// a foreign market can have an unparseable name (strike $0.00) or a long
// duration — showing it as "our" market is wrong. When the keeper is down,
// the card honestly shows WAITING instead of a broken foreign market.
const KEEPER_AUTHORITY = "GHGvRiYq5KvD3kQRPFEv56z6MgUQXJ98jUcGRsNjXR1u";

// Pyth SOL/USD feed ID
const PYTH_FEED_ID = "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
const HERMES_URL = "https://hermes.pyth.network";

export interface LiveMarket {
  marketPda: PublicKey;
  market: MarketAccount;
  name: string;
  strike: number;
  initialPriceBps: number;
  startTs: number;
  endTs: number;
  countdownSecs: number;
  expired: boolean;
  resolved: boolean;
  winningSide: number; // 0=unresolved, 1=YES, 2=NO
  // Rescaled reserves for live odds pricing
  reserveYes: number;
  reserveNo: number;
  lEff: number;
  // Volume estimate from totalLpShares (not exact but directional)
  totalLpShares: number;
  // Real pool liquidity: the vault token account's mUSDC balance (uiAmount).
  // totalLpShares is in the AMM's internal share units — dividing it by 1e6
  // gave absurd figures ($140 quadrillion). The vault balance is the truth.
  vaultBalanceUsdc?: number;
  // Resolution data (for settled markets)
  resolvePrice?: number;
  resolveEma?: number;
  stalenessSecs?: number;
}

function bufferToName(arr: number[]): string {
  try {
    // The name field is a fixed 64-byte array, NUL-padded — strip trailing
    // NULs or the UI shows trailing blank characters after the name.
    return new TextDecoder("utf-8", { fatal: false })
      .decode(new Uint8Array(arr))
      .replace(/\0+$/, "");
  } catch {
    return String(arr);
  }
}

/** Extract strike price from market name like "Will SOL be above $73.42 in 5 minutes?" */
function extractStrike(name: string): number {
  const match = name.match(/\$([\d.]+)/);
  return match ? parseFloat(match[1]) : 0;
}

/**
 * Compute live YES odds from rescaled reserves (mirrors pm-amm-helpers.ts marketState).
 * Returns price in [0, 1].
 */
function computeYesPrice(reserveYes: number, reserveNo: number, lEff: number): number {
  if (lEff <= 0) return 0.5;
  return Math.max(0.01, Math.min(0.99, capitalPhi((reserveNo - reserveYes) / lEff)));
}

/**
 * Decode the few fields needed to SELECT a market, straight from the raw
 * account bytes getProgramAccounts already returned — no extra RPC call.
 *
 * Offsets are absolute byte positions in the 443-byte market account
 * (verified live 2026-12-02 against two on-chain markets: a live one and a
 * resolved-NO one — endTs/startTs/resolved/winningSide all matched):
 *   startTs i64 @176, endTs i64 @184, resolved bool @312, winningSide u8 @313,
 *   authority Pubkey @8 (32 bytes, after the 8-byte discriminator).
 * Mint/name offsets verified 2026-12-02 by scanning raw bytes for the
 * SDK-decoded mints of GC9xYsNo: yesMint Pubkey @80, noMint Pubkey @112,
 * name [u8; 64] @315 (NUL-padded, "SOL > $72.28 @<unixTs>").
 * Mints + name are decoded ONLY for keeper markets — foreign accounts are
 * skipped right after the authority check, so the 2,500-account poll stays
 * cheap.
 *
 * WHY THIS EXISTS: the program now holds 2,513 market accounts. The old code
 * called client.fetchMarket() once PER account (2,513 sequential RPC
 * round-trips per 15s poll), so a poll never finished and the featured card
 * showed "No live market right now" forever — even with a live market
 * on-chain. Now selection is local; fetchMarket runs only for the chosen
 * candidate(s): 1 call for the active market, ≤5 for settled.
 */
function decodeMarketBasics(
  data: Buffer | Uint8Array,
): {
  startTs: number;
  endTs: number;
  resolved: boolean;
  winningSide: number;
  authority: string;
  yesMint?: string;
  noMint?: string;
  name?: string;
  strike?: number;
} | null {
  try {
    if (!data || data.length < 314) return null;
    const bytes = data as Uint8Array;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const authority = new PublicKey(bytes.subarray(8, 40)).toBase58();
    const base = {
      startTs: Number(view.getBigInt64(176, true)),
      endTs: Number(view.getBigInt64(184, true)),
      resolved: view.getUint8(312) !== 0,
      winningSide: view.getUint8(313),
      authority,
    };
    if (authority !== KEEPER_AUTHORITY) return base;
    const name = bufferToName(Array.from(bytes.subarray(315, 379)));
    return {
      ...base,
      yesMint: new PublicKey(bytes.subarray(80, 112)).toBase58(),
      noMint: new PublicKey(bytes.subarray(112, 144)).toBase58(),
      name,
      strike: extractStrike(name),
    };
  } catch {
    return null;
  }
}

/** Real pool liquidity: the vault token account's mUSDC balance. */
async function fetchVaultBalance(
  conn: Connection,
  vault: PublicKey,
): Promise<number | undefined> {
  try {
    const bal = await conn.getTokenAccountBalance(vault);
    return bal.value.uiAmount ?? undefined;
  } catch {
    return undefined;
  }
}

type ProgramMarketAccount = {
  pubkey: PublicKey;
  account: { data: Buffer | Uint8Array };
};

/** One getProgramAccounts call for the whole poll — shared by both selectors. */
async function fetchMarketAccounts(
  rpcUrl: string,
): Promise<ProgramMarketAccount[]> {
  const conn = new Connection(rpcUrl, "confirmed");
  const accounts = await conn.getProgramAccounts(PROGRAM_ID, {
    filters: [{ dataSize: MARKET_DATA_SIZE }],
    encoding: "base64",
  });
  return (accounts ?? []) as unknown as ProgramMarketAccount[];
}
async function fetchResolutionData(endTs: number): Promise<{
  resolvePrice: number;
  resolveEma: number;
  stalenessSecs: number;
} | null> {
  try {
    // Use the RPC proxy which has the API key server-side
    const res = await fetch(
      `${RPC_PROXY}?method=getHermesPrice&params=["${PYTH_FEED_ID}",${endTs}]`,
      { method: "GET", headers: { "Content-Type": "application/json" } }
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || !data.result) return null;
    const { price, emaPrice, publishTime } = data.result;
    if (price == null) return null;
    const nowSecs = Math.floor(Date.now() / 1000);
    const stalenessSecs = Math.abs(publishTime - endTs);
    return {
      resolvePrice: price,
      resolveEma: emaPrice ?? price,
      stalenessSecs,
    };
  } catch {
    return null;
  }
}

async function fetchActiveMarketFromChain(
  accounts: ProgramMarketAccount[],
  conn: Connection,
): Promise<{ market: LiveMarket; pda: PublicKey } | null> {
  if (!accounts || accounts.length === 0) return null;

  const nowSecs = Math.floor(Date.now() / 1000);

  // Select locally from the raw bytes — no RPC per account.
  // Prefer a LIVE market (closest to expiring); otherwise the most recently
  // ended one (just-ended, awaiting resolve). Never the oldest expired
  // account: with 2,513 markets on-chain, smallest-endTs overall grabs an
  // ancient expired market (wrong strike, "Expired" card) instead of the
  // keeper's current one — that is what the first re-verification showed.
  let livePda: PublicKey | null = null;
  let liveEndTs = Number.POSITIVE_INFINITY;
  let endedPda: PublicKey | null = null;
  let endedEndTs = 0;
  for (const { pubkey, account } of accounts) {
    const basics = decodeMarketBasics(account.data);
    if (!basics) continue;
    // Only the keeper's own markets — foreign ones can show strike $0.00.
    if (basics.authority !== KEEPER_AUTHORITY) continue;
    const isExpired = nowSecs >= basics.endTs;
    // Skip fully settled (claimed) markets
    if (isExpired && basics.resolved && basics.winningSide !== 0) continue;
    if (!isExpired) {
      if (basics.endTs < liveEndTs) {
        liveEndTs = basics.endTs;
        livePda = pubkey;
      }
    } else if (basics.endTs > endedEndTs) {
      endedEndTs = basics.endTs;
      endedPda = pubkey;
    }
  }
  const bestPda = livePda ?? endedPda;
  if (!bestPda) return null;

  // One RPC call: full decode of the chosen market only. Retried on 429,
  // and a read failure THROWS instead of returning null — without this,
  // one rate-limited read cleared the featured card to "No live market
  // right now" and the Trade panel's holdings to 0.00 (proven 2026-12-02
  // in the fresh-browser E2E: the first sell attempt 429'd and the Live
  // view briefly showed no market + "You hold: 0.00 YES shares", while
  // Positions still showed the full 18.27). Throwing lets the poll keep
  // the last good market and back off instead of flashing an empty state.
  const client = PmAmmClient.readOnly(conn, PROGRAM_ID, MUSDC_MINT);
  const m = await withRpcRetry(() => client.fetchMarket(bestPda), { attempts: 2 });
  if (!m) return null;

  const endTs = m.endTs.toNumber();
  const isExpired = nowSecs >= endTs;
  const startTs = m.startTs.toNumber();
  const lZero = Number(m.lZero);
  const lEff = lZero * Math.sqrt(Math.max(endTs - nowSecs, 1));
  const lLast = lZero * Math.sqrt(Math.max(endTs - m.lastAccrualTs.toNumber(), 1));
  const scale = lLast > 0 ? lEff / lLast : 1;
  const reserveYes = Number(m.reserveYes) * scale;
  const reserveNo = Number(m.reserveNo) * scale;
  const yesPrice = computeYesPrice(reserveYes, reserveNo, lEff);
  void yesPrice;

  // Fetch resolution data if market is resolved
  let resolvePrice: number | undefined;
  let resolveEma: number | undefined;
  let stalenessSecs: number | undefined;
  if (m.resolved && m.winningSide !== 0) {
    const resData = await fetchResolutionData(endTs);
    if (resData) {
      resolvePrice = resData.resolvePrice;
      resolveEma = resData.resolveEma;
      stalenessSecs = resData.stalenessSecs;
    }
  }

  const live: LiveMarket = {
    marketPda: bestPda,
    market: m,
    name: bufferToName(m.name as unknown as number[]),
    strike: extractStrike(bufferToName(m.name as unknown as number[])),
    initialPriceBps: m.initialPriceBps,
    startTs,
    endTs,
    countdownSecs: Math.max(endTs - nowSecs, 0),
    expired: isExpired,
    resolved: m.resolved,
    winningSide: m.winningSide,
    reserveYes,
    reserveNo,
    lEff,
    totalLpShares: Number(m.totalLpShares),
    // Real pool liquidity from the vault's mUSDC balance.
    vaultBalanceUsdc: await fetchVaultBalance(conn, m.vault),
    // Resolution data fetched from Pyth Hermes
    resolvePrice,
    resolveEma,
    stalenessSecs,
  };
  return { market: live, pda: bestPda };
}

/** Every settled keeper market, decoded locally from the poll's raw bytes
 * (no per-market fetch): PDA + winning side + YES/NO mints + name/strike.
 * Claim All scans this; the Positions tab reads balances from it. */
export interface SettledMarketRef {
  marketPda: PublicKey;
  winningSide: number;
  yesMint: string;
  noMint: string;
  name: string;
  strike: number;
  endTs: number;
}

/**
 * Fetch settled (resolved but unclaimed or just historical) markets.
 * Returns the `limit` resolved markets starting at `offset`, sorted by
 * endTs descending, plus the total count of resolved keeper markets and
 * the FULL list of settled market PDAs + winning sides (for Claim All,
 * which must scan every settled market, not just the page on screen).
 * Fetches resolution data from Pyth Hermes for each market.
 * The per-market fetchMarket is retried on 429 — without a retry, a
 * rate-limited read drops the row entirely and the list shows fewer
 * markets than the limit (proven 2026-12-02: "Showing 2 of 67" with a
 * limit of 5, and Load more seemingly doing nothing).
 */
async function fetchSettledMarkets(
  accounts: ProgramMarketAccount[],
  conn: Connection,
  limit = 5,
  offset = 0,
): Promise<{
  markets: LiveMarket[];
  total: number;
  all: SettledMarketRef[];
}> {
  if (!accounts || accounts.length === 0) return { markets: [], total: 0, all: [] };

  const nowSecs = Math.floor(Date.now() / 1000);

  // Select locally from the raw bytes: resolved markets, newest first.
  const picked: { pubkey: PublicKey; endTs: number; winningSide: number; yesMint: string; noMint: string; name: string; strike: number }[] = [];
  for (const { pubkey, account } of accounts) {
    const basics = decodeMarketBasics(account.data);
    if (!basics || !basics.resolved) continue;
    // Only the keeper's own markets.
    if (basics.authority !== KEEPER_AUTHORITY) continue;
    picked.push({ pubkey, endTs: basics.endTs, winningSide: basics.winningSide, yesMint: basics.yesMint ?? "", noMint: basics.noMint ?? "", name: basics.name ?? "", strike: basics.strike ?? 0 });
  }
  picked.sort((a, b) => b.endTs - a.endTs);
  const all: SettledMarketRef[] = picked.map(({ pubkey, winningSide, yesMint, noMint, name, strike, endTs }) => ({ marketPda: pubkey, winningSide, yesMint, noMint, name, strike, endTs }));
  const chosen = picked.slice(offset, offset + limit);
  if (chosen.length === 0) return { markets: [], total: picked.length, all };

  const client = PmAmmClient.readOnly(conn, PROGRAM_ID, MUSDC_MINT);

  // One RPC call per chosen market only (≤5), not per account on-chain —
  // run them in parallel so the settled list doesn't hold up the poll.
  const results = (
    await Promise.all(
      chosen.map(async ({ pubkey }): Promise<LiveMarket | null> => {
        let m: MarketAccount | null = null;
        try {
          m = await withRpcRetry(() => client.fetchMarket(pubkey), { attempts: 2 });
        } catch {
          return null;
        }
        if (!m || !m.resolved) return null;

        const endTs = m.endTs.toNumber();
        const startTs = m.startTs.toNumber();
        const lZero = Number(m.lZero);
        const lEff = lZero * Math.sqrt(Math.max(endTs - nowSecs, 1));
        const lLast = lZero * Math.sqrt(Math.max(endTs - m.lastAccrualTs.toNumber(), 1));
        const scale = lLast > 0 ? lEff / lLast : 1;
        const reserveYes = Number(m.reserveYes) * scale;
        const reserveNo = Number(m.reserveNo) * scale;

        // Fetch resolution data from Pyth Hermes
        let resolvePrice: number | undefined;
        let resolveEma: number | undefined;
        let stalenessSecs: number | undefined;
        if (m.winningSide !== 0) {
          const resData = await fetchResolutionData(endTs);
          if (resData) {
            resolvePrice = resData.resolvePrice;
            resolveEma = resData.resolveEma;
            stalenessSecs = resData.stalenessSecs;
          }
        }

        return {
          marketPda: pubkey,
          market: m,
          name: bufferToName(m.name as unknown as number[]),
          strike: extractStrike(bufferToName(m.name as unknown as number[])),
          initialPriceBps: m.initialPriceBps,
          startTs,
          endTs,
          countdownSecs: Math.max(endTs - nowSecs, 0),
          expired: nowSecs >= endTs,
          resolved: true,
          winningSide: m.winningSide,
          reserveYes,
          reserveNo,
          lEff,
          totalLpShares: Number(m.totalLpShares),
          // Real pool liquidity from the vault's mUSDC balance.
          vaultBalanceUsdc: await fetchVaultBalance(conn, m.vault),
          // Resolution data fetched from Pyth Hermes
          resolvePrice,
          resolveEma,
          stalenessSecs,
        };
      }),
    )
  ).filter((r): r is LiveMarket => r !== null);

  return {
    markets: results
      .sort((a, b) => b.endTs - a.endTs)
      .slice(0, limit),
    total: picked.length,
    all,
  };
}

export function useLiveMarket(rpcUrl = PUBLIC_RPC, settledLimit = 5, settledOffset = 0) {
  const [market, setMarket] = useState<LiveMarket | null>(null);
  const [settled, setSettled] = useState<LiveMarket[]>([]);
  const [settledTotal, setSettledTotal] = useState(0);
  // Every settled keeper market (PDA + winning side + mints + name, newest
  // first) — Claim All scans this, not just the page on screen.
  const [settledAll, setSettledAll] = useState<SettledMarketRef[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pollMs = useRef(POLL_BASE_MS);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visibleRef = useRef(true);

  const fetch_ = useCallback(async () => {
    if (!visibleRef.current) return;
    setLoading(true);
    setError(null);
    try {
      // One getProgramAccounts call per poll, shared by both selectors.
      const conn = new Connection(rpcUrl, "confirmed");
      const accounts = await fetchMarketAccounts(rpcUrl);
      // Run both selectors in parallel and show the live market as soon as
      // its fetch lands — the settled list (5 markets + Hermes reads) used
      // to hold the featured card back ~20s, so the first paint stayed on
      // WAITING long after a live market existed.
      const activeP = fetchActiveMarketFromChain(accounts, conn);
      const settledP = fetchSettledMarkets(accounts, conn, settledLimit, settledOffset);
      const result = await activeP;
      if (result) {
        setMarket(result.market);
      } else {
        setMarket(null);
      }
      const settledRes = await settledP;
      setSettled(settledRes.markets);
      setSettledTotal(settledRes.total);
      setSettledAll(settledRes.all);
      pollMs.current = POLL_BASE_MS; // reset backoff on success
    } catch (e) {
      const msg = e instanceof Error ? e.message : "fetch error";
      setError(msg);
      // Exponential backoff on error
      pollMs.current = Math.min(pollMs.current * 2, POLL_MAX_MS);
    } finally {
      setLoading(false);
    }
  }, [rpcUrl, settledLimit, settledOffset]);

  const schedule = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      await fetch_();
      schedule();
    }, pollMs.current);
  }, [fetch_]);

  useEffect(() => {
    const onVisChange = () => {
      visibleRef.current = document.visibilityState === "visible";
    };
    document.addEventListener("visibilitychange", onVisChange);
    visibleRef.current = document.visibilityState === "visible";

    fetch_();
    schedule();

    return () => {
      document.removeEventListener("visibilitychange", onVisChange);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [fetch_, schedule]);

  return { market, settled, settledTotal, settledAll, loading, error, refresh: fetch_ };
}

/**
 * useMarketOdds — compute live YES odds for a market from chain reserves.
 * Poll every 15s. Uses public RPC directly with SDK for proper decoding.
 */
export function useMarketOdds(market: LiveMarket | null, rpcUrl = PUBLIC_RPC) {
  const [yesPrice, setYesPrice] = useState(0.5);
  const [loading, setLoading] = useState(false);

  const compute = useCallback(async () => {
    if (!market) return;
    if (market.resolved) {
      setYesPrice(market.winningSide === 1 ? 1 : market.winningSide === 2 ? 0 : 0.5);
      return;
    }
    if (market.expired) {
      setYesPrice(market.winningSide === 1 ? 1 : market.winningSide === 2 ? 0 : 0.5);
      return;
    }
    setLoading(true);
    try {
      const conn = new Connection(rpcUrl, "confirmed");
      const client = PmAmmClient.readOnly(conn, PROGRAM_ID, MUSDC_MINT);
      const m = await client.fetchMarket(market.marketPda);
      if (!m) return;
      const nowSecs = Math.floor(Date.now() / 1000);
      const endTs = m.endTs.toNumber();
      const lZero = Number(m.lZero);
      const lEff = lZero * Math.sqrt(Math.max(endTs - nowSecs, 1));
      const lLast = lZero * Math.sqrt(Math.max(endTs - m.lastAccrualTs.toNumber(), 1));
      const scale = lLast > 0 ? lEff / lLast : 1;
      const x = Number(m.reserveYes) * scale;
      const y = Number(m.reserveNo) * scale;
      const price = computeYesPrice(x, y, lEff);
      setYesPrice(Math.max(0.01, Math.min(0.99, price)));
    } catch {
      // Keep last known price on error
    } finally {
      setLoading(false);
    }
  }, [market, rpcUrl]);

  useEffect(() => {
    compute();
    const id = setInterval(compute, 15_000);
    return () => clearInterval(id);
  }, [compute]);

  return { yesPrice, loading };
}