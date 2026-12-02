// FlashMarkets — Probly-style market screen (redesign 2026-12-01, Lyso:
// "Kaya gini bro tampilannya https://www.probly.com/en").
// Design tokens sampled live from probly.com/en (browser, 2026-12-01 12:35 WIB):
// near-black bg #0A0A0A, cards #0F0F0F, faint 1px borders, ~18px radius,
// fully pill buttons (999px), brand purple #8A52FF / light #AE88FF, muted
// grey-blue #8291A0, YES/NO as dark-tinted pills with bright text + arrows
// (NOT solid green/red). Header: 2 rows + recent-trades ticker. Market cards:
// question, outcome pills (label + multiplier + %), thin % bar, meta row
// (⚡ NEW, $ liq., comments, clock + expiry, bookmark). "Why Trust" 3 cards.
// Price panel (stats + chart) is LIVE since 2026-12-01 ~13:05 WIB: Coinbase
// SOL-USD 1m candles via ./live-price (keyless; Binance 451s from this
// infra, Hermes needs a key that must never ship to the browser).
// Day 3 (2026-12-01): LIVE market feed from chain via useLiveMarket —
// featured card shows REAL market PDA, strike, countdown, live odds from
// AMM price (pm-amm-helpers.ts quoteSwap/minOutput), volume from LP shares.
// Settled markets show REAL outcome + resolve price. Demo windows elsewhere
// stay DEMO-labeled until they are also fed from the chain.
// On-chain BUY via burner wallet (useSwap hook) + /api/rpc proxy for reads.
// Claim via useClaim hook (claimWinnings for user's winning shares).
// 2026-12-01 ~13:35 WIB (Lyso, phone screenshot): logo is now a ⚡ bolt badge +
// "FlashMarkets" — NO parentheses (the Probly-style "(FlashMarkets)" is gone).
// Light/dark mode toggle in the header (persisted, ?theme=light|dark override).
// EVERY button works: search filters the grid, categories filter/scroll,
// filter pills sort, Yes/No + amount chips drive the trade panel math,
// bookmark saves to the watchlist, hamburger opens a menu, Quick Buy +
// Get Started + Trade open the burner-wallet panel.
"use client";

import React from "react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { PublicKey } from "@solana/web3.js";
import LivePricePanel from "./live-price";
import WalletPanel from "./wallet-panel";
import { useLiveMarket, useMarketOdds, type LiveMarket } from "./hooks/useLiveMarket";
import { usePositions } from "./hooks/usePositions";
import { useSwap } from "./hooks/useSwap";
import { useClaim, type ClaimError, type ClaimResult } from "./hooks/useClaim";
import { DARK, LIGHT, PURPLE, type Theme } from "./theme";
import { quoteSwap } from "@/lib/pm-amm/pm-amm-helpers";

// --- Demo windows (grid) ----------------------------------------------------
type DemoWindow = {
  id: string;
  question: string;
  yesPct: number;
  liq: string;
  liqNum: number;
  comments: number;
  expiry: string;
  time: string;
  isNew?: boolean;
};

const WINDOWS: DemoWindow[] = [
  { id: "w1", question: "Will SOL be above $73.60 in 5 minutes?", yesPct: 52, liq: "$980", liqNum: 980, comments: 8, expiry: "11:45", time: "11:45", isNew: true },
  { id: "w2", question: "Will SOL be above $73.85 in 5 minutes?", yesPct: 38, liq: "$410", liqNum: 410, comments: 3, expiry: "11:50", time: "11:50" },
  { id: "w3", question: "Will SOL be above $74.10 in 5 minutes?", yesPct: 61, liq: "$120", liqNum: 120, comments: 1, expiry: "11:55", time: "11:55", isNew: true },
  { id: "w4", question: "Will SOL be above $74.35 in 5 minutes?", yesPct: 44, liq: "$860", liqNum: 860, comments: 5, expiry: "12:00", time: "12:00" },
  { id: "w5", question: "Will SOL be above $73.90 in 5 minutes?", yesPct: 57, liq: "$640", liqNum: 640, comments: 2, expiry: "12:05", time: "12:05" },
  { id: "w6", question: "Will SOL be above $74.60 in 5 minutes?", yesPct: 29, liq: "$230", liqNum: 230, comments: 0, expiry: "12:10", time: "12:10", isNew: true },
];

// --- Mobile (≤760px): stack everything the desktop grid holds side-by-side.
// Inline styles beat plain classes, so the overrides below use !important.
// Added after the 2026-12-01 "di hp masih kacau" report: the live grid's
// fixed 320px trade panel had crushed the market card to ~40px wide, and the
// header row (logo + search + promo + button) forced ~730px page width.
const mobileCss = `
@media (max-width: 760px) {
  .fm-wrap { padding-left: 16px !important; padding-right: 16px !important; }
  .fm-card { padding: 16px !important; }
  .fm-header-row { flex-wrap: wrap !important; gap: 10px !important; }
  .fm-search { order: 3 !important; flex: 1 1 100% !important; max-width: none !important; }
  .fm-promo { display: none !important; }
  .fm-get-started { margin-left: auto !important; }
  .fm-hero-h1 { font-size: 24px !important; }
  .fm-live-grid { grid-template-columns: 1fr !important; }
  .fm-grid-3 { grid-template-columns: 1fr !important; }
  .fm-pills { flex-direction: column !important; }
  .fm-meta { flex-wrap: wrap !important; row-gap: 8px !important; }
  .fm-filters { overflow-x: auto !important; scrollbar-width: none !important; }
  .fm-filters::-webkit-scrollbar { display: none !important; }
  .fm-settled { flex-wrap: wrap !important; }
  .fm-settled { flex-direction: column !important; align-items: flex-start !important; }
  .fm-settled-pay { text-align: left !important; }
  .fm-lb-streak { display: none !important; }
  .fm-catnav, .fm-ticker { scrollbar-width: none !important; }
  .fm-catnav::-webkit-scrollbar, .fm-ticker::-webkit-scrollbar { display: none !important; }
}
`;

function SplitBar({ yesPct }: { yesPct: number }) {
  return (
    <div style={{ display: "flex", height: 6, borderRadius: 999, overflow: "hidden", marginTop: 10 }}>
      <div style={{ width: `${yesPct}%`, background: "#27ae60" }} />
      <div style={{ width: `${100 - yesPct}%`, background: "#e5484d" }} />
    </div>
  );
}

function Logo({ t, size = 21 }: { t: Theme; size?: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", fontSize: size, fontWeight: 800, letterSpacing: "-0.02em", whiteSpace: "nowrap", color: t.text }}>
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: 28,
          height: 28,
          borderRadius: 8,
          background: PURPLE,
          color: "#fff",
          fontSize: 16,
          marginRight: 8,
          flexShrink: 0,
        }}
      >
        ⚡
      </span>
      FlashMarkets
    </div>
  );
}

function MarketCard({
  w,
  t,
  saved,
  onToggleSave,
  onPickSide,
}: {
  w: DemoWindow;
  t: Theme;
  saved: boolean;
  onToggleSave: (id: string) => void;
  onPickSide: (side: "yes" | "no") => void;
}) {
  const card: CSSProperties = { background: t.card, border: `1px solid ${t.border}`, borderRadius: 18, padding: 20 };
  const chip: CSSProperties = { display: "inline-block", fontSize: 11, fontWeight: 800, letterSpacing: "0.05em", padding: "3px 8px", borderRadius: 999 };
  const outcomePill: CSSProperties = { flex: 1, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderRadius: 999, fontSize: 14, fontWeight: 700, cursor: "pointer", border: "1px solid transparent" };
  const metaRow: CSSProperties = { display: "flex", alignItems: "center", gap: 14, marginTop: 14, fontSize: 13, color: t.muted };
  return (
    <div style={card} className="fm-card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
        <h3 style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.35, margin: 0 }}>{w.question}</h3>
        <button
          onClick={() => onToggleSave(w.id)}
          aria-label={saved ? "Remove from watchlist" : "Save to watchlist"}
          title={saved ? "Saved — tap to remove" : "Save to watchlist"}
          style={{ background: "transparent", border: "none", fontSize: 16, color: saved ? PURPLE : t.muted, flexShrink: 0, cursor: "pointer", padding: 2 }}
        >
          🔖
        </button>
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 16 }} className="fm-pills">
        <button onClick={() => onPickSide("yes")} style={{ ...outcomePill, background: t.greenTint, borderColor: t.greenBorder, color: t.greenText }}>
          <span>↗ Yes {w.yesPct}¢</span>
          <span style={{ background: t.badgeBg, borderRadius: 999, padding: "2px 8px", fontSize: 12 }}>{w.yesPct}%</span>
        </button>
        <button onClick={() => onPickSide("no")} style={{ ...outcomePill, background: t.redTint, borderColor: t.redBorder, color: t.redText }}>
          <span>↘ No {100 - w.yesPct}¢</span>
          <span style={{ background: t.badgeBg, borderRadius: 999, padding: "2px 8px", fontSize: 12 }}>{100 - w.yesPct}%</span>
        </button>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, fontSize: 13, fontWeight: 700 }}>
        <span style={{ color: t.greenText }}>{w.yesPct}%</span>
        <span style={{ color: t.redText }}>{100 - w.yesPct}%</span>
      </div>
      <SplitBar yesPct={w.yesPct} />
      <div style={metaRow} className="fm-meta">
        {w.isNew && <span style={{ ...chip, background: "rgba(138,82,255,0.16)", color: t.purpleLight }}>⚡ NEW</span>}
        <span>🔥 {w.liq} liq.</span>
        <span>💬 {w.comments}</span>
        <span style={{ marginLeft: "auto" }}>🕐 {w.expiry}</span>
      </div>
    </div>
  );
}

