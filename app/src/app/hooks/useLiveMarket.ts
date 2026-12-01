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
import { PROGRAM_ID, MUSDC_MINT } from "@/lib/constants";

const PUBLIC_RPC = "https://api.devnet.solana.com";
const RPC_PROXY = "/api/rpc";
const POLL_BASE_MS = 15_000;
const POLL_MAX_MS = 60_000;

// The market account data size (from IDL) — used to filter with getProgramAccounts
// so we only get Market accounts, not all program accounts.
const MARKET_DATA_SIZE = 443;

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
  // Resolution data (for settled markets)
  resolvePrice?: number;
  resolveEma?: number;
  stalenessSecs?: number;
}

function bufferToName(arr: number[]): string {
  try {
    return new TextDecoder("utf-8", { fatal: false }).decode(new Uint8Array(arr));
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
 * Fetch resolution data from Pyth Hermes for a settled market.
 * Uses the historical endpoint /v2/updates/price/<endTs> to get the exact endTs read.
 * Returns { resolvePrice, resolveEma, stalenessSecs } or undefined if unavailable.
 */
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
  rpcUrl: string,
): Promise<{ market: LiveMarket; pda: PublicKey } | null> {
  const conn = new Connection(rpcUrl, "confirmed");

  // Fetch ALL market PDAs in one call using dataSize filter
  const accounts = await conn.getProgramAccounts(PROGRAM_ID, {
    filters: [{ dataSize: MARKET_DATA_SIZE }],
    encoding: "base64",
  });

  if (!accounts || accounts.length === 0) return null;

  const nowSecs = Math.floor(Date.now() / 1000);

  // Use PmAmmClient for decoding — handle errors per-market
  const client = PmAmmClient.readOnly(conn, PROGRAM_ID, MUSDC_MINT);

  let best: { market: LiveMarket; pda: PublicKey; endTs: number } | null = null;

  for (const { pubkey } of accounts) {
    let m: MarketAccount | null = null;
    try {
      m = await client.fetchMarket(pubkey);
    } catch {
      continue;
    }
    if (!m) continue;

    const endTs = m.endTs.toNumber();
    const isExpired = nowSecs >= endTs;

    // Skip fully settled (claimed) markets
    if (isExpired && m.resolved && m.winningSide !== 0) continue;

    // We want the market closest to expiring that is still live or just-ended
    if (!best || endTs < best.endTs) {
      const startTs = m.startTs.toNumber();
      const lZero = Number(m.lZero);
      const lEff = lZero * Math.sqrt(Math.max(endTs - nowSecs, 1));
      const lLast = lZero * Math.sqrt(Math.max(endTs - m.lastAccrualTs.toNumber(), 1));
      const scale = lLast > 0 ? lEff / lLast : 1;
      const reserveYes = Number(m.reserveYes) * scale;
      const reserveNo = Number(m.reserveNo) * scale;
      const yesPrice = computeYesPrice(reserveYes, reserveNo, lEff);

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
        marketPda: pubkey,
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
        // Resolution data fetched from Pyth Hermes
        resolvePrice,
        resolveEma,
        stalenessSecs,
      };
      best = { market: live, pda: pubkey, endTs };
    }
  }

  return best ?? null;
}

/**
 * Fetch settled (resolved but unclaimed or just historical) markets.
 * Returns up to `limit` resolved markets sorted by endTs descending.
 * Fetches resolution data from Pyth Hermes for each market.
 */
async function fetchSettledMarkets(
  rpcUrl: string,
  limit = 5,
): Promise<LiveMarket[]> {
  const conn = new Connection(rpcUrl, "confirmed");
  const client = PmAmmClient.readOnly(conn, PROGRAM_ID, MUSDC_MINT);

  const accounts = await conn.getProgramAccounts(PROGRAM_ID, {
    filters: [{ dataSize: MARKET_DATA_SIZE }],
    encoding: "base64",
  });

  if (!accounts || accounts.length === 0) return [];

  const nowSecs = Math.floor(Date.now() / 1000);
  const results: LiveMarket[] = [];

  for (const { pubkey } of accounts) {
    let m: MarketAccount | null = null;
    try {
      m = await client.fetchMarket(pubkey);
    } catch {
      continue;
    }
    if (!m || !m.resolved) continue;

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

    results.push({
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
      // Resolution data fetched from Pyth Hermes
      resolvePrice,
      resolveEma,
      stalenessSecs,
    });
  }

  return results
    .sort((a, b) => b.endTs - a.endTs)
    .slice(0, limit);
}

export function useLiveMarket(rpcUrl = PUBLIC_RPC) {
  const [market, setMarket] = useState<LiveMarket | null>(null);
  const [settled, setSettled] = useState<LiveMarket[]>([]);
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
      const result = await fetchActiveMarketFromChain(rpcUrl);
      const settledResult = await fetchSettledMarkets(rpcUrl, 5);
      if (result) {
        setMarket(result.market);
      } else {
        setMarket(null);
      }
      setSettled(settledResult);
      pollMs.current = POLL_BASE_MS; // reset backoff on success
    } catch (e) {
      const msg = e instanceof Error ? e.message : "fetch error";
      setError(msg);
      // Exponential backoff on error
      pollMs.current = Math.min(pollMs.current * 2, POLL_MAX_MS);
    } finally {
      setLoading(false);
    }
  }, [rpcUrl]);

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

  return { market, settled, loading, error, refresh: fetch_ };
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