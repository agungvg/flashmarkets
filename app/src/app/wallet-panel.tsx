"use client";
// Burner wallet panel — create / fund / inspect a devnet burner wallet in the
// browser. Devnet ONLY, play money. The keypair lives only in this browser's
// localStorage (fm-burner); nothing is sent anywhere except the public devnet
// RPC (balances) and the pm-AMM faucet (funding). The on-chain BUY itself is
// Day 3 (pm-AMM SDK + RPC proxy) — this panel shows the exact order preview
// and gets the wallet ready now.
import { useCallback, useEffect, useState } from "react";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
} from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { DARK, LIGHT, PURPLE, type Theme } from "./theme";

const PUBLIC_RPC = "https://api.devnet.solana.com";
const FAUCET_URL = "https://pm-amm-devnet.vercel.app/api/faucet";
const MUSDC_MINT = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
const STORE_KEY = "fm-burner";

type Stored = { publicKey: string; secretKey: number[] };

function loadStored(): Stored | null {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    return raw ? (JSON.parse(raw) as Stored) : null;
  } catch {
    return null;
  }
}

export default function WalletPanel({
  light,
  side,
  amount,
  shares,
  onClose,
}: {
  light: boolean;
  side: "yes" | "no";
  amount: number;
  shares: number;
  onClose: () => void;
}) {
  const t: Theme = light ? LIGHT : DARK;
  const [stored, setStored] = useState<Stored | null>(null);
  const [sol, setSol] = useState<number | null>(null);
  const [musdc, setMusdc] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [funding, setFunding] = useState(false);
  const [msg, setMsg] = useState<string>("");
  // The faucet's mint tx — the panel used to show no tx link at all for
  // Fund (the faucet DOES return `signature`; it was ignored). A fresh
  // browser E2E (2026-12-02) showed the gap: the only "fund tx" anyone
  // could quote was invented, because the UI never displayed one.
  const [fundTx, setFundTx] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const fetchBalances = useCallback(async (pubkey: string) => {
    setLoading(true);
    setMsg("");
    try {
      const conn = new Connection(PUBLIC_RPC, "confirmed");
      const pk = new PublicKey(pubkey);
      const lamports = await conn.getBalance(pk);
      setSol(lamports / LAMPORTS_PER_SOL);
      const accs = await conn.getTokenAccountsByOwner(pk, {
        mint: MUSDC_MINT,
        programId: TOKEN_PROGRAM_ID,
      });
      let total = 0;
      for (const a of accs.value) {
        const parsed = await conn.getParsedAccountInfo(a.pubkey);
        const info = (parsed.value?.data as { parsed?: { info?: { tokenAmount?: { uiAmount?: number } } } })?.parsed?.info?.tokenAmount;
        if (info?.uiAmount) total += info.uiAmount;
      }
      setMusdc(total);
    } catch (e) {
      setMsg(`Balance check failed: ${e instanceof Error ? e.message : "network error"}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const s = loadStored();
    if (s) {
      setStored(s);
      fetchBalances(s.publicKey);
    }
  }, [fetchBalances]);

  const create = () => {
    const kp = Keypair.generate();
    const s: Stored = {
      publicKey: kp.publicKey.toBase58(),
      secretKey: Array.from(kp.secretKey),
    };
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(s));
    } catch {
      setMsg("Could not save the wallet in this browser.");
      return;
    }
    setStored(s);
    setSol(0);
    setMusdc(0);
    setMsg("Burner wallet created — fund it with the faucet below.");
  };

  const fund = async () => {
    if (!stored) return;
    setFunding(true);
    setMsg("");
    const notes: string[] = [];
    try {
      // Leg 1: pm-AMM faucet for mUSDC. NOTE (2026-12-02): its SOL reserve
      // is currently empty — it answers {"sol":0,"solSkipped":"reserve"},
      // so a fresh burner gets mUSDC but 0 SOL and every trade then fails
      // with "may not be used to pay transaction fees". Never claim SOL
      // from this leg; read what it actually gave.
      const res = await fetch(FAUCET_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet: stored.publicKey }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        notes.push(
          res.status === 429
            ? "mUSDC faucet: already claimed this hour."
            : `mUSDC faucet ${res.status}: ${body.error || "failed"}.`,
        );
      } else {
        const solFromFaucet = typeof body.sol === "number" ? body.sol : 0;
        notes.push(
          `+${body.amount ?? 1000} mUSDC${solFromFaucet > 0 ? ` + ${solFromFaucet} SOL` : ""}.`,
        );
        // The faucet returns the mint tx signature — keep it so the panel
        // can link it (before this, Fund showed no tx at all).
        if (typeof body.signature === "string" && body.signature) {
          setFundTx(body.signature);
        }
      }
      // Leg 2: SOL. The RPC airdrop is CLOSED on devnet (410 Gone —
      // "The RPC faucet is closed on this cluster"), and the web faucet
      // needs a captcha, so no code can pull SOL silently. Instead the
      // panel shows a "Get 1 SOL" button that opens faucet.solana.com
      // with this wallet + amount prefilled — one captcha tap, 1 SOL.
      notes.push(
        "SOL: the pm-AMM faucet's SOL reserve is empty — tap 'Get 1 SOL' below (address prefilled, one captcha).",
      );
      setMsg(`${notes.join(" ")} Refreshing balances…`);
      await fetchBalances(stored.publicKey);
    } catch (e) {
      setMsg(`Fund failed: ${e instanceof Error ? e.message : "network error"}`);
    } finally {
      setFunding(false);
    }
  };

  const copy = async () => {
    if (!stored) return;
    try {
      await navigator.clipboard.writeText(stored.publicKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setMsg("Copy failed — select the address manually.");
    }
  };

  const remove = () => {
    try {
      window.localStorage.removeItem(STORE_KEY);
    } catch {}
    setStored(null);
    setSol(null);
    setMusdc(null);
    setMsg("Burner wallet removed from this browser.");
  };

  const short = (pk: string) => `${pk.slice(0, 4)}…${pk.slice(-4)}`;
  const price = side === "yes" ? 0.46 : 0.54;
  const toWin = shares * 1;

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.6)",
        zIndex: 50,
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: "72px 16px 16px",
        overflowY: "auto",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: t.card,
          color: t.text,
          border: `1px solid ${t.border}`,
          borderRadius: 18,
          padding: 20,
          width: "100%",
          maxWidth: 440,
          boxShadow: "0 12px 40px rgba(0,0,0,0.4)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Burner wallet</h3>
          <button
            onClick={onClose}
            aria-label="Close"
            style={{ background: "transparent", border: "none", color: t.muted, fontSize: 20, cursor: "pointer", padding: 4 }}
          >
            ✕
          </button>
        </div>

        <div
          style={{
            marginTop: 12,
            background: t.inputBg,
            border: `1px solid ${t.border}`,
            borderRadius: 12,
            padding: "12px 14px",
            fontSize: 14,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span style={{ color: t.muted }}>Order</span>
            <b>
              Buy {side === "yes" ? "Yes" : "No"} — {amount} mUSDC
            </b>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6 }}>
            <span style={{ color: t.muted }}>Avg. price</span>
            <b>{Math.round(price * 100)}¢</b>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6 }}>
            <span style={{ color: t.muted }}>Shares</span>
            <b>≈ {shares.toFixed(1)}</b>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6 }}>
            <span style={{ color: t.muted }}>To win</span>
            <b style={{ color: t.greenText }}>${toWin.toFixed(2)}</b>
          </div>
        </div>

        {!stored ? (
          <>
            <p style={{ fontSize: 14, color: t.muted, lineHeight: 1.55, margin: "14px 0" }}>
              One tap, no signup. A burner keypair is generated in this browser
              and never leaves it. Devnet only — play money, never send real funds.
            </p>
            <button
              onClick={create}
              style={{ width: "100%", padding: "13px 0", borderRadius: 999, border: "none", background: PURPLE, color: "#fff", fontSize: 15, fontWeight: 800, cursor: "pointer" }}
            >
              ⚡ Create burner wallet
            </button>
          </>
        ) : (
          <>
            <div style={{ marginTop: 14, fontSize: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${t.border}` }}>
                <span style={{ color: t.muted }}>Address</span>
                <b title={stored.publicKey}>{short(stored.publicKey)}</b>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${t.border}` }}>
                <span style={{ color: t.muted }}>SOL (devnet)</span>
                <b>{loading ? "…" : sol == null ? "—" : sol.toFixed(4)}</b>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0" }}>
                <span style={{ color: t.muted }}>mUSDC (devnet)</span>
                <b>{loading ? "…" : musdc == null ? "—" : musdc.toLocaleString()}</b>
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
              <button
                onClick={fund}
                disabled={funding}
                style={{ flex: 1, padding: "11px 0", borderRadius: 999, border: "none", background: PURPLE, color: "#fff", fontSize: 14, fontWeight: 800, cursor: funding ? "wait" : "pointer", opacity: funding ? 0.7 : 1 }}
              >
                {funding ? "Funding…" : "💧 Fund (faucet)"}
              </button>
              <button
                onClick={() => fetchBalances(stored.publicKey)}
                disabled={loading}
                style={{ flex: 1, padding: "11px 0", borderRadius: 999, border: `1px solid ${t.border}`, background: t.card, color: t.text, fontSize: 14, fontWeight: 700, cursor: "pointer" }}
              >
                Refresh
              </button>
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button
                onClick={copy}
                style={{ flex: 1, padding: "10px 0", borderRadius: 999, border: `1px solid ${t.border}`, background: t.card, color: t.text, fontSize: 13, fontWeight: 700, cursor: "pointer" }}
              >
                {copied ? "✓ Copied" : "Copy address"}
              </button>
              <button
                onClick={remove}
                style={{ flex: 1, padding: "10px 0", borderRadius: 999, border: `1px solid ${t.redBorder}`, background: t.redTint, color: t.redText, fontSize: 13, fontWeight: 700, cursor: "pointer" }}
              >
                Remove wallet
              </button>
            </div>
            {(sol === null || sol < 0.005) && (
              <a
                href={`https://faucet.solana.com/?walletAddress=${stored.publicKey}&amount=1&cluster=devnet`}
                target="_blank"
                rel="noreferrer"
                style={{ display: "block", textAlign: "center", marginTop: 8, padding: "11px 0", borderRadius: 999, background: PURPLE, color: "#fff", fontSize: 14, fontWeight: 800, textDecoration: "none" }}
              >
                ⚡ Get 1 SOL — Solana faucet (address prefilled)
              </a>
            )}
          </>
        )}

        {msg && (
          <p style={{ fontSize: 13, color: t.muted, margin: "12px 0 0", lineHeight: 1.5 }}>{msg}</p>
        )}
        {fundTx && (
          <p style={{ fontSize: 12, color: t.muted, margin: "6px 0 0" }}>
            Tx: <a href={`https://solscan.io/tx/${fundTx}?cluster=devnet`} target="_blank" rel="noopener" style={{ color: t.purpleLight }}>{fundTx.slice(0, 12)}…{fundTx.slice(-8)}</a>
          </p>
        )}
        <p style={{ fontSize: 12, color: t.muted, margin: "14px 0 0", lineHeight: 1.5 }}>
          The on-chain buy opens with Day 3 (pm-AMM swap + RPC proxy). Your
          burner is ready now — fund it, and the Trade button will spend it.
        </p>
      </div>
    </div>
  );
}
