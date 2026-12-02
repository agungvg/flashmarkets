/**
 * useClaim — claim winnings for resolved markets from the browser's burner wallet.
 * The burner wallet holds YES/NO tokens from a trade; when the market resolves
 * YES, the holder's YES tokens are worth 1 mUSDC each via claimWinnings.
 *
 * Send path: the claim instruction is built with client.ix.claimWinnings,
 * but the tx is assembled + signed + sent by hand (sendRawTransaction +
 * HTTP-poll confirm) — the SAME path useSwap uses, which is proven on a
 * real phone. The old code used client.send.claimWinnings, which goes
 * through Anchor's sendAndConfirm, and the browser claim never landed
 * (2026-12-02: Lyso's 133.09 YES shares stayed unclaimed with no error
 * shown — while the exact same ix simulates clean on-chain:
 * "Settled: 133090049 USDC paid"). Never route a browser write through
 * client.send.* again.
 *
 * winningBalance(marketPda, winningSide) reads the user's winning-side
 * token balance — the Claim button only shows when it is a confirmed
 * number > 0, so after a claim (which burns the shares) the button
 * disappears on the next check, and a market the user never traded never
 * shows a button that would fail 0x1776 (proven 2026-12-02: Lyso tapped
 * Claim on a YES WON row he held no shares in and got the raw 0x1776 dump).
 *
 * claimAll(markets) claims every market with a positive winning balance,
 * one tx at a time, and reports claimed / total / failed. It takes the
 * FULL settled list (all pages), not just the 5 on screen — Claim All
 * used to receive only the current page, so it claimed at most 5 markets
 * (Lyso 2026-12-02). The balance scan is ONE getMultipleAccountsInfo
 * call for all winning ATAs (amount = u64 LE @ offset 64 in the SPL
 * token account, /1e6), not one RPC read per market.
 */
"use client";
import { useCallback, useState } from "react";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  ComputeBudgetProgram,
} from "@solana/web3.js";
import {
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountInstruction,
} from "@solana/spl-token";
import { PmAmmClient } from "@pm-amm/sdk";
import { withRpcRetry, isRateLimitError, confirmSignatureFast } from "@/lib/rpc-retry";
import { PROGRAM_ID, MUSDC_MINT } from "@/lib/constants";

const PUBLIC_RPC = "https://api.devnet.solana.com";

export interface ClaimResult {
  signature: string;
  solscanUrl: string;
  marketPda: string;
  amountUsdc: number; // mUSDC received (balance delta)
}

export interface ClaimError {
  message: string;
  code?: string;
}

export interface ClaimAllResult {
  claimed: number;
  totalUsdc: number;
  skipped: number;
  failed: { pda: string; message: string }[];
}

export interface ClaimAllProgress {
  done: number;
  total: number;
}

function loadBurner(): Keypair | null {
  try {
    const storedRaw = localStorage.getItem("fm-burner");
    if (!storedRaw) return null;
    const secretKey: number[] = JSON.parse(storedRaw).secretKey;
    return Keypair.fromSecretKey(Uint8Array.from(secretKey));
  } catch {
    return null;
  }
}

function makeClient(conn: Connection, kp: Keypair) {
  return PmAmmClient.fromProvider(
    {
      connection: conn,
      publicKey: kp.publicKey,
      signTransaction: async <T extends Transaction>(tx: T) => {
        if (tx instanceof Transaction) tx.partialSign(kp);
        return tx;
      },
      signAllTransactions: async <T extends Transaction>(txs: T[]) =>
        txs.map((tx) => {
          if (tx instanceof Transaction) tx.partialSign(kp);
          return tx;
        }),
    } as never,
    PROGRAM_ID,
    MUSDC_MINT,
  );
}

// One short human line for a claim failure. 0x1776 = "no winning shares
// held" — the user tapped Claim on a market they hold no winning shares
// in; the raw simulation dump (with all program logs) must never reach
// the screen for that.
function friendlyClaimError(msg: string): string {
  if (/0x1776/i.test(msg)) {
    return "Nothing to claim in this market — you hold no winning shares here.";
  }
  if (isRateLimitError(msg)) {
    return "Devnet RPC is busy (rate limited) — wait a few seconds and tap Claim again.";
  }
  return msg.length > 200 ? msg.slice(0, 200) + "…" : msg;
}

