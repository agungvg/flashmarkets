/**
 * useClaim — claim winnings for a resolved market from the browser's burner wallet.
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

export function useClaim() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ClaimError | null>(null);
  const [result, setResult] = useState<ClaimResult | null>(null);

  const execute = useCallback(async (marketPda: PublicKey) => {
    setPending(true);
    setError(null);
    setResult(null);

    try {
      const storedRaw = localStorage.getItem("fm-burner");
      if (!storedRaw) throw new Error("No burner wallet found — create one first");

      let secretKey: number[];
      try {
        secretKey = JSON.parse(storedRaw).secretKey;
      } catch {
        throw new Error("Burner wallet is corrupted — remove and recreate it");
      }
      const kp = Keypair.fromSecretKey(Uint8Array.from(secretKey));

      const conn = new Connection(PUBLIC_RPC, "confirmed");

      const client = PmAmmClient.fromProvider(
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

      // mUSDC balance before, so the result can report what was actually paid.
      const userCollateralAta = getAssociatedTokenAddressSync(MUSDC_MINT, kp.publicKey);
      const balBefore = await conn
        .getTokenAccountBalance(userCollateralAta)
        .then((b) => b.value.uiAmount ?? 0)
        .catch(() => 0);

      // Create any missing token accounts first (same as the swap: the
      // claim ix does NOT auto-create them).
      const yesMint = client.yesMint(marketPda);
      const noMint = client.noMint(marketPda);
      const userYesAta = getAssociatedTokenAddressSync(yesMint, kp.publicKey);
      const userNoAta = getAssociatedTokenAddressSync(noMint, kp.publicKey);
      const ataIxs = [];
      for (const [ata, mint] of [
        [userYesAta, yesMint],
        [userNoAta, noMint],
        [userCollateralAta, MUSDC_MINT],
      ] as const) {
        if (!(await conn.getAccountInfo(ata))) {
          ataIxs.push(
            createAssociatedTokenAccountInstruction(
              kp.publicKey,
              ata,
              kp.publicKey,
              mint,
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
      tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
      tx.feePayer = kp.publicKey;
      tx.partialSign(kp);

      const signature = await conn.sendRawTransaction(tx.serialize(), {
        skipPreflight: false,
        preflightCommitment: "confirmed",
      });

      // Wait for confirmation (HTTP polling, no WS)
      await conn.confirmTransaction(signature, "confirmed");

      const solscanUrl = `https://solscan.io/tx/${signature}?cluster=devnet`;

      const balAfter = await conn
        .getTokenAccountBalance(userCollateralAta)
        .then((b) => b.value.uiAmount ?? 0)
        .catch(() => balBefore);

      setResult({
        signature,
        solscanUrl,
        marketPda: marketPda.toBase58(),
        amountUsdc: Math.max(0, balAfter - balBefore),
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      const codeMatch = msg.match(/0x[0-9a-f]+/i);
      setError({ message: msg, code: codeMatch ? codeMatch[0] : undefined });
    } finally {
      setPending(false);
    }
  }, []);

  return { execute, pending, error, result, clearResult: () => setResult(null) };
}
