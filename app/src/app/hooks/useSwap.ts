/**
 * useSwap — execute a pm-AMM swap from the browser's burner wallet.
 * Uses the burner keypair from localStorage (`fm-burner`) to sign the
 * transaction locally (no popup, no extension).
 *
 * The RPC proxy (/api/rpc) is used for READS only (getting market data).
 * Writes (swap, claim) go DIRECT to the public devnet RPC — the signed
 * tx is sent raw and the RPC just broadcasts it; no API key needed.
 *
 * SPEED: the four pre-send reads (gas check, fresh market read, ATA
 * check, blockhash) run IN PARALLEL, and confirmation polls every ~700ms
 * instead of web3.js's ~2s confirmTransaction — the old sequential flow
 * locked the Trade button for ~10s, so a second tap right after the
 * first felt like nothing executes (Lyso 2026-12-02).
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
import { withRpcRetry, isRateLimitError, confirmSignatureFast } from "@/lib/rpc-retry";
import { PROGRAM_ID, MUSDC_MINT, RPC_URL } from "@/lib/constants";

const PUBLIC_RPC = "https://api.devnet.solana.com";

export interface SwapResult {
  signature: string;
  solscanUrl: string;
  marketPda: string;
  direction: SwapDirection;
  // Buy (usdcToYes/usdcToNo): amountIn = mUSDC paid, amountOut = shares.
  // Sell (yesToUsdc/noToUsdc): amountIn = shares sold, amountOut = mUSDC.
  amountIn: number;
  amountOut: number;
  avgPrice: number;
  // False when the tx was sent but confirmation timed out — the tx
  // usually still lands (preflight already passed); the UI must say
  // "sent, check Solscan" instead of "confirmed".
  confirmed: boolean;
}

export interface SwapError {
  message: string;
  code?: string;
}

/** SPL token amount from raw account data: u64 LE at byte offset 64. */
function parseTokenAmount(data: Buffer | Uint8Array | null | undefined): number {
  if (!data || data.length < 72) return 0;
  const view = new DataView(
    (data as Uint8Array).buffer,
    (data as Uint8Array).byteOffset,
    (data as Uint8Array).byteLength,
  );
  return Number(view.getBigUint64(64, true)) / 1e6;
}