// --- Live market card (uses real chain data) ---
const LiveMarketCard = React.forwardRef<HTMLDivElement, {
  market: LiveMarket | null;
  yesPrice: number;
  side: "yes" | "no";
  onPickSide: (side: "yes" | "no") => void;
  t: Theme;
}>(
  ({ market, yesPrice, side, onPickSide, t }, ref) => {
    const card: CSSProperties = { background: t.card, border: `1px solid ${t.border}`, borderRadius: 18, padding: 20 };
    const chip: CSSProperties = { display: "inline-block", fontSize: 11, fontWeight: 800, letterSpacing: "0.05em", padding: "3px 8px", borderRadius: 999 };
    const outcomePill: CSSProperties = { flex: 1, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 18px", borderRadius: 999, fontSize: 15, fontWeight: 700, cursor: "pointer", border: "1px solid transparent" };
    // Tick the countdown locally every second: the feed poll only refreshes
    // every ~15s (+fetch time), so the hook's countdownSecs snapshot stays
    // frozen for ~30s between polls. endTs is stable; now ticks here.
    const [nowSecs, setNowSecs] = useState(() => Math.floor(Date.now() / 1000));
    useEffect(() => {
      const id = setInterval(() => setNowSecs(Math.floor(Date.now() / 1000)), 1000);
      return () => clearInterval(id);
    }, []);
  
  if (!market) {
    return (
      <section style={card} className="fm-card">
        <div style={{ textAlign: "center", padding: 40, color: t.muted }}>
          <span style={{ ...chip, background: "rgba(229,72,77,0.16)", color: t.redText }}>WAITING</span>
          <h2 style={{ fontSize: 21, margin: "10px 0 0", lineHeight: 1.3 }}>No live market right now</h2>
          <p style={{ marginTop: 8 }}>The keeper creates a new 5-min market every 5 minutes. Check back shortly.</p>
        </div>
      </section>
    );
  }

  const price = side === "yes" ? yesPrice : 1 - yesPrice;
  const yesPct = Math.round(yesPrice * 100);
  const noPct = 100 - yesPct;
  const countdown = Math.max(market.endTs - nowSecs, 0);
  const mins = Math.floor(countdown / 60);
  const secs = countdown % 60;
  // An expired-but-unresolved market is normally resolved by the keeper
  // within ~a minute — show SETTLING + time since close, not a scary
  // EXPIRED (Lyso 2026-12-02: "Kok expired windows y" — the keeper had
  // died in a VM replacement, so the card sat on EXPIRED with no live
  // market behind it). The elapsed time makes a stalled resolve visible.
  const elapsedSecs = market.expired ? Math.max(nowSecs - market.endTs, 0) : 0;
  const elapsedMins = Math.floor(elapsedSecs / 60);
  const elapsedRem = elapsedSecs % 60;
  const countdownStr = market.expired ? `+${elapsedMins}:${elapsedRem.toString().padStart(2, "0")}` : `${mins}:${secs.toString().padStart(2, "0")}`;
  const statusChip = market.resolved ? "RESOLVED" : market.expired ? "SETTLING" : "LIVE";
  const statusColor = market.resolved ? (market.winningSide === 1 ? t.greenText : t.redText) : market.expired ? t.gold : t.redText;
  const statusBg = market.resolved ? (market.winningSide === 1 ? t.greenTint : t.redTint) : market.expired ? "rgba(245,179,1,0.14)" : "rgba(229,72,77,0.16)";

  // Real pool liquidity = the vault's mUSDC balance (see useLiveMarket).
  // totalLpShares is in AMM-internal share units; /1e6 gave $140 quadrillion.
  const volumeUsd = market.vaultBalanceUsdc != null ? `$${market.vaultBalanceUsdc.toFixed(2)}` : "—";

  return (
    <section ref={ref} style={card} className="fm-card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div>
          <span style={{ ...chip, background: statusBg, color: statusChip === "LIVE" ? t.redText : statusChip === "RESOLVED" ? (market.winningSide === 1 ? t.greenText : t.redText) : t.gold }}>{statusChip}</span>{" "}
          <span style={{ ...chip, background: "rgba(138,82,255,0.16)", color: t.purpleLight }}>⚡ NEW</span>{" "}
          <span style={{ ...chip, background: "rgba(245,179,1,0.14)", color: t.gold }}>ON-CHAIN</span>
          <h2 style={{ fontSize: 21, margin: "10px 0 0", lineHeight: 1.3 }}>
            Will SOL be above ${market.strike.toFixed(2)} in 5 minutes?
          </h2>
          <p style={{ fontSize: 12, color: t.muted, marginTop: 4 }}>
            Market PDA: <code style={{ fontSize: 11, background: t.inputBg, padding: "2px 6px", borderRadius: 4 }}>{market.marketPda.toBase58().slice(0, 8)}…{market.marketPda.toBase58().slice(-6)}</code>
          </p>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div style={{ fontSize: 26, fontWeight: 800, fontVariantNumeric: "tabular-nums", color: market.expired ? t.muted : t.text }}>{countdownStr}</div>
          <div style={{ fontSize: 12, color: t.muted }}>{market.expired ? "since window closed — resolving…" : "left in this window"}</div>
        </div>
      </div>

      <LivePricePanel strike={market.strike} light={t === LIGHT} liq={volumeUsd} />

      <div style={{ display: "flex", gap: 10, marginTop: 16 }} className="fm-pills">
        <button
          onClick={() => onPickSide("yes")}
          disabled={market.resolved || market.expired}
          style={{
            ...outcomePill,
            background: side === "yes" ? t.greenTint : t.greenTint,
            borderColor: side === "yes" ? t.greenText : t.greenBorder,
            color: t.greenText,
            opacity: market.resolved || market.expired ? 0.5 : 1,
          }}
        >
          <span>↗ Buy Yes — {Math.round(yesPrice * 100)}¢</span>
          <span style={{ background: t.badgeBg, borderRadius: 999, padding: "2px 8px", fontSize: 12 }}>{yesPct}%</span>
        </button>
        <button
          onClick={() => onPickSide("no")}
          disabled={market.resolved || market.expired}
          style={{
            ...outcomePill,
            background: side === "no" ? t.redTint : t.redTint,
            borderColor: side === "no" ? t.redText : t.redBorder,
            color: t.redText,
            opacity: market.resolved || market.expired ? 0.5 : 1,
          }}
        >
          <span>↘ Buy No — {Math.round((1 - yesPrice) * 100)}¢</span>
          <span style={{ background: t.badgeBg, borderRadius: 999, padding: "2px 8px", fontSize: 12 }}>{noPct}%</span>
        </button>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, fontSize: 13, fontWeight: 700 }}>
        <span style={{ color: t.greenText }}>{yesPct}%</span>
        <span style={{ color: t.redText }}>{noPct}%</span>
      </div>
      <SplitBar yesPct={yesPct} />
      <p style={{ margin: "12px 0 0", fontSize: 13, color: t.muted }}>
        Payout 1 mUSDC per winning share · Tie goes to YES · Resolved by
        the keeper from the Pyth SOL price (EMA) · Liq: {volumeUsd}
      </p>
      {market.resolved && (
        <div style={{ marginTop: 12, padding: 12, background: market.winningSide === 1 ? t.greenTint : t.redTint, borderRadius: 10, fontSize: 13 }}>
          <b>Resolved: </b>
          {market.winningSide === 1 ? "YES won" : "NO won"}
          {market.resolvePrice && ` @ $${market.resolvePrice.toFixed(4)}`}
          {market.resolveEma && ` (Pyth EMA)`}
          {market.stalenessSecs !== undefined && ` · staleness ${market.stalenessSecs}s`}
        </div>
      )}
    </section>
  );
});

