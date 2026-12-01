/**
 * useClaim — claim winnings for a resolved market from the browser's burner wallet.
 * The burner wallet holds YES/NO tokens from a trade; when the market resolves
 * YES, the holder's YES tokens are worth 1 mUSDC each via claimWinnings.
 */
"use client";
import { useCallback, useState } from "react";
import { Connection, Keypair, PublicKey, Transaction } from "@solana/web3.js";
import { PmAmmClient } from "@pm-amm/sdk";
import { PROGRAM_ID, MUSDC_MINT } from "@/lib/constants";

const PUBLIC_RPC = "https://api.devnet.solana.com";

export interface ClaimResult {
  signature: string;
  solscanUrl: string;
  marketPda: string;
  amountUsdc: number; // approximate mUSDC received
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

      // Use send.claimWinnings (auto CU + ATA)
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

      const signature = await client.send.claimWinnings(marketPda);

      await conn.confirmTransaction(signature, "confirmed");

      const solscanUrl = `https://solscan.io/tx/${signature}?cluster=devnet`;

      setResult({
        signature,
        solscanUrl,
        marketPda: marketPda.toBase58(),
        amountUsdc: 0, // post-balances needed to know exact amount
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