"use client";
// Live SOL price panel — stats + chart share ONE fetch so "SOL now" and the
// line can never disagree.
//
// Source: Coinbase Exchange SOL-USD 1m candles (keyless, CORS-open, no
// geo-block). Binance was 451 from this infra; Pyth Hermes needs an API key
// that must never ship to the browser. Refreshes every 15s. The strike line
// is the live market's strike ($73.42 = the first on-chain market's strike,
// created 2026-12-01 12:44 WIB); odds/volume/countdown on the card stay demo
// until the keeper feed API lands (Day 3).
import { useEffect, useState } from "react";

const PURPLE_LIGHT = "#ae88ff";
const GOLD = "#f5b301";
const MUTED = "#8291a0";
const TEXT = "#ffffff";
const GREEN_TEXT = "#4ade80";
const RED_TEXT = "#f87171";
const BORDER = "#232323";

type Pt = { t: number; close: number };

async function fetchCloses(): Promise<Pt[]> {
  const res = await fetch(
    "https://api.exchange.coinbase.com/products/SOL-USD/candles?granularity=60",
  );
  if (!res.ok) throw new Error(`Coinbase ${res.status}`);
  const raw: number[][] = await res.json();
  // Newest first from the API; take 60 and flip to chronological.
  return raw
    .slice(0, 60)
    .reverse()
    .map((k) => ({ t: k[0] * 1000, close: k[4] }));
}

const fmt = (n: number) => `$${n.toFixed(2)}`;

export default function LivePricePanel({ strike }: { strike: number }) {
  const [data, setData] = useState<Pt[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const d = await fetchCloses();
        if (alive) {
          setData(d);
          setError(null);
        }
      } catch (e: unknown) {
        if (alive) setError(e instanceof Error ? e.message : "fetch failed");
      }
    };
    load();
    const id = setInterval(load, 15000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const last = data?.[data.length - 1]?.close;
  const diff = last != null ? last - strike : null;

  // --- chart geometry (viewBox 560x160, same frame as the old static SVG) ---
  let chart: React.ReactNode = (
    <div style={{ padding: "48px 0", textAlign: "center", color: MUTED, fontSize: 13 }}>
      {error ? `Live chart unavailable (${error}) — retrying…` : "Loading live chart…"}
    </div>
  );
  if (data && data.length > 1 && last != null) {
    const closes = data.map((p) => p.close);
    const rawMin = Math.min(...closes, strike);
    const rawMax = Math.max(...closes, strike);
    const pad = (rawMax - rawMin) * 0.08 || 0.1;
    const lo = rawMin - pad;
    const hi = rawMax + pad;
    const y = (p: number) => 8 + (1 - (p - lo) / (hi - lo)) * 144;
    const x = (i: number) => (i / (data.length - 1)) * 560;
    const pts = data.map((p, i) => `${x(i).toFixed(1)},${y(p.close).toFixed(1)}`).join(" ");
    const area = `M0,${y(data[0].close).toFixed(1)} L${data
      .map((p, i) => `${x(i).toFixed(1)},${y(p.close).toFixed(1)}`)
      .join(" L")} L560,160 L0,160 Z`;
    const sy = y(strike);
    chart = (
      <svg viewBox="0 0 560 160" width="100%" height="160" role="img" aria-label={`Live SOL price chart, strike line at ${fmt(strike)}`}>
        <defs>
          <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8a52ff" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#8a52ff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#areaFill)" />
        <line x1="0" y1={sy} x2="560" y2={sy} stroke={GOLD} strokeWidth="1.5" strokeDasharray="6 5" />
        <text x="552" y={Math.max(sy - 8, 12)} fill={GOLD} fontSize="11" fontWeight="700" textAnchor="end">
          Strike {fmt(strike)}
        </text>
        <polyline points={pts} fill="none" stroke={PURPLE_LIGHT} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx="560" cy={y(last)} r="4.5" fill={PURPLE_LIGHT} stroke="#0a0a0a" strokeWidth="2" />
        <text x="552" y={Math.min(y(last) + 20, 152)} fill={TEXT} fontSize="12" fontWeight="700" textAnchor="end">
          {fmt(last)}
        </text>
        <text x="8" y="20" fill={MUTED} fontSize="11">{fmt(hi)}</text>
        <text x="8" y="152" fill={MUTED} fontSize="11">{fmt(lo)}</text>
      </svg>
    );
  }

  return (
    <>
      <div style={{ display: "flex", gap: 32, marginTop: 16, flexWrap: "wrap" }}>
        <div>
          <p style={{ fontSize: 12, color: MUTED, margin: 0 }}>Strike (price to beat)</p>
          <p style={{ fontSize: 18, fontWeight: 700, margin: "2px 0 0" }}>{fmt(strike)}</p>
        </div>
        <div>
          <p style={{ fontSize: 12, color: MUTED, margin: 0 }}>SOL now</p>
          <p style={{ fontSize: 18, fontWeight: 700, margin: "2px 0 0" }}>
            {last != null ? fmt(last) : "—"}
          </p>
        </div>
        <div>
          <p style={{ fontSize: 12, color: MUTED, margin: 0 }}>S−K distance</p>
          <p
            style={{
              fontSize: 18,
              fontWeight: 700,
              margin: "2px 0 0",
              color: diff == null ? MUTED : diff >= 0 ? GREEN_TEXT : RED_TEXT,
            }}
          >
            {diff == null ? "—" : `${diff >= 0 ? "+" : "−"}$${Math.abs(diff).toFixed(2)}`}
          </p>
        </div>
        <div>
          <p style={{ fontSize: 12, color: MUTED, margin: 0 }}>Volume</p>
          <p style={{ fontSize: 18, fontWeight: 700, margin: "2px 0 0" }}>$1,240</p>
        </div>
      </div>

      <div
        style={{
          marginTop: 16,
          background: "#0a0a0a",
          border: `1px solid ${BORDER}`,
          borderRadius: 14,
          padding: "12px 8px 4px",
        }}
      >
        {chart}
      </div>
      <p style={{ margin: "8px 0 0", fontSize: 12, color: MUTED }}>
        {error && !data
          ? "Live price feed down — retrying every 15s."
          : "Live SOL/USD · Coinbase 1m candles · refreshes every 15s."}
      </p>
    </>
  );
}