export function useSwap() {
  const [pending, setPending] = useState(false);
  // What the swap is doing right now — the Trade button shows it, so a
  // 3–5s flow reads as working instead of stuck.
  const [phase, setPhase] = useState<"checking" | "sending" | "confirming" | null>(null);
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
      setPhase("checking");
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

        // 3. Determine swap direction and amount in raw 6dp units
        const direction: SwapDirection =
          side === "yes" ? "usdcToYes" : "usdcToNo";
        const amountInRaw = Math.floor(amountInHuman * 1_000_000); // human → raw

        // 4. Set up the client, then read everything the tx needs IN
        // PARALLEL — the gas check, the fresh market read, the ATA
        // existence check and the blockhash are independent. The old code
        // awaited them one by one (4 sequential RPC round-trips, each
        // 1–3s on the public RPC, worse with 429 backoff), which is why
        // a tap felt like nothing was happening for ~10s.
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

        const yesMint = client.yesMint(marketPda);
        const noMint = client.noMint(marketPda);
        const userYesAta = getAssociatedTokenAddressSync(yesMint, kp.publicKey);
        const userNoAta = getAssociatedTokenAddressSync(noMint, kp.publicKey);
        const [solBal, freshMarket, ataInfos, { blockhash }] = await Promise.all([
          // Gas check — a burner with ~0 SOL fails the swap simulation
          // with the cryptic "This account may not be used to pay transaction
          // fees". Catch it here with a plain message instead (proven
          // 2026-12-02: the pm-AMM faucet's SOL reserve is empty, so a
          // freshly funded burner holds mUSDC but 0 SOL). Retried on 429:
          // the public devnet RPC rate-limits per IP and the page's own
          // 15s poll already makes ~11 calls (proven 2026-12-02: Lyso's
          // $50 trade died on this getBalance with 429).
          withRpcRetry(() => conn.getBalance(kp.publicKey)),
          // Fresh market read — never quote from a cached snapshot (see
          // the docstring above: stale reserves → SlippageExceeded 6007).
          withRpcRetry(() => client.fetchMarket(marketPda)),
          // One getMultipleAccountsInfo call instead of two getAccountInfo
          // calls (fewer RPC calls = fewer chances to trip the 429 limit).
          withRpcRetry(() => conn.getMultipleAccountsInfo([userYesAta, userNoAta])),
          withRpcRetry(() => conn.getLatestBlockhash()),
        ]);

        if (solBal < 0.005 * 1_000_000_000) {
          throw new Error(
            "Burner has no SOL for gas — tap Fund in the wallet panel first (it tops up SOL from the Solana devnet faucet).",
          );
        }
        if (!freshMarket) throw new Error("Market not found on-chain — it may have just settled; wait for the next one.");
        const quote = quoteSwap(freshMarket, direction, amountInRaw);
        const minOutRaw = minOutput(quote);

        // Ensure the user's YES and NO token accounts exist.
        // The swap instruction does NOT auto-create them: a fresh burner
        // hits AccountNotInitialized (0xbc4) without this step (proven
        // 2026-12-02 in the Day 3 E2E close-out — the first swap attempt
        // failed exactly here). Create whichever ATA is missing first.
        const ataMints = [yesMint, noMint];
        const ataList = [userYesAta, userNoAta];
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

        tx.recentBlockhash = blockhash;
        tx.feePayer = kp.publicKey;

        // Sign and send
        setPhase("sending");
        tx.partialSign(kp);
        const signature = await conn.sendRawTransaction(tx.serialize(), {
          skipPreflight: false,
          preflightCommitment: "confirmed",
        });

        // Fast confirmation poll (~700ms) instead of web3.js's ~2s
        // confirmTransaction. A timeout here does NOT mean the tx failed
        // (preflight already passed) — the result still reports the tx
        // with confirmed: false and the UI says "sent, check Solscan".
        setPhase("confirming");
        const confirmStatus = await confirmSignatureFast(conn, signature);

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
          confirmed: confirmStatus === "confirmed",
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
        setPhase(null);
      }
    },
    [],
  );

  /**
   * Execute a SELL: shares back to mUSDC (yesToUsdc / noToUsdc).
   * Same hand-rolled send path as the buy (never client.send.*), same
   * parallel pre-send reads + fast confirm. Differences: the input is
   * shares (the user must hold at least that many — checked from the
   * share ATA balance before quoting), and the user's mUSDC ATA is
   * created if missing (the program pays mUSDC out to it — a missing
   * ATA would fail 0xbc4). The quote is the same quoteSwap the preview
   * uses, so the "You receive" line never over-promises.
   *
   * @param marketPda     — the market to sell on (must be live)
   * @param side          — "yes" | "no" (which shares to sell)
   * @param sharesHuman   — shares to sell (e.g. 50.5)
   */
  const executeSell = useCallback(
    async (
      marketPda: PublicKey,
      side: "yes" | "no",
      sharesHuman: number,
    ) => {
      setPending(true);
      setPhase("checking");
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
        const direction: SwapDirection =
          side === "yes" ? "yesToUsdc" : "noToUsdc";
        const amountInRaw = Math.floor(sharesHuman * 1_000_000);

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

        const yesMint = client.yesMint(marketPda);
        const noMint = client.noMint(marketPda);
        const userYesAta = getAssociatedTokenAddressSync(yesMint, kp.publicKey);
        const userNoAta = getAssociatedTokenAddressSync(noMint, kp.publicKey);
        const userUsdcAta = getAssociatedTokenAddressSync(MUSDC_MINT, kp.publicKey);
        const [solBal, freshMarket, ataInfos, { blockhash }] = await Promise.all([
          withRpcRetry(() => conn.getBalance(kp.publicKey)),
          withRpcRetry(() => client.fetchMarket(marketPda)),
          withRpcRetry(() =>
            conn.getMultipleAccountsInfo([userYesAta, userNoAta, userUsdcAta]),
          ),
          withRpcRetry(() => conn.getLatestBlockhash()),
        ]);

        if (solBal < 0.005 * 1_000_000_000) {
          throw new Error(
            "Burner has no SOL for gas — tap Fund in the wallet panel first (it tops up SOL from the Solana devnet faucet).",
          );
        }
        if (!freshMarket) throw new Error("Market not found on-chain — it may have just settled; wait for the next one.");
        // The user can only sell shares they hold — check the share ATA
        // balance before quoting (a sell for more than held fails on-chain
        // with a cryptic error; this says it plainly first).
        const heldRaw = parseTokenAmount(ataInfos[side === "yes" ? 0 : 1]?.data as Buffer | undefined) * 1_000_000;
        if (heldRaw < amountInRaw) {
          throw new Error(
            `You only hold ${(heldRaw / 1_000_000).toFixed(2)} ${side.toUpperCase()} shares in this market — sell that much or less.`,
          );
        }
        const quote = quoteSwap(freshMarket, direction, amountInRaw);
        const minOutRaw = minOutput(quote);

        // Create whichever ATAs are missing (mUSDC ATA first-timers hit
        // 0xbc4 without this — the program pays mUSDC out to it).
        const ataMints = [yesMint, noMint, MUSDC_MINT];
        const ataList = [userYesAta, userNoAta, userUsdcAta];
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

        const swapIx = await client.ix.swap({
          signer: kp.publicKey,
          market: marketPda,
          direction,
          amountIn: amountInRaw,
          minOutput: minOutRaw,
        });

        const tx = new Transaction().add(
          ComputeBudgetProgram.setComputeUnitLimit({ units: 800_000 }),
          ...ataIxs,
          swapIx,
        );

        tx.recentBlockhash = blockhash;
        tx.feePayer = kp.publicKey;

        setPhase("sending");
        tx.partialSign(kp);
        const signature = await conn.sendRawTransaction(tx.serialize(), {
          skipPreflight: false,
          preflightCommitment: "confirmed",
        });

        setPhase("confirming");
        const confirmStatus = await confirmSignatureFast(conn, signature);

        const solscanUrl = `https://solscan.io/tx/${signature}?cluster=devnet`;
        const amountOut = quote.out / 1_000_000;

        setResult({
          signature,
          solscanUrl,
          marketPda: marketPda.toBase58(),
          direction,
          amountIn: sharesHuman,
          amountOut,
          avgPrice: quote.avgPrice,
          confirmed: confirmStatus === "confirmed",
        });
      } catch (e: unknown) {
        const raw = e instanceof Error ? e.message : String(e);
        console.error("[useSwap] sell failed:", raw);
        const codeMatch = raw.match(/SlippageExceeded|AccountNotInitialized|InsufficientFunds|0x[0-9a-f]+/i);
        const code = codeMatch ? codeMatch[0] : undefined;
        let message: string;
        if (/SlippageExceeded|0x1777/i.test(raw)) {
          message =
            "Slippage exceeded — the price moved since the quote. Tap Sell again for a fresh price, or try a smaller amount.";
        } else if (isRateLimitError(raw)) {
          message =
            "Devnet RPC is busy (rate limited) — wait a few seconds and tap Sell again.";
        } else if (/AccountNotInitialized|0xbc4/i.test(raw)) {
          message = "A token account is missing — tap Fund in the wallet panel first, then try again.";
        } else {
          message = raw.length > 200 ? raw.slice(0, 200) + "…" : raw;
        }
        setError({ message, code });
      } finally {
        setPending(false);
        setPhase(null);
      }
    },
    [],
  );

  return { execute, executeSell, pending, phase, error, result, clearResult: () => setResult(null) };
}
