/**
 * usePositions — the burner's open + settled share holdings, read on-chain.
 *
 * WHY: after a buy, the success box was the ONLY place the trade appeared —
 * once dismissed, the shares were invisible anywhere in the app (Lyso
 * 2026-12-02: "Buy 3x ga muncul" — 3 buys had landed on-chain, 213.94 YES
 * on the live market, but nothing in the UI showed them).
 *
 * HOW: the live market's YES/NO mints come from its SDK account; every
 * settled market's mints come from useLiveMarket's locally-decoded
 * `settledAll` (yesMint @80 / noMint @112 in the raw account bytes — no
 * per-market fetch). All YES+NO ATAs are read in ONE batched
 * getMultipleAccountsInfo (chunks of 100, the RPC limit), retried on 429;
 * the SPL token amount is the u64 LE at byte offset 64 (6 decimals).
 * Refreshes whenever the market poll lands (live/settled inputs change),
 * so a buy shows up within ~15s — and right after a claim, via refresh().
 */
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Connection, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddress } from "@solana/spl-token";
import { withRpcRetry } from "@/lib/rpc-retry";
import type { LiveMarket, SettledMarketRef } from "./useLiveMarket";

const PUBLIC_RPC = "https://api.devnet.solana.com";

export interface Position {
  marketPda: PublicKey;
  name: string;
  strike: number;
  side: "yes" | "no";
  shares: number;
  resolved: boolean;
  winningSide: number; // 0=unresolved, 1=YES, 2=NO
  endTs: number;
  isLive: boolean;
}

function parseTokenAmount(data: Buffer | Uint8Array | null | undefined): number {
  if (!data || data.length < 72) return 0;
  const view = new DataView(
    (data as Uint8Array).buffer,
    (data as Uint8Array).byteOffset,
    (data as Uint8Array).byteLength,
  );
  return Number(view.getBigUint64(64, true)) / 1e6;
}

export function usePositions(
  burnerPk: string | null,
  liveMarket: LiveMarket | null,
  settledAll: SettledMarketRef[],
) {
  const [positions, setPositions] = useState<Position[]>([]);
  const [loading, setLoading] = useState(false);
  const inFlight = useRef(false);

  const fetch_ = useCallback(async () => {
    if (!burnerPk || inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    try {
      const conn = new Connection(PUBLIC_RPC, "confirmed");
      const burner = new PublicKey(burnerPk);
      const targets: {
        pda: PublicKey;
        name: string;
        strike: number;
        resolved: boolean;
        winningSide: number;
        endTs: number;
        isLive: boolean;
        yesMint: string;
        noMint: string;
      }[] = [];
      if (liveMarket && !liveMarket.resolved) {
        targets.push({
          pda: liveMarket.marketPda,
          name: liveMarket.name,
          strike: liveMarket.strike,
          resolved: false,
          winningSide: 0,
          endTs: liveMarket.endTs,
          isLive: true,
          yesMint: liveMarket.market.yesMint.toBase58(),
          noMint: liveMarket.market.noMint.toBase58(),
        });
      }
      for (const s of settledAll) {
        if (!s.yesMint || !s.noMint) continue;
        targets.push({
          pda: s.marketPda,
          name: s.name,
          strike: s.strike,
          resolved: true,
          winningSide: s.winningSide,
          endTs: s.endTs,
          isLive: false,
          yesMint: s.yesMint,
          noMint: s.noMint,
        });
      }
      if (targets.length === 0) {
        setPositions([]);
        return;
      }
      // Derive every YES+NO ATA, then read them in batches of 100.
      const atas = (
        await Promise.all(
          targets.flatMap((t, i) => [
            getAssociatedTokenAddress(new PublicKey(t.yesMint), burner).then((ata) => ({
              targetIdx: i,
              side: "yes" as const,
              ata,
            })),
            getAssociatedTokenAddress(new PublicKey(t.noMint), burner).then((ata) => ({
              targetIdx: i,
              side: "no" as const,
              ata,
            })),
          ]),
        )
      );
      const found = new Map<string, number>();
      for (let i = 0; i < atas.length; i += 100) {
        const chunk = atas.slice(i, i + 100);
        const infos = await withRpcRetry(
          () => conn.getMultipleAccountsInfo(chunk.map((a) => a.ata)),
          { attempts: 2, baseMs: 500 },
        );
        chunk.forEach((a, j) => {
          const amt = parseTokenAmount(infos?.[j]?.data as Buffer | undefined);
          if (amt > 0) found.set(`${a.targetIdx}:${a.side}`, amt);
        });
      }
      const out: Position[] = [];
      found.forEach((shares, key) => {
        const [idxStr, side] = key.split(":");
        const t = targets[Number(idxStr)];
        out.push({
          marketPda: t.pda,
          name: t.name,
          strike: t.strike,
          side: side as "yes" | "no",
          shares,
          resolved: t.resolved,
          winningSide: t.winningSide,
          endTs: t.endTs,
          isLive: t.isLive,
        });
      });
      // Live first, then newest settled first.
      out.sort((a, b) =>
        a.isLive === b.isLive ? b.endTs - a.endTs : a.isLive ? -1 : 1,
      );
      setPositions(out);
    } catch {
      // Keep the last good list on a read failure (429 etc.).
    } finally {
      setLoading(false);
      inFlight.current = false;
    }
  }, [burnerPk, liveMarket, settledAll]);

  // Refresh whenever the market poll lands (inputs change ~every 15s).
  useEffect(() => {
    fetch_();
  }, [fetch_]);

  return { positions, loading, refresh: fetch_ };
}
