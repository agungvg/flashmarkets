/**
 * useSwap — execute a pm-AMM swap from the browser's burner wallet.
 * Uses the burner keypair from localStorage (`fm-burner`) to sign the
 * transaction locally (no popup, no extension).
 *
 * The RPC proxy (/api/rpc) is used for READS only (getting market data).
 * Writes (swap, claim) go DIRECT to the public devnet RPC — the signed
 * tx is sent raw and the RPC just broadcasts it; no API key needed.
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
import { getAssociatedTokenAddressSync, createAssociatedTokenAccountInstruction } from "@solana/spl-token";
import { PmAmmClient } from "@pm-amm/sdk";
import type { SwapDirection } from "@pm-amm/sdk";
import { quoteSwap, minOutput } from "@/lib/pm-amm/pm-amm-helpers";
import { withRpcRetry, isRateLimitError } from "@/lib/rpc-retry";
import { PROGRAM_ID, MUSDC_MINT, RPC_URL } from "@/lib/constants";

const PUBLIC_RPC = "https://api.devnet.solana.com";

export interface SwapResult {
  signature: string;
  solscanUrl: string;
  marketPda: string;
  direction: SwapDirection;
  amountIn: number; // human mUSDC
  amountOut: number; // human tokens (YES or NO)
  avgPrice: number;
}

export interface SwapError {
  message: string;
  code?: string;
}

export function useSwap() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<SwapError | null>(null);
  const [result, setResult] = useState<SwapResult | null>(null);

  /**
   * Execute a swap. The signer must already be in localStorage as `fm-burner`.
   *
   * The market is re-read fresh from the chain inside this function — the
   * caller must NOT pass a cached market snapshot. (The old signature took
   * the feed's `MarketAccount`, up to 15s stale; after the user's own
   * previous trade the pool has moved hard — a $25 buy on a 50-mUSDC pool
   * shifts the YES price a lot — so a quote from the stale snapshot
   * over-promises and the on-chain swap fails SlippageExceeded 6007.
   * Proven 2026-12-02: Lyso's $25 buy succeeded, the immediate $50 retry
   * failed 0x1777 with the stale 74¢/67.3-share preview still on screen.)
   *
   * @param marketPda   — the market to trade on
   * @param side        — "yes" | "no"
   * @param amountInHuman — amount in human mUSDC units (e.g. 25)
   */
  const execute = useCallback(
    async (
      marketPda: PublicKey,
      side: "yes" | "no",
      amountInHuman: number,
    ) => {
      setPending(true);
      setError(null);
      setResult(null);

      try {
        // 1. Load the burner signer from localStorage
        const storedRaw = localStorage.getItem("fm-burner");
        if (!storedRaw) throw new Error("No burner wallet found — create one first");

        let secretKey: number[];
        try {
          secretKey = JSON.parse(storedRaw).secretKey;
        } catch {
          throw new Error("Burner wallet is corrupted — remove and recreate it");
        }
        const kp = Keypair.fromSecretKey(Uint8Array.from(secretKey));

        // 2. Set up connection + client
        const conn = new Connection(PUBLIC_RPC, "confirmed");

        // 2b. Gas check — a burner with ~0 SOL fails the swap simulation
        // with the cryptic "This account may not be used to pay transaction
        // fees". Catch it here with a plain message instead (proven
        // 2026-12-02: the pm-AMM faucet's SOL reserve is empty, so a
        // freshly funded burner holds mUSDC but 0 SOL).
        // The read is retried on 429: the public devnet RPC rate-limits
        // per IP and the page's own 15s poll already makes ~11 calls, so
        // a trade's first read can 429 even when nothing is wrong (proven
        // 2026-12-02: Lyso's $50 trade died on this getBalance with 429).
        const solBal = await withRpcRetry(() => conn.getBalance(kp.publicKey));
        if (solBal < 0.005 * 1_000_000_000) {
          throw new Error(
            "Burner has no SOL for gas — tap Fund in the wallet panel first (it tops up SOL from the Solana devnet faucet).",
          );
        }

        // 3. Determine swap direction and amount in raw 6dp units
        const direction: SwapDirection =
          side === "yes" ? "usdcToYes" : "usdcToNo";
        const amountInRaw = Math.floor(amountInHuman * 1_000_000); // human → raw

        // 4. Set up the client, then re-read the market FRESH from the
        // chain and quote from that — never from a cached snapshot (see
        // the docstring above: stale reserves → SlippageExceeded 6007).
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
          } as never, // cheat the type a little — we only need ix.* calls
          PROGRAM_ID,
          MUSDC_MINT,
        );

        const freshMarket = await withRpcRetry(() => client.fetchMarket(marketPda));
        if (!freshMarket) throw new Error("Market not found on-chain — it may have just settled; wait for the next one.");
        const quote = quoteSwap(freshMarket, direction, amountInRaw);
        const minOutRaw = minOutput(quote);

        // Ensure the user's YES and NO token accounts exist.
        // The swap instruction does NOT auto-create them: a fresh burner
        // hits AccountNotInitialized (0xbc4) without this step (proven
        // 2026-12-02 in the Day 3 E2E close-out — the first swap attempt
        // failed exactly here). Create whichever ATA is missing first.
        const yesMint = client.yesMint(marketPda);
        const noMint = client.noMint(marketPda);
        const userYesAta = getAssociatedTokenAddressSync(yesMint, kp.publicKey);
        const userNoAta = getAssociatedTokenAddressSync(noMint, kp.publicKey);
        // One getMultipleAccounts call instead of two getAccountInfo calls
        // (fewer RPC calls = fewer chances to trip the 429 limit).
        const ataList = [userYesAta, userNoAta];
        const ataMints = [yesMint, noMint];
        const ataInfos = await withRpcRetry(() => conn.getMultipleAccountsInfo(ataList));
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

        // Build the swap instruction using the client ix builder
        const swapIx = await client.ix.swap({
          signer: kp.publicKey,
          market: marketPda,
          direction,
          amountIn: amountInRaw,
          minOutput: minOutRaw,
        });

        const tx = new Transaction().add(
          // 800k units: the swap consumes ~400k, so the old 400k limit
          // starved it ("Program failed to complete", proven 2026-12-02).
          ComputeBudgetProgram.setComputeUnitLimit({ units: 800_000 }),
          ...ataIxs,
          swapIx,
        );

        const { blockhash } = await withRpcRetry(() => conn.getLatestBlockhash());
        tx.recentBlockhash = blockhash;
        tx.feePayer = kp.publicKey;

        // Sign and send
        tx.partialSign(kp);
        const signature = await conn.sendRawTransaction(tx.serialize(), {
          skipPreflight: false,
          preflightCommitment: "confirmed",
        });

        // Wait for confirmation (HTTP polling, no WS). Retried on 429:
        // re-polling a signature that is already sent is safe.
        await withRpcRetry(() => conn.confirmTransaction(signature, "confirmed"), { attempts: 2 });

        const solscanUrl = `https://solscan.io/tx/${signature}?cluster=devnet`;

        // amountOut in human units
        const amountOut = quote.out / 1_000_000;

        setResult({
          signature,
          solscanUrl,
          marketPda: marketPda.toBase58(),
          direction,
          amountIn: amountInHuman,
          amountOut,
          avgPrice: quote.avgPrice,
        });
      } catch (e: unknown) {
        const raw = e instanceof Error ? e.message : String(e);
        // The full simulation dump (with all program logs) stays in the
        // console — the screen only ever shows one short human line.
        // (Before this, the raw dump filled the whole Trade card.)
        console.error("[useSwap] swap failed:", raw);
        const codeMatch = raw.match(/SlippageExceeded|AccountNotInitialized|InsufficientFunds|0x[0-9a-f]+/i);
        const code = codeMatch ? codeMatch[0] : undefined;
        let message: string;
        if (/SlippageExceeded|0x1777/i.test(raw)) {
          message =
            "Slippage exceeded — the price moved since the quote. Tap Trade again for a fresh price, or try a smaller amount.";
        } else if (isRateLimitError(raw)) {
          message =
            "Devnet RPC is busy (rate limited) — wait a few seconds and tap Trade again.";
        } else if (/AccountNotInitialized|0xbc4/i.test(raw)) {
          message = "A token account is missing — tap Fund in the wallet panel first, then try again.";
        } else {
          message = raw.length > 200 ? raw.slice(0, 200) + "…" : raw;
        }
        setError({ message, code });
      } finally {
        setPending(false);
      }
    },
    [],
  );

  return { execute, pending, error, result, clearResult: () => setResult(null) };
}