export function useClaim() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ClaimError | null>(null);
  const [result, setResult] = useState<ClaimResult | null>(null);
  const [claimAllPending, setClaimAllPending] = useState(false);
  const [claimAllProgress, setClaimAllProgress] = useState<ClaimAllProgress>({ done: 0, total: 0 });
  const [claimAllResult, setClaimAllResult] = useState<ClaimAllResult | null>(null);

  // One claim, end to end. Throws on failure; returns the receipt.
  const claimOne = useCallback(async (marketPda: PublicKey): Promise<ClaimResult> => {
    const kp = loadBurner();
    if (!kp) throw new Error("No burner wallet found — create one first");

    const conn = new Connection(PUBLIC_RPC, "confirmed");
    const client = makeClient(conn, kp);

    const userCollateralAta = getAssociatedTokenAddressSync(MUSDC_MINT, kp.publicKey);
    const yesMint = client.yesMint(marketPda);
    const noMint = client.noMint(marketPda);
    const userYesAta = getAssociatedTokenAddressSync(yesMint, kp.publicKey);
    const userNoAta = getAssociatedTokenAddressSync(noMint, kp.publicKey);

    // The mUSDC balance-before, the ATA existence check and the blockhash
    // are independent — read them in parallel (same speed fix as useSwap:
    // sequential reads locked the button for ~10s).
    const [balBefore, ataInfos, { blockhash }] = await Promise.all([
      withRpcRetry(() =>
        conn
          .getTokenAccountBalance(userCollateralAta)
          .then((b) => b.value.uiAmount ?? 0)
          .catch(() => 0),
      ),
      // One getMultipleAccountsInfo call instead of three getAccountInfo
      // calls (fewer RPC calls = fewer chances to trip the 429 limit).
      withRpcRetry(() =>
        conn.getMultipleAccountsInfo([userYesAta, userNoAta, userCollateralAta]),
      ),
      withRpcRetry(() => conn.getLatestBlockhash()),
    ]);

    // Create any missing token accounts first (same as the swap: the
    // claim ix does NOT auto-create them).
    const ataList = [userYesAta, userNoAta, userCollateralAta];
    const ataMints = [yesMint, noMint, MUSDC_MINT];
    const ataIxs = [];
    for (const [i, ata] of ataList.entries()) {
      if (!ataInfos[i]) {
        ataIxs.push(
          createAssociatedTokenAccountInstruction(
            kp.publicKey,
            ata,
            kp.publicKey,
            ataMints[i],
          ),
        );
      }
    }

    const claimIx = await client.ix.claimWinnings({
      signer: kp.publicKey,
      market: marketPda,
      collateralMint: MUSDC_MINT,
    });

    const tx = new Transaction().add(
      ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
      ...ataIxs,
      claimIx,
    );
    tx.recentBlockhash = blockhash;
    tx.feePayer = kp.publicKey;
    tx.partialSign(kp);

    const signature = await conn.sendRawTransaction(tx.serialize(), {
      skipPreflight: false,
      preflightCommitment: "confirmed",
    });

    // Fast confirmation poll (~700ms). A timeout does NOT mean the claim
    // failed (preflight already passed) — the receipt still reports the
    // balance delta below, which is the ground truth.
    await confirmSignatureFast(conn, signature);

    const solscanUrl = `https://solscan.io/tx/${signature}?cluster=devnet`;

    const balAfter = await withRpcRetry(() =>
      conn
        .getTokenAccountBalance(userCollateralAta)
        .then((b) => b.value.uiAmount ?? 0)
        .catch(() => balBefore),
    );

    return {
      signature,
      solscanUrl,
      marketPda: marketPda.toBase58(),
      amountUsdc: Math.max(0, balAfter - balBefore),
    };
  }, []);

  // The user's winning-side token balance for a market.
  // null = no burner wallet (unknown) — or the read failed after retries.
  // The Claim button only renders on a confirmed number > 0, so null
  // hides it instead of showing a button that fails 0x1776.
  // 0 = no winning shares (nothing to claim).
  const winningBalance = useCallback(
    async (marketPda: PublicKey, winningSide: number): Promise<number | null> => {
      const kp = loadBurner();
      if (!kp) return null;
      try {
        const conn = new Connection(PUBLIC_RPC, "confirmed");
        const client = makeClient(conn, kp);
        const mint = winningSide === 1 ? client.yesMint(marketPda) : client.noMint(marketPda);
        const ata = getAssociatedTokenAddressSync(mint, kp.publicKey);
        const bal = await withRpcRetry(() => conn.getTokenAccountBalance(ata));
        return bal.value.uiAmount ?? 0;
      } catch {
        return null;
      }
    },
    [],
  );

  const execute = useCallback(
    async (marketPda: PublicKey) => {
      setPending(true);
      setError(null);
      setResult(null);
      try {
        setResult(await claimOne(marketPda));
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error("[useClaim] claim failed:", msg);
        const codeMatch = msg.match(/0x[0-9a-f]+/i);
        setError({ message: friendlyClaimError(msg), code: codeMatch ? codeMatch[0] : undefined });
      } finally {
        setPending(false);
      }
    },
    [claimOne],
  );

  // Claim every market with a positive winning balance, one tx at a time.
  // `markets` is the FULL settled list (all pages) — the caller passes
  // settledAll from useLiveMarket, not just the 5 on screen.
  // The balance scan is ONE batched read for all winning ATAs; markets
  // with no winning shares are skipped; one market's failure does not
  // abort the rest.
  const claimAll = useCallback(
    async (markets: { marketPda: PublicKey; winningSide: number }[]) => {
      setClaimAllPending(true);
      setClaimAllResult(null);
      setClaimAllProgress({ done: 0, total: markets.length });
      const out: ClaimAllResult = { claimed: 0, totalUsdc: 0, skipped: 0, failed: [] };
      const kp = loadBurner();
      if (!kp) {
        out.failed = markets.map((m) => ({
          pda: m.marketPda.toBase58(),
          message: "No burner wallet found — create one first",
        }));
        setClaimAllResult(out);
        setClaimAllPending(false);
        return;
      }
      const conn = new Connection(PUBLIC_RPC, "confirmed");
      const client = makeClient(conn, kp);

      // One batched balance read for every winning ATA. SPL token account
      // layout: mint (32) + owner (32) + amount u64 LE @ offset 64.
      // YES/NO shares have 6 decimals (proven: 133.090049 shares =
      // 133090049 raw), so raw / 1e6 is the human balance.
      let balances: number[];
      try {
        const atas = markets.map((m) => {
          const mint = m.winningSide === 1 ? client.yesMint(m.marketPda) : client.noMint(m.marketPda);
          return getAssociatedTokenAddressSync(mint, kp.publicKey);
        });
        const infos = await withRpcRetry(() => conn.getMultipleAccountsInfo(atas));
        balances = infos.map((info) => {
          if (!info) return 0;
          const data = info.data as Buffer;
          if (!data || data.length < 72) return 0;
          return Number(data.readBigUInt64LE(64)) / 1_000_000;
        });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        out.failed = markets.map((m) => ({
          pda: m.marketPda.toBase58(),
          message: friendlyClaimError(msg),
        }));
        setClaimAllResult(out);
        setClaimAllPending(false);
        return;
      }

      for (const [i, m] of markets.entries()) {
        try {
          if (balances[i] <= 0) {
            out.skipped++;
          } else {
            const r = await claimOne(m.marketPda);
            out.claimed++;
            out.totalUsdc += r.amountUsdc;
          }
        } catch (e: unknown) {
          out.failed.push({
            pda: m.marketPda.toBase58(),
            message: friendlyClaimError(e instanceof Error ? e.message : String(e)),
          });
        }
        setClaimAllProgress({ done: i + 1, total: markets.length });
      }
      setClaimAllResult(out);
      setClaimAllPending(false);
    },
    [claimOne],
  );

  return {
    execute,
    pending,
    error,
    result,
    clearResult: () => setResult(null),
    winningBalance,
    claimAll,
    claimAllPending,
    claimAllProgress,
    claimAllResult,
  };
}