// --- Settled market card (real chain data) ---
function SettledMarketCard({
  market,
  t,
  onClaim,
  claimPending,
  claimError,
  claimResult,
  showClaimStatus,
  winningBalance,
}: {
  market: LiveMarket;
  t: Theme;
  onClaim: (marketPda: PublicKey) => void;
  claimPending: boolean;
  claimError: ClaimError | null;
  claimResult: ClaimResult | null;
  showClaimStatus: boolean;
  // User's winning-side token balance. null = unknown (no burner / not
  // loaded yet / read failed) — hide the button: showing it on an unknown
  // balance let Lyso tap Claim on a market he held no shares in and get
  // the raw 0x1776 dump (2026-12-02). 0 = no winning shares — hide it,
  // so a claimed market's button disappears instead of staying clickable.
  winningBalance: number | null;
}) {
  const card: CSSProperties = { background: t.card, border: `1px solid ${t.border}`, borderRadius: 18, padding: 20 };
  const won = market.winningSide === 1;
  // A live (unresolved) market shown at the top of the history list ticks
  // its own countdown; settled rows are static.
  const isLive = !market.resolved && !market.expired;
  const [nowSecs, setNowSecs] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    if (!isLive) return;
    const id = setInterval(() => setNowSecs(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, [isLive]);
  const liveLeft = Math.max(market.endTs - nowSecs, 0);
  const liveLeftStr = `${Math.floor(liveLeft / 60)}:${(liveLeft % 60).toString().padStart(2, "0")}`;
  // The vault is drained when the keeper claims, so a settled market's
  // vault balance is $0.00 — true, but it reads as a bug. Say "claimed".
  const settledLiq =
    market.vaultBalanceUsdc == null
      ? "—"
      : market.vaultBalanceUsdc > 0
        ? `$${market.vaultBalanceUsdc.toFixed(2)}`
        : "claimed";
  // The on-chain name is "SOL > $72.51 @1796169785" — drop the raw unix ts.
  const displayName = market.name.replace(/ @\d+$/, "");
  return (
    <div style={{ ...card, display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }} className="fm-settled">
      {isLive ? (
        <div style={{ ...{ display: "inline-block", fontSize: 11, fontWeight: 800, letterSpacing: "0.05em", padding: "3px 8px", borderRadius: 999 }, background: "rgba(229,72,77,0.16)", color: t.redText, flexShrink: 0 }}>
          LIVE
        </div>
      ) : (
        <div style={{ ...{ display: "inline-block", fontSize: 11, fontWeight: 800, letterSpacing: "0.05em", padding: "3px 8px", borderRadius: 999 }, background: won ? t.greenTint : t.redTint, color: won ? t.greenText : t.redText, flexShrink: 0 }}>
          {won ? "YES WON" : "NO WON"}
        </div>
      )}
      <div style={{ flex: 1, minWidth: 200 }}>
        <div style={{ fontSize: 15, fontWeight: 600 }}>{displayName}</div>
        <div style={{ fontSize: 12, color: t.muted, marginTop: 2 }}>
          {isLive ? (
            <>Strike ${market.strike.toFixed(2)} · Settling in {liveLeftStr} · Liq: {settledLiq}</>
          ) : (
            <>Strike ${market.strike.toFixed(2)} · Resolved ${market.resolvePrice?.toFixed(4) ?? "?"} · Pyth EMA · Liq: {settledLiq}
              {market.stalenessSecs !== undefined && ` · staleness ${market.stalenessSecs}s`}</>
          )}
        </div>
      </div>
      <div style={{ textAlign: "right" }} className="fm-settled-pay">
        {isLive ? (
          <>
            <div style={{ fontSize: 14, fontWeight: 700, color: t.redText }}>Open now</div>
            <div style={{ fontSize: 12, color: t.muted }}>Settling in {liveLeftStr}</div>
          </>
        ) : (
          <>
        <div style={{ fontSize: 14, fontWeight: 700, color: won ? t.greenText : t.redText }}>1 mUSDC / winning share</div>
        <div style={{ fontSize: 12, color: t.muted }}>via claimWinnings</div>
        {winningBalance != null && winningBalance > 0 && (
          <button
            onClick={() => onClaim(market.marketPda)}
            disabled={claimPending}
            style={{
              marginTop: 8,
              padding: "8px 16px",
              borderRadius: 999,
              border: "none",
              background: PURPLE,
              color: "#fff",
              fontSize: 13,
              fontWeight: 700,
              cursor: claimPending ? "not-allowed" : "pointer",
              opacity: claimPending ? 0.7 : 1,
            }}
          >
            {claimPending ? "Claiming…" : "Claim"}
          </button>
        )}
        {showClaimStatus && claimError && (
          <p style={{ marginTop: 8, fontSize: 12, color: t.redText, textAlign: "left" }}>
            Claim failed: {claimError.message} {claimError.code && `(${claimError.code})`}
          </p>
        )}
        {showClaimStatus && claimResult && (
          <div style={{ marginTop: 8, padding: 8, background: t.greenTint, borderRadius: 8, fontSize: 12, textAlign: "left" }}>
            <div><b>✅ Claimed {claimResult.amountUsdc.toFixed(2)} mUSDC!</b></div>
            <div>Tx: <a href={claimResult.solscanUrl} target="_blank" rel="noopener" style={{ color: t.purpleLight }}>{claimResult.signature.slice(0, 12)}…{claimResult.signature.slice(-8)}</a></div>
          </div>
        )}
          </>
        )}
      </div>
    </div>
  );
}

export default function Home() {
  const [light, setLight] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    const q = new URLSearchParams(window.location.search).get("theme");
    if (q === "light") return true;
    if (q === "dark") return false;
    return window.localStorage.getItem("fm-theme") === "light";
  });
  const [walletOpen, setWalletOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // Burner wallet address for the header button: once a wallet exists,
  // "Get Started" becomes the short address (standard dApp behavior).
  // Read from the same localStorage key the wallet panel writes.
  const readBurnerPk = () => {
    try {
      const raw = window.localStorage.getItem("fm-burner");
      return raw ? (JSON.parse(raw).publicKey as string) : null;
    } catch {
      return null;
    }
  };
  const [burnerPk, setBurnerPk] = useState<string | null>(() =>
    typeof window === "undefined" ? null : readBurnerPk(),
  );
  // Which settled market the last Claim tap targeted — claim status is
  // shown only on that card (error/result used to be destructured and
  // never rendered anywhere, so a failed claim looked like nothing happened).
  const [lastClaimPda, setLastClaimPda] = useState<string | null>(null);
  // History pagination: 5 settled markets per page, numbered pages with
  // First/Last (Lyso 2026-12-02 — Load more was replaced: it only grew
  // the fetch limit while rate-limited reads kept dropping rows, so it
  // looked like nothing happened).
  const SETTLED_PAGE_SIZE = 5;
  const [settledPage, setSettledPage] = useState(1);
  const [side, setSide] = useState<"yes" | "no">("yes");
  const [amount, setAmount] = useState(25);
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("Live");
  const [filter, setFilter] = useState<"volume" | "volatility" | "soon">("volume");
  const [showAll, setShowAll] = useState(false);
  const [saved, setSaved] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      return JSON.parse(window.localStorage.getItem("fm-watchlist") || "[]");
    } catch {
      return [];
    }
  });

  useEffect(() => {
    window.localStorage.setItem("fm-theme", light ? "light" : "dark");
  }, [light]);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("wallet") === "open") setWalletOpen(true);
  }, []);
  useEffect(() => {
    window.localStorage.setItem("fm-watchlist", JSON.stringify(saved));
  }, [saved]);

  const t: Theme = light ? LIGHT : DARK;
  const tradeRef = useRef<HTMLElement | null>(null);
  const marketsRef = useRef<HTMLDivElement | null>(null);
  const lbRef = useRef<HTMLDivElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);

  const { market: liveMarket, settled, settledTotal, settledAll, loading: marketLoading, error: marketError, refresh: refreshMarket } = useLiveMarket(undefined, SETTLED_PAGE_SIZE, (settledPage - 1) * SETTLED_PAGE_SIZE);
  // My Positions — the burner's on-chain YES/NO holdings (the 3 buys that
  // "didn't appear" lived only here: no view showed them before).
  const { positions, loading: positionsLoading, refresh: refreshPositions } = usePositions(burnerPk, liveMarket, settledAll);
  // The open market leads the history list with a LIVE status, so its
  // status is visible immediately instead of only after it settles (~5 min).
  const historyList =
    liveMarket && !liveMarket.resolved && !liveMarket.expired
      ? [liveMarket, ...settled]
      : settled;
  // Numbered pagination window: up to 5 page numbers around the current
  // page (First/Last always jump to the ends). Only shown when there are
  // more settled markets than one page holds.
  const totalPages = Math.max(1, Math.ceil(settledTotal / SETTLED_PAGE_SIZE));
  const pageStart = settledTotal === 0 ? 0 : (settledPage - 1) * SETTLED_PAGE_SIZE + 1;
  const pageEnd = Math.min(settledPage * SETTLED_PAGE_SIZE, settledTotal);
  const pageWinStart = Math.max(1, Math.min(settledPage - 2, totalPages - 4));
  const pageWinEnd = Math.min(totalPages, pageWinStart + 4);
  const pageNums: number[] = [];
  for (let p = pageWinStart; p <= pageWinEnd; p++) pageNums.push(p);
  const { yesPrice, loading: oddsLoading } = useMarketOdds(liveMarket);
  const { execute: executeSwap, executeSell, pending: swapPending, phase: swapPhase, error: swapError, result: swapResult, clearResult: clearSwapResult } = useSwap();
  const { execute: executeClaim, pending: claimPending, error: claimError, result: claimResult, clearResult: clearClaimResult, winningBalance, claimAll: executeClaimAll, claimAllPending, claimAllProgress, claimAllResult } = useClaim();

  // Preview from the SAME quote the execution uses (quoteSwap on the AMM
  // curve, incl. price impact + 2% fee). The old marginal-price preview
  // (amount / yesPrice) promised 200 shares @ 50c for a 100 mUSDC buy
  // while the real execution gave 133.09 @ ~75c avg (proven 2026-12-02
  // on the first real trade) — the preview must never over-promise again.
  // Falls back to the marginal price if the quote throws (resolved/expired).
  const price = side === "yes" ? yesPrice : 1 - yesPrice;
  let shares = amount > 0 && price > 0 ? amount / price : 0;
  let avgCost = price;
  if (liveMarket && amount > 0) {
    try {
      const q = quoteSwap(
        liveMarket.market,
        side === "yes" ? "usdcToYes" : "usdcToNo",
        Math.floor(amount * 1_000_000),
      );
      const quotedShares = q.out / 1_000_000;
      if (quotedShares > 0) {
        shares = quotedShares;
        avgCost = amount / quotedShares;
      }
    } catch {
      // market resolved/expired mid-render: keep marginal-price fallback
    }
  }
  const toWin = shares * 1;
  // What the trade is worth in each outcome: a winning share pays
  // 1 mUSDC, so the payout is `shares` and the profit is shares − stake.
  // The stake is lost in full if the other side wins (Lyso 2026-12-02:
  // "ga tau dapat berapa kalau won or lose" — the panel only showed the
  // payout, never the profit or the loss).
  const profit = shares - amount;

  // ---- Sell mode (Lyso 2026-12-02: "langsung geser sell pun sama" — he
  // tried to sell and there was no sell at all, only Buy). The sell quote
  // uses the same quoteSwap the buy preview uses (yesToUsdc / noToUsdc,
  // 2% fee on the mUSDC leg), and the holdings come from the Positions
  // hook — the panel never lets him sell more than he holds.
  const [tradeMode, setTradeMode] = useState<"buy" | "sell">("buy");
  const [sellShares, setSellShares] = useState(0);
  const liveYesShares = positions.find((p) => p.isLive && p.side === "yes")?.shares ?? 0;
  const liveNoShares = positions.find((p) => p.isLive && p.side === "no")?.shares ?? 0;
  const heldShares = side === "yes" ? liveYesShares : liveNoShares;
  let sellQuote: { out: number; fee: number; avgPrice: number } | null = null;
  if (tradeMode === "sell" && liveMarket && sellShares > 0) {
    try {
      sellQuote = quoteSwap(
        liveMarket.market,
        side === "yes" ? "yesToUsdc" : "noToUsdc",
        Math.floor(sellShares * 1_000_000),
      );
    } catch {
      // market resolved/expired mid-render: no quote, button stays disabled
    }
  }

  const scrollToTrade = () => tradeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  const pickSide = (s: "yes" | "no") => {
    setSide(s);
    scrollToTrade();
  };
  const toggleSave = (id: string) =>
    setSaved((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  // Handle trade execution
  const handleTrade = async () => {
    if (!liveMarket) return;
    await executeSwap(liveMarket.marketPda, side, amount);
  };
  const handleSell = async () => {
    if (!liveMarket) return;
    await executeSell(liveMarket.marketPda, side, sellShares);
  };

  // After a trade lands, refresh the feed immediately so the preview and
  // odds show the post-trade price instead of the pre-trade snapshot for
  // up to 15s (the stale preview is what made the next trade's quote
  // look right while the on-chain price had already moved). Positions
  // refresh too, so a buy/sell shows up in the Positions tab right away.
  useEffect(() => {
    if (swapResult) {
      refreshMarket();
      refreshPositions();
    }
  }, [swapResult, refreshMarket, refreshPositions]);

  // Handle claim execution
  const handleClaim = async (marketPda: PublicKey) => {
    setLastClaimPda(marketPda.toBase58());
    await executeClaim(marketPda);
  };

  // Claim every settled market with winning shares, in one tap — across
  // ALL pages, not just the 5 on screen (Lyso 2026-12-02: Claim All only
  // claimed 5). settledAll is the full settled list from the hook.
  const handleClaimAll = async () => {
    await executeClaimAll(settledAll);
  };

  // Winning-share balance per settled market — the Claim button only shows
  // when the burner actually holds winning shares; after a claim the
  // shares are burned, the balance reads 0 and the button disappears.
  // Re-checked only when the settled set changes or a claim finishes
  // (not on every 15s poll — balances only change on trade/claim).
  const [claimable, setClaimable] = useState<Record<string, number | null>>({});
  const settledPdas = settled.map((m) => m.marketPda.toBase58()).join(",");
  // One delayed re-check per settled set when any balance read came back
  // unknown (429 after retries) — otherwise a null balance would hide
  // the Claim button until the next market settles (~5 min).
  const [claimableRetryTick, setClaimableRetryTick] = useState(0);
  const claimableRetryKey = useRef("");
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (settled.length === 0) return;
      const entries: [string, number | null][] = [];
      for (const m of settled) {
        entries.push([m.marketPda.toBase58(), await winningBalance(m.marketPda, m.winningSide)]);
      }
      if (cancelled) return;
      setClaimable(Object.fromEntries(entries));
      if (entries.some(([, v]) => v === null) && claimableRetryKey.current !== settledPdas) {
        claimableRetryKey.current = settledPdas;
        setTimeout(() => setClaimableRetryTick((t) => t + 1), 5000);
      }
    })();
    return () => {
      cancelled = true;
    };
    // settledPdas (not settled) keeps this from re-running on every poll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settledPdas, claimResult, claimAllResult, winningBalance, claimableRetryTick]);

  // Each top tab is its own PAGE now (Lyso 2026-12-02: one long scroll
  // with everything stacked was too long). Switching tabs swaps the
  // view instead of scrolling; each view starts at the top.
  const onCat = (name: string) => {
    setCat(name);
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
  };

  const visible = useMemo(() => {
    let list = [...WINDOWS];
    if (cat === "Watchlist") list = list.filter((w) => saved.includes(w.id));
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((w) => w.question.toLowerCase().includes(q));
    if (filter === "volume") list.sort((a, b) => b.liqNum - a.liqNum);
    if (filter === "volatility") list.sort((a, b) => Math.abs(a.yesPct - 50) - Math.abs(b.yesPct - 50));
    if (filter === "soon") list.sort((a, b) => a.expiry.localeCompare(b.expiry));
    return list;
  }, [cat, query, filter, saved]);
  const shown = showAll ? visible : visible.slice(0, 3);

  // --- styles (all theme-derived) ------------------------------------------
  const page: CSSProperties = { background: t.bg, color: t.text, fontFamily: "system-ui, -apple-system, sans-serif", minHeight: "100vh" };
  const wrap: CSSProperties = { maxWidth: 1200, margin: "0 auto", padding: "0 20px 48px" };
  const header: CSSProperties = { position: "sticky", top: 0, zIndex: 10, background: t.bg, paddingTop: 14 };
  const headerRow1: CSSProperties = { display: "flex", alignItems: "center", gap: 14 };
  const search: CSSProperties = { flex: 1, maxWidth: 460, background: t.card, border: `1px solid ${t.border}`, borderRadius: 999, padding: "10px 18px", color: t.text, fontSize: 14, outline: "none" };
  const promoPill: CSSProperties = { background: PURPLE, color: "#fff", borderRadius: 999, padding: "8px 14px", fontSize: 13, fontWeight: 700, whiteSpace: "nowrap" };
  const getStartedBtn: CSSProperties = { background: PURPLE, color: "#fff", border: "none", borderRadius: 999, padding: "10px 20px", fontSize: 14, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" };
  const themeBtn: CSSProperties = { background: t.card, color: t.text, border: `1px solid ${t.border}`, borderRadius: 999, padding: "10px 14px", fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" };
  const burgerBtn: CSSProperties = { background: "transparent", border: "none", fontSize: 20, color: t.muted, cursor: "pointer", padding: 4 };
  const catNav: CSSProperties = { display: "flex", alignItems: "center", gap: 22, padding: "14px 0 12px", borderBottom: `1px solid ${t.border}`, overflowX: "auto", fontSize: 14, fontWeight: 600, color: t.muted, whiteSpace: "nowrap" };
  const catBtn = (active: boolean): CSSProperties => ({ background: "transparent", border: "none", padding: 0, fontSize: 14, fontWeight: active ? 800 : 600, color: active ? t.text : t.muted, cursor: "pointer", whiteSpace: "nowrap" });
  const ticker: CSSProperties = { display: "flex", gap: 28, padding: "10px 0", borderBottom: `1px solid ${t.border}`, fontSize: 13, color: t.muted, overflowX: "auto", whiteSpace: "nowrap" };
  const card: CSSProperties = { background: t.card, border: `1px solid ${t.border}`, borderRadius: 18, padding: 20 };
  const chip: CSSProperties = { display: "inline-block", fontSize: 11, fontWeight: 800, letterSpacing: "0.05em", padding: "3px 8px", borderRadius: 999 };
  const outcomePill: CSSProperties = { flex: 1, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderRadius: 999, fontSize: 14, fontWeight: 700, cursor: "pointer", border: "1px solid transparent" };
  const filterPill = (active: boolean): CSSProperties => ({ padding: "8px 16px", borderRadius: 999, border: `1px solid ${active ? PURPLE : t.border}`, background: active ? PURPLE : t.card, color: active ? "#fff" : t.muted, fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" });
  const sectionHead: CSSProperties = { display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 36 };
  const sectionTitle: CSSProperties = { fontSize: 20, fontWeight: 800, margin: 0 };
  const viewAll: CSSProperties = { background: "transparent", border: "none", padding: 0, color: t.purpleLight, fontSize: 14, fontWeight: 700, cursor: "pointer" };

  const cats = ["Watchlist", "Trending", "Live", "Positions", "Crypto", "Up or Down", "SOL Price", "Leaderboard"];

  return (
    <div style={page}>
      <style>{mobileCss}</style>
      <div style={wrap} className="fm-wrap">
        {/* ---- Header, Probly-style: 2 rows, sticky ---- */}
        <header style={header}>
          <div style={headerRow1} className="fm-header-row">
            <Logo t={t} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="🔍  Search markets…"
              aria-label="Search markets"
              style={search}
              className="fm-search"
            />
            <span style={promoPill} className="fm-promo">Solana Hackathon · Dec 1–5</span>
            <button onClick={() => setLight(!light)} style={themeBtn} aria-label={light ? "Switch to dark mode" : "Switch to light mode"}>
              {light ? "☾ Dark" : "☀ Light"}
            </button>
            <button onClick={() => setWalletOpen(true)} style={getStartedBtn} className="fm-get-started">{burnerPk ? `${burnerPk.slice(0, 4)}…${burnerPk.slice(-4)}` : "Get Started"}</button>
            <button onClick={() => setMenuOpen(!menuOpen)} style={burgerBtn} aria-label="Menu">☰</button>
          </div>
          {menuOpen && (
            <>
              {/* Click-outside backdrop: any tap outside the menu closes it. */}
              <div onClick={() => setMenuOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 15 }} />
              <div style={{ position: "absolute", top: "100%", right: 0, background: t.card, border: `1px solid ${t.border}`, borderRadius: 14, padding: 8, minWidth: 220, boxShadow: "0 12px 32px rgba(0,0,0,0.35)", zIndex: 20 }}>
              {cats.map((c) => (
                <button
                  key={c}
                  onClick={() => onCat(c)}
                  style={{ display: "block", width: "100%", textAlign: "left", background: "transparent", border: "none", padding: "10px 12px", fontSize: 14, fontWeight: cat === c ? 800 : 600, color: cat === c ? t.text : t.muted, cursor: "pointer", borderRadius: 8 }}
                >
                  {c}
                </button>
              ))}
              <div style={{ borderTop: `1px solid ${t.border}`, marginTop: 4, paddingTop: 8 }}>
                <button onClick={() => { setLight(!light); setMenuOpen(false); }} style={{ display: "block", width: "100%", textAlign: "left", background: "transparent", border: "none", padding: "10px 12px", fontSize: 14, fontWeight: 700, color: t.text, cursor: "pointer", borderRadius: 8 }}>
                  {light ? "☾ Switch to dark mode" : "☀ Switch to light mode"}
                </button>
              </div>
              </div>
            </>
          )}
          <nav style={catNav} className="fm-catnav" ref={navRef}>
            {cats.map((c) => (
              <button key={c} onClick={() => onCat(c)} style={catBtn(cat === c)}>
                {c === "Watchlist" ? "🔖 Watchlist" : c === "Live" ? <><span style={{ color: liveMarket && !liveMarket.expired && !liveMarket.resolved ? "#e5484d" : t.muted }}>●</span> Live{liveMarket && !liveMarket.expired && !liveMarket.resolved ? <span style={{ color: "#e5484d" }}> 1</span> : ""}</> : c}
              </button>
            ))}
            <button onClick={() => navRef.current?.scrollBy({ left: 200, behavior: "smooth" })} style={{ background: "transparent", border: "none", color: t.muted, fontSize: 16, cursor: "pointer", marginLeft: "auto", padding: "0 4px" }} aria-label="Scroll categories">›</button>
          </nav>
        </header>

        {/* ---- Recent trades ticker (DEMO values — hardcoded placeholders, not on-chain trades) ---- */}
        <div style={ticker} className="fm-ticker">
          <span>Recent trades · DEMO</span>
          <span>Bought <b style={{ color: t.greenText }}>Yes $25</b> on SOL Up or Down · 5 min — 2m ago</span>
          <span>Bought <b style={{ color: t.redText }}>No $50</b> on SOL above $73.42 — 6m ago</span>
          <span>Bought <b style={{ color: t.greenText }}>Yes $10</b> on SOL above $73.60 — 11m ago</span>
        </div>

        {/* ---- Hero strip ---- */}
        {cat === "Trending" && (
        <div style={{ marginTop: 22 }}>
          <h1 style={{ fontSize: 26, margin: 0, letterSpacing: "-0.02em" }} className="fm-hero-h1">
            A new 5-minute SOL market, every 5 minutes.
          </h1>
          <p style={{ color: t.muted, margin: "6px 0 0", fontSize: 15 }}>
            A new 5-minute SOL-price market every 5 minutes, created and
            resolved by machines. Built for Solana Requests for Startups —
            Perps and onchain trading.
          </p>
        </div>
        )}

        {/* ---- Featured live market + trade panel ---- */}
        {(cat === "Live" || cat === "Up or Down") && (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 320px", gap: 16, marginTop: 20, alignItems: "start" }} className="fm-live-grid">
          <LiveMarketCard
            market={liveMarket}
            yesPrice={yesPrice}
            side={side}
            onPickSide={pickSide}
            t={t}
          />

          {/* ---- Trade panel ---- */}
          <aside style={card} className="fm-card" ref={tradeRef}>
            <h3 style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 800 }}>Trade</h3>
            <p style={{ margin: "0 0 14px", fontSize: 13, color: t.muted }}>
              {liveMarket ? `SOL Up or Down · 5 min · ${liveMarket.marketPda.toBase58().slice(0, 8)}…` : "SOL Up or Down · 5 min · no live market"}
            </p>
            <div style={{ display: "flex", background: t.inputBg, border: `1px solid ${t.border}`, borderRadius: 999, padding: 4, marginBottom: 10 }}>
              <button onClick={() => setTradeMode("buy")} style={{ flex: 1, padding: "9px 0", borderRadius: 999, border: "none", background: tradeMode === "buy" ? PURPLE : "transparent", color: tradeMode === "buy" ? "#fff" : t.muted, fontSize: 14, fontWeight: 700, cursor: "pointer" }}>Buy</button>
              <button onClick={() => setTradeMode("sell")} style={{ flex: 1, padding: "9px 0", borderRadius: 999, border: "none", background: tradeMode === "sell" ? PURPLE : "transparent", color: tradeMode === "sell" ? "#fff" : t.muted, fontSize: 14, fontWeight: 700, cursor: "pointer" }}>Sell</button>
            </div>
            <div style={{ display: "flex", background: t.inputBg, border: `1px solid ${t.border}`, borderRadius: 999, padding: 4 }}>
              <button onClick={() => setSide("yes")} style={{ flex: 1, padding: "9px 0", borderRadius: 999, border: "none", background: side === "yes" ? t.greenTint : "transparent", color: side === "yes" ? t.greenText : t.muted, fontSize: 14, fontWeight: 700, cursor: "pointer" }}>{tradeMode === "buy" ? "↗ Buy Yes" : "↗ Sell YES"}</button>
              <button onClick={() => setSide("no")} style={{ flex: 1, padding: "9px 0", borderRadius: 999, border: "none", background: side === "no" ? t.redTint : "transparent", color: side === "no" ? t.redText : t.muted, fontSize: 14, fontWeight: 700, cursor: "pointer" }}>{tradeMode === "buy" ? "↘ Buy No" : "↘ Sell NO"}</button>
            </div>
            {tradeMode === "buy" ? (
            <>
            <p style={{ fontSize: 13, color: t.muted, margin: "16px 0 6px" }}>Amount (mUSDC)</p>
            <div style={{ display: "flex", alignItems: "center", gap: 8, background: t.inputBg, border: `1px solid ${t.border}`, borderRadius: 999, padding: "12px 16px" }}>
              <input
                type="number"
                min={1}
                value={amount}
                onChange={(e) => setAmount(Math.max(0, Number(e.target.value) || 0))}
                aria-label="Amount in mUSDC"
                style={{ flex: 1, minWidth: 0, background: "transparent", border: "none", outline: "none", color: t.text, fontSize: 18, fontWeight: 700 }}
              />
              <span style={{ color: t.muted, fontSize: 13 }}>mUSDC</span>
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              {["10", "25", "50", "100"].map((v) => (
                <button key={v} onClick={() => setAmount(Number(v))} style={{ flex: 1, padding: "8px 0", borderRadius: 999, border: `1px solid ${amount === Number(v) ? PURPLE : t.border}`, background: amount === Number(v) ? "rgba(138,82,255,0.14)" : t.card, color: amount === Number(v) ? t.purpleLight : t.text, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>{v}</button>
              ))}
            </div>
            <div style={{ marginTop: 16, fontSize: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${t.border}` }}>
                <span style={{ color: t.muted }}>Avg. price</span><b>{Math.round(avgCost * 100)}¢</b>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${t.border}` }}>
                <span style={{ color: t.muted }}>Shares</span><b>≈ {shares.toFixed(1)}</b>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${t.border}` }}>
                <span style={{ color: t.muted }}>Payout if you win 💰</span><b style={{ color: t.greenText }}>${toWin.toFixed(2)}</b>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${t.border}` }}>
                <span style={{ color: t.muted }}>Profit if {side === "yes" ? "YES" : "NO"} wins</span><b style={{ color: profit >= 0 ? t.greenText : t.redText }}>{profit >= 0 ? "+" : "−"}${Math.abs(profit).toFixed(2)}</b>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0" }}>
                <span style={{ color: t.muted }}>Lost if {side === "yes" ? "NO" : "YES"} wins</span><b style={{ color: t.redText }}>−${amount.toFixed(2)}</b>
              </div>
            </div>
            </>
            ) : (
            <>
            <p style={{ fontSize: 13, color: t.muted, margin: "16px 0 6px" }}>You hold: <b style={{ color: t.text }}>{heldShares.toFixed(2)} {side.toUpperCase()} shares</b> in this market</p>
            <p style={{ fontSize: 13, color: t.muted, margin: "0 0 6px" }}>Shares to sell</p>
            <div style={{ display: "flex", alignItems: "center", gap: 8, background: t.inputBg, border: `1px solid ${t.border}`, borderRadius: 999, padding: "12px 16px" }}>
              <input
                type="number"
                min={0}
                step="any"
                value={sellShares}
                onChange={(e) => setSellShares(Math.max(0, Number(e.target.value) || 0))}
                aria-label="Shares to sell"
                style={{ flex: 1, minWidth: 0, background: "transparent", border: "none", outline: "none", color: t.text, fontSize: 18, fontWeight: 700 }}
              />
              <span style={{ color: t.muted, fontSize: 13 }}>shares</span>
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              {[["25%", 0.25], ["50%", 0.5], ["MAX", 1]].map(([label, frac]) => (
                <button key={label as string} onClick={() => setSellShares(Math.floor(heldShares * (frac as number) * 10000) / 10000)} style={{ flex: 1, padding: "8px 0", borderRadius: 999, border: `1px solid ${t.border}`, background: t.card, color: t.text, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>{label}</button>
              ))}
            </div>
            {heldShares === 0 ? (
              <p style={{ marginTop: 12, fontSize: 13, color: t.muted }}>You hold no {side.toUpperCase()} shares in this market — buy first, then sell.</p>
            ) : sellQuote ? (
              <div style={{ marginTop: 16, fontSize: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${t.border}` }}>
                  <span style={{ color: t.muted }}>You receive 💰</span><b style={{ color: t.greenText }}>${(sellQuote.out / 1_000_000).toFixed(2)} mUSDC</b>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${t.border}` }}>
                  <span style={{ color: t.muted }}>Avg. price</span><b>{Math.round(sellQuote.avgPrice * 100)}¢/share</b>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0" }}>
                  <span style={{ color: t.muted }}>Fee (2%)</span><b>−${(sellQuote.fee / 1_000_000).toFixed(2)}</b>
                </div>
              </div>
            ) : null}
            {sellShares > heldShares && heldShares > 0 && (
              <p style={{ marginTop: 10, fontSize: 12, color: t.redText }}>You only hold {heldShares.toFixed(2)} {side.toUpperCase()} shares — sell that much or less.</p>
            )}
            </>
            )}
            <button
              onClick={tradeMode === "buy" ? handleTrade : handleSell}
              disabled={swapPending || !liveMarket || liveMarket.resolved || liveMarket.expired || (tradeMode === "sell" && (sellShares <= 0 || sellShares > heldShares))}
              style={{
                width: "100%",
                marginTop: 14,
                padding: "13px 0",
                borderRadius: 999,
                border: "none",
                background: swapPending || !liveMarket || liveMarket.resolved || liveMarket.expired || (tradeMode === "sell" && (sellShares <= 0 || sellShares > heldShares)) ? t.muted : PURPLE,
                color: "#fff",
                fontSize: 15,
                fontWeight: 800,
                cursor: swapPending || !liveMarket || liveMarket.resolved || liveMarket.expired || (tradeMode === "sell" && (sellShares <= 0 || sellShares > heldShares)) ? "not-allowed" : "pointer",
                opacity: swapPending ? 0.7 : 1,
              }}
            >
              {swapPending ? (swapPhase === "checking" ? "Checking price…" : swapPhase === "sending" ? "Sending…" : swapPhase === "confirming" ? "Confirming…" : "Swapping…") : liveMarket?.resolved ? "Resolved" : liveMarket?.expired ? "Expired" : tradeMode === "buy" ? "Trade" : `Sell ${side.toUpperCase()}`}
            </button>
            {swapError && (
              <p style={{ marginTop: 10, fontSize: 12, color: t.redText }}>
                Error: {swapError.message} {swapError.code && `(${swapError.code})`}
              </p>
            )}
            {swapResult && (
              <div style={{ marginTop: 10, padding: 10, background: swapResult.confirmed ? t.greenTint : t.card, border: swapResult.confirmed ? "none" : `1px solid ${t.border}`, borderRadius: 8, fontSize: 12 }}>
                {swapResult.confirmed ? (
                  <>
                    <div><b>✅ Swap confirmed!</b></div>
                    <div>Tx: <a href={swapResult.solscanUrl} target="_blank" rel="noopener" style={{ color: t.purpleLight }}>{swapResult.signature.slice(0, 12)}…{swapResult.signature.slice(-8)}</a></div>
                    {(swapResult.direction === "yesToUsdc" || swapResult.direction === "noToUsdc") ? (
                      <div>Sold {swapResult.amountIn.toFixed(2)} {swapResult.direction === "yesToUsdc" ? "YES" : "NO"} shares for ${swapResult.amountOut.toFixed(2)} mUSDC @ {Math.round(swapResult.avgPrice * 100)}¢/share avg</div>
                    ) : (
                      <>
                        <div>Got {swapResult.amountOut.toFixed(4)} {swapResult.direction === "usdcToYes" ? "YES" : "NO"} shares @ {swapResult.amountOut > 0 ? Math.round((swapResult.amountIn / swapResult.amountOut) * 100) : 0}¢/share avg</div>
                        <div>If {swapResult.direction === "usdcToYes" ? "YES" : "NO"} wins: +${Math.max(0, swapResult.amountOut - swapResult.amountIn).toFixed(2)} profit · if {swapResult.direction === "usdcToYes" ? "NO" : "YES"} wins: −${swapResult.amountIn.toFixed(2)}</div>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <div><b>⚠️ Swap sent — not confirmed yet.</b></div>
                    <div>Tx: <a href={swapResult.solscanUrl} target="_blank" rel="noopener" style={{ color: t.purpleLight }}>{swapResult.signature.slice(0, 12)}…{swapResult.signature.slice(-8)}</a></div>
                    <div>Check Solscan before trading again — the tx usually still lands.</div>
                  </>
                )}
                <button onClick={clearSwapResult} style={{ marginTop: 8, background: "transparent", border: "none", color: t.purpleLight, fontSize: 12, cursor: "pointer" }}>Dismiss</button>
              </div>
            )}
            <p style={{ fontSize: 12, color: t.muted, margin: "10px 0 0", textAlign: "center" }}>
              Connect a burner wallet to trade — one tap, no signup.
            </p>
          </aside>
        </div>
        )}

        {/* ---- Hot Markets: next windows, Probly 3-col grid ---- */}
        {(cat === "Trending" || cat === "Crypto" || cat === "SOL Price" || cat === "Watchlist") && (
        <>
        <div style={sectionHead} ref={marketsRef}>
          <h2 style={sectionTitle}>SOL Price — 5-min Markets</h2>
          <button onClick={() => setShowAll(!showAll)} style={viewAll}>{showAll ? "Show less ‹" : "View All ›"}</button>
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 14 }} className="fm-filters">
          <button onClick={() => setFilter("volume")} style={filterPill(filter === "volume")}>Top Volume</button>
          <button onClick={() => setFilter("volatility")} style={filterPill(filter === "volatility")}>Top Volatility</button>
          <button onClick={() => setFilter("soon")} style={filterPill(filter === "soon")}>Ending Soon</button>
        </div>
        <p style={{ color: t.muted, fontSize: 13, margin: "10px 0 0" }}>
          A fresh market opens every 5 minutes. Demo data — real windows start when the keeper goes live.
          {cat === "Watchlist" && saved.length === 0 ? " Your watchlist is empty — tap 🔖 on a market to save it." : ""}
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 16, marginTop: 12 }} id="markets" className="fm-grid-3">
          {shown.length === 0 ? (
            <p style={{ color: t.muted, fontSize: 14, margin: 0 }}>
              {query ? `No markets match “${query}”.` : "Nothing here yet — try another category."}
            </p>
          ) : (
            shown.map((w) => (
              <MarketCard key={w.id} w={w} t={t} saved={saved.includes(w.id)} onToggleSave={toggleSave} onPickSide={pickSide} />
            ))
          )}
        </div>
        </>
        )}

        {/* ---- Just settled (real chain data) ---- */}
        {(cat === "Live" || cat === "Up or Down") && (
        <>
        <div style={sectionHead}>
          <h2 style={sectionTitle}>Just settled</h2>
          {settled.length > 0 && (
            <button
              onClick={handleClaimAll}
              disabled={claimAllPending || claimPending}
              style={{
                padding: "8px 16px",
                borderRadius: 999,
                border: "none",
                background: PURPLE,
                color: "#fff",
                fontSize: 13,
                fontWeight: 700,
                cursor: claimAllPending || claimPending ? "not-allowed" : "pointer",
                opacity: claimAllPending || claimPending ? 0.7 : 1,
              }}
            >
              {claimAllPending ? `Claiming ${claimAllProgress.done}/${claimAllProgress.total}…` : "Claim All"}
            </button>
          )}
        </div>
        {claimAllResult && (
          <p style={{ fontSize: 13, color: t.muted, marginTop: 8 }}>
            {claimAllResult.claimed > 0
              ? `✅ Claimed ${claimAllResult.claimed} market${claimAllResult.claimed > 1 ? "s" : ""}, ${claimAllResult.totalUsdc.toFixed(2)} mUSDC total.`
              : "Nothing to claim — no winning shares in these markets."}
            {claimAllResult.failed.length > 0 && ` ${claimAllResult.failed.length} failed: ${claimAllResult.failed[0].message}`}
          </p>
        )}
        {historyList.length > 0 ? (
          <>
          {historyList.map((m) => (
            <SettledMarketCard
              key={m.marketPda.toBase58()}
              market={m}
              t={t}
              onClaim={handleClaim}
              claimPending={claimPending && lastClaimPda === m.marketPda.toBase58()}
              claimError={claimError}
              claimResult={claimResult}
              showClaimStatus={lastClaimPda === m.marketPda.toBase58()}
              winningBalance={m.resolved ? (claimable[m.marketPda.toBase58()] ?? null) : 0}
            />
          ))}
          {settledTotal > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12, fontSize: 13, color: t.muted, flexWrap: "wrap", gap: 8 }}>
              <span>Showing {pageStart}–{pageEnd} of {settledTotal} settled markets</span>
              {settledTotal > SETTLED_PAGE_SIZE && (
                <span style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  <button disabled={settledPage <= 1} onClick={() => setSettledPage(1)} style={{ background: "transparent", border: `1px solid ${t.border}`, borderRadius: 999, padding: "6px 10px", fontSize: 13, fontWeight: 700, color: settledPage <= 1 ? t.muted : t.text, cursor: settledPage <= 1 ? "not-allowed" : "pointer", opacity: settledPage <= 1 ? 0.5 : 1 }}>
                    « First
                  </button>
                  <button disabled={settledPage <= 1} onClick={() => setSettledPage((p) => Math.max(1, p - 1))} style={{ background: "transparent", border: `1px solid ${t.border}`, borderRadius: 999, padding: "6px 10px", fontSize: 13, fontWeight: 700, color: settledPage <= 1 ? t.muted : t.text, cursor: settledPage <= 1 ? "not-allowed" : "pointer", opacity: settledPage <= 1 ? 0.5 : 1 }}>
                    ‹
                  </button>
                  {pageNums.map((p) => (
                    <button key={p} onClick={() => setSettledPage(p)} style={{ background: p === settledPage ? PURPLE : "transparent", border: `1px solid ${p === settledPage ? PURPLE : t.border}`, borderRadius: 999, padding: "6px 11px", fontSize: 13, fontWeight: 700, color: p === settledPage ? "#fff" : t.text, cursor: "pointer" }}>
                      {p}
                    </button>
                  ))}
                  <button disabled={settledPage >= totalPages} onClick={() => setSettledPage((p) => Math.min(totalPages, p + 1))} style={{ background: "transparent", border: `1px solid ${t.border}`, borderRadius: 999, padding: "6px 10px", fontSize: 13, fontWeight: 700, color: settledPage >= totalPages ? t.muted : t.text, cursor: settledPage >= totalPages ? "not-allowed" : "pointer", opacity: settledPage >= totalPages ? 0.5 : 1 }}>
                    ›
                  </button>
                  <button disabled={settledPage >= totalPages} onClick={() => setSettledPage(totalPages)} style={{ background: "transparent", border: `1px solid ${t.border}`, borderRadius: 999, padding: "6px 10px", fontSize: 13, fontWeight: 700, color: settledPage >= totalPages ? t.muted : t.text, cursor: settledPage >= totalPages ? "not-allowed" : "pointer", opacity: settledPage >= totalPages ? 0.5 : 1 }}>
                    Last »
                  </button>
                </span>
              )}
            </div>
          )}
          </>
        ) : (
          <div style={{ ...card, display: "flex", alignItems: "center", gap: 16, marginTop: 12 }} className="fm-settled">
            <div style={{ ...chip, background: "rgba(100,100,100,0.16)", color: t.muted, flexShrink: 0 }}>NO DATA</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 15, fontWeight: 600 }}>No settled markets found</div>
              <div style={{ fontSize: 12, color: t.muted, marginTop: 2 }}>The keeper creates and resolves markets every 5 minutes.</div>
            </div>
          </div>
        )}
        </>
        )}

        {/* ---- My Positions (burner holdings, read on-chain) ---- */}
        {cat === "Positions" && (
        <>
        <div style={sectionHead}>
          <h2 style={sectionTitle}>My Positions</h2>
          <span style={{ fontSize: 13, color: t.muted }}>{positions.length > 0 ? `${positions.length} position${positions.length > 1 ? "s" : ""}` : ""}</span>
        </div>
        <p style={{ color: t.muted, fontSize: 13, margin: "10px 0 0" }}>
          Every YES/NO share this burner wallet holds, read on-chain. Live rows show what the shares pay if that side wins.
        </p>
        {!burnerPk ? (
          <div style={{ ...card, marginTop: 12 }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>No burner wallet yet</div>
            <div style={{ fontSize: 12, color: t.muted, marginTop: 2 }}>Tap Get Started to create one — your buys will show up here.</div>
          </div>
        ) : positionsLoading && positions.length === 0 ? (
          <p style={{ color: t.muted, fontSize: 14, marginTop: 12 }}>Loading positions…</p>
        ) : positions.length === 0 ? (
          <div style={{ ...card, marginTop: 12 }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>No positions yet</div>
            <div style={{ fontSize: 12, color: t.muted, marginTop: 2 }}>Buy YES or NO on the Live market and the shares will show up here.</div>
            <button onClick={() => onCat("Live")} style={{ marginTop: 10, background: PURPLE, color: "#fff", border: "none", borderRadius: 999, padding: "8px 16px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Go to Live ›</button>
          </div>
        ) : (
          positions.map((p) => {
            const pda58 = p.marketPda.toBase58();
            const won = p.resolved && ((p.side === "yes" && p.winningSide === 1) || (p.side === "no" && p.winningSide === 2));
            const lost = p.resolved && !won;
            const isClaiming = claimPending && lastClaimPda === pda58;
            return (
              <div key={`${pda58}:${p.side}`} style={{ ...card, marginTop: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ ...chip, background: p.isLive ? "rgba(229,72,77,0.16)" : won ? "rgba(46,160,67,0.16)" : "rgba(100,100,100,0.16)", color: p.isLive ? "#e5484d" : won ? t.greenText : t.muted, flexShrink: 0 }}>{p.isLive ? "LIVE" : won ? `${p.side.toUpperCase()} WON` : `${p.side.toUpperCase()} LOST`}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 700 }}>SOL &gt; ${p.strike.toFixed(2)} — {p.side.toUpperCase()} {p.shares.toFixed(2)} shares</div>
                    <div style={{ fontSize: 12, color: t.muted, marginTop: 2 }}>
                      {p.isLive ? (
                        <>worth <b style={{ color: t.greenText }}>${p.shares.toFixed(2)}</b> if {p.side.toUpperCase()} wins · $0 if {p.side === "yes" ? "NO" : "YES"} wins</>
                      ) : won ? (
                        <>worth <b style={{ color: t.greenText }}>${p.shares.toFixed(2)}</b> — claimable now</>
                      ) : (
                        <>worth $0 — {p.winningSide === 1 ? "YES" : "NO"} won this market</>
                      )}
                    </div>
                  </div>
                  {won && (
                    <button
                      onClick={() => handleClaim(p.marketPda)}
                      disabled={claimPending || claimAllPending}
                      style={{ padding: "8px 16px", borderRadius: 999, border: "none", background: PURPLE, color: "#fff", fontSize: 13, fontWeight: 700, cursor: claimPending || claimAllPending ? "not-allowed" : "pointer", opacity: claimPending || claimAllPending ? 0.7 : 1, flexShrink: 0 }}
                    >
                      {isClaiming ? "Claiming…" : "Claim"}
                    </button>
                  )}
                </div>
                {lastClaimPda === pda58 && claimError && (
                  <p style={{ marginTop: 8, fontSize: 12, color: t.redText }}>Claim failed: {claimError.message}</p>
                )}
                {lastClaimPda === pda58 && claimResult && (
                  <p style={{ marginTop: 8, fontSize: 12, color: t.greenText }}>✅ Claimed {claimResult.amountUsdc.toFixed(2)} mUSDC — <a href={claimResult.solscanUrl} target="_blank" rel="noopener" style={{ color: t.purpleLight }}>{claimResult.signature.slice(0, 12)}…{claimResult.signature.slice(-8)}</a></p>
                )}
              </div>
            );
          })
        )}
        </>
        )}

        {/* ---- Why Trust FlashMarkets (Probly 3-card layout, our copy) ---- */}
        {cat === "Trending" && (
        <>
        <div style={sectionHead} id="why-trust">
          <h2 style={sectionTitle}>Why Trust FlashMarkets</h2>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 16, marginTop: 12 }} className="fm-grid-3">
          {[
            ["👛", "Self-custody by design", "Burner wallet, self-custody mUSDC. We never hold your money — withdraw anytime."],
            ["⛓️", "On-chain, end to end", "Every market is created and settled on-chain by the keeper, automatically."],
            ["🤝", "Peer-to-peer, no house", "Peer-to-peer trading via pm-AMM. We never bet against you or set the price."],
          ].map(([icon, title, desc]) => (
            <div key={title} style={card}>
              <div style={{ width: 40, height: 40, borderRadius: 12, background: "rgba(138,82,255,0.16)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20 }}>{icon}</div>
              <h3 style={{ fontSize: 16, fontWeight: 800, margin: "14px 0 6px" }}>{title}</h3>
              <p style={{ fontSize: 14, color: t.muted, margin: 0, lineHeight: 1.5 }}>{desc}</p>
            </div>
          ))}
        </div>
        </>
        )}

        {/* ---- Leaderboard ---- */}
        {cat === "Leaderboard" && (
        <>
        <div style={sectionHead} id="leaderboard" ref={lbRef}>
          <h2 style={sectionTitle}>Leaderboard</h2>
        </div>
        <p style={{ color: t.muted, fontSize: 14, margin: "8px 0 0" }}>
          Most wins · best streak · most volume.{" "}
          <span style={{ ...chip, background: "rgba(245,179,1,0.14)", color: t.gold }}>DEMO DATA</span>{" "}
          Real standings start when the stream goes live.
        </p>
        <div style={{ ...card, marginTop: 12 }}>
          {[
            ["1", "demo-trader-1", "14 wins", "8 streak", "$2,310 vol"],
            ["2", "demo-trader-2", "11 wins", "5 streak", "$1,870 vol"],
            ["3", "demo-trader-3", "9 wins", "6 streak", "$1,240 vol"],
          ].map(([rank, name, wins, streak, vol]) => (
            <div key={rank} style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", borderBottom: rank === "3" ? "none" : `1px solid ${t.border}`, fontSize: 14 }}>
              <span style={{ fontWeight: 800, width: 28 }}>#{rank}</span>
              <span style={{ flex: 1, fontWeight: 600 }}>{name}</span>
              <span style={{ color: t.muted, width: 90 }}>{wins}</span>
              <span style={{ color: t.muted, width: 90 }} className="fm-lb-streak">{streak}</span>
              <span style={{ fontWeight: 700, width: 110, textAlign: "right" }}>{vol}</span>
            </div>
          ))}
        </div>
        </>
        )}

        {/* ---- Footer, Probly-style ---- */}
        <footer style={{ marginTop: 40, borderTop: `1px solid ${t.border}`, paddingTop: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 24, flexWrap: "wrap" }}>
            <div>
              <Logo t={t} size={16} />
              <p style={{ fontSize: 13, color: t.muted, margin: "6px 0 0", maxWidth: 280 }}>
                A new 5-minute SOL market, every 5 minutes. Solana devnet only · pm-AMM engine · Hackathon Dec 1–5, 2026.
              </p>
            </div>
            <div style={{ fontSize: 13, color: t.muted, lineHeight: 2 }}>
              <b style={{ color: t.text }}>Markets</b><br />
              <button onClick={() => onCat("Trending")} style={{ background: "transparent", border: "none", padding: 0, color: t.muted, fontSize: 13, cursor: "pointer" }}>SOL Price</button><br />
              <button onClick={() => onCat("Live")} style={{ background: "transparent", border: "none", padding: 0, color: t.muted, fontSize: 13, cursor: "pointer" }}>Up or Down</button><br />
              <button onClick={() => onCat("Leaderboard")} style={{ background: "transparent", border: "none", padding: 0, color: t.muted, fontSize: 13, cursor: "pointer" }}>Leaderboard</button>
            </div>
            <div style={{ fontSize: 13, color: t.muted, lineHeight: 2 }}>
              <b style={{ color: t.text }}>Resources</b><br />
              <button onClick={() => onCat("Trending")} style={{ background: "transparent", border: "none", padding: 0, color: t.muted, fontSize: 13, cursor: "pointer" }}>How it works</button><br />
              <button onClick={() => onCat("Trending")} style={{ background: "transparent", border: "none", padding: 0, color: t.muted, fontSize: 13, cursor: "pointer" }}>Keeper & Pyth</button><br />
              <a href="https://github.com/agungvg/flashmarkets" target="_blank" rel="noreferrer" style={{ color: t.muted, textDecoration: "none" }}>GitHub</a>
            </div>
          </div>
          <p style={{ fontSize: 12, color: t.muted, margin: "20px 0 0" }}>
            © 2026 FlashMarkets. Trading involves risk of loss. Devnet only — play money, no real value.
          </p>
        </footer>
      </div>

      {/* Floating Quick Buy — opens the burner wallet panel */}
      <button
        onClick={() => setWalletOpen(true)}
        style={{
          position: "fixed",
          right: 20,
          bottom: 20,
          width: 52,
          height: 52,
          borderRadius: "50%",
          border: "none",
          background: PURPLE,
          color: "#fff",
          fontSize: 22,
          cursor: "pointer",
          boxShadow: "0 4px 16px rgba(138,82,255,0.5)",
        }}
        aria-label="Quick Buy"
      >
        ⚡
      </button>

      {walletOpen && (
        <WalletPanel
          light={light}
          side={side}
          amount={amount}
          shares={shares}
          onClose={() => { setWalletOpen(false); setBurnerPk(readBurnerPk()); }}
        />
      )}
    </div>
  );
}