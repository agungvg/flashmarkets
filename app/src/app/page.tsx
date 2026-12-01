// FlashMarkets — Polymarket-style market screen (redesign 2026-12-01, Lyso:
// "Bikin ksya probly itu loh"). Dark trading UI: market card + trade panel,
// live chart with strike line, upcoming windows, settled + leaderboard.
// ALL values are static DEMO placeholders — no market logic yet, no pm-AMM
// client, no swaps, no chain reads. Day 3 wires each section to the live
// market feed + burner wallet. Demo data is labeled DEMO on the page so
// nothing reads as real traction.
import type { CSSProperties } from "react";

// --- Polymarket dark palette -------------------------------------------------
const BG = "#0e141b";
const CARD = "#171f28";
const CARD2 = "#1d2733";
const BORDER = "#2a3644";
const TEXT = "#e8edf2";
const MUTED = "#8b98a9";
const GREEN = "#27ae60";
const GREEN_DIM = "#1d7a44";
const RED = "#e5484d";
const BLUE = "#2d9cdb";
const GOLD = "#f5b301";

const page: CSSProperties = {
  background: BG,
  color: TEXT,
  fontFamily: "system-ui, -apple-system, sans-serif",
  minHeight: "100vh",
};

const wrap: CSSProperties = {
  maxWidth: 1080,
  margin: "0 auto",
  padding: "0 20px 48px",
};

const header: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 16,
  padding: "16px 0",
  borderBottom: `1px solid ${BORDER}`,
};

const logo: CSSProperties = {
  fontSize: 20,
  fontWeight: 800,
  letterSpacing: "-0.02em",
  whiteSpace: "nowrap",
};

const search: CSSProperties = {
  flex: 1,
  maxWidth: 420,
  background: CARD,
  border: `1px solid ${BORDER}`,
  borderRadius: 999,
  padding: "8px 16px",
  color: MUTED,
  fontSize: 14,
};

const navLink: CSSProperties = {
  color: MUTED,
  fontSize: 14,
  fontWeight: 600,
  textDecoration: "none",
  whiteSpace: "nowrap",
};

const connectBtn: CSSProperties = {
  background: BLUE,
  color: "#fff",
  border: "none",
  borderRadius: 999,
  padding: "9px 18px",
  fontSize: 14,
  fontWeight: 700,
  cursor: "not-allowed",
  whiteSpace: "nowrap",
};

const chip: CSSProperties = {
  display: "inline-block",
  fontSize: 11,
  fontWeight: 800,
  letterSpacing: "0.06em",
  padding: "3px 8px",
  borderRadius: 999,
};

const card: CSSProperties = {
  background: CARD,
  border: `1px solid ${BORDER}`,
  borderRadius: 14,
  padding: 20,
};

const grid: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) 320px",
  gap: 16,
  marginTop: 16,
  alignItems: "start",
};

const statLabel: CSSProperties = {
  fontSize: 12,
  color: MUTED,
  margin: 0,
};

const statValue: CSSProperties = {
  fontSize: 18,
  fontWeight: 700,
  margin: "2px 0 0",
};

const splitBar: CSSProperties = {
  display: "flex",
  height: 8,
  borderRadius: 999,
  overflow: "hidden",
  marginTop: 14,
};

const yesNoBtn: CSSProperties = {
  flex: 1,
  padding: "13px 10px",
  borderRadius: 10,
  fontSize: 15,
  fontWeight: 700,
  cursor: "not-allowed",
  border: "none",
};

const tabBtn: CSSProperties = {
  flex: 1,
  padding: "10px 0",
  borderRadius: 8,
  fontSize: 14,
  fontWeight: 700,
  cursor: "not-allowed",
  border: "none",
  background: "transparent",
  color: MUTED,
};

const amountChip: CSSProperties = {
  flex: 1,
  padding: "8px 0",
  borderRadius: 8,
  border: `1px solid ${BORDER}`,
  background: CARD2,
  color: TEXT,
  fontSize: 13,
  fontWeight: 700,
  cursor: "not-allowed",
};

const rowCard: CSSProperties = {
  ...card,
  display: "flex",
  alignItems: "center",
  gap: 16,
  padding: "14px 20px",
  marginTop: 10,
};

const sectionTitle: CSSProperties = {
  fontSize: 18,
  fontWeight: 800,
  margin: "32px 0 4px",
};

function SplitBar({ yesPct }: { yesPct: number }) {
  return (
    <div style={splitBar}>
      <div style={{ width: `${yesPct}%`, background: GREEN }} />
      <div style={{ width: `${100 - yesPct}%`, background: RED }} />
    </div>
  );
}

function WindowRow({
  time,
  question,
  yesPct,
  vol,
  live,
}: {
  time: string;
  question: string;
  yesPct: number;
  vol: string;
  live?: boolean;
}) {
  return (
    <div style={rowCard}>
      <div style={{ minWidth: 74 }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: live ? GREEN : TEXT }}>
          {live ? "● LIVE" : time}
        </div>
        <div style={{ fontSize: 12, color: MUTED }}>{live ? "ends 04:32" : "5 min"}</div>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {question}
        </div>
        <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>
          Vol {vol} · 1 mUSDC per winning share
        </div>
      </div>
      <div style={{ width: 180, minWidth: 140 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 700 }}>
          <span style={{ color: GREEN }}>YES {yesPct}%</span>
          <span style={{ color: RED }}>NO {100 - yesPct}%</span>
        </div>
        <SplitBar yesPct={yesPct} />
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button style={{ ...yesNoBtn, background: GREEN_DIM, color: "#fff", flex: "none", padding: "9px 16px" }} disabled>
          Yes {yesPct}¢
        </button>
        <button style={{ ...yesNoBtn, background: "#7a2e31", color: "#fff", flex: "none", padding: "9px 16px" }} disabled>
          No {100 - yesPct}¢
        </button>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <div style={page}>
      <div style={wrap}>
        {/* ---- Top nav, Polymarket-style ---- */}
        <header style={header}>
          <div style={logo}>
            <span style={{ color: GOLD }}>⚡</span> FlashMarkets
          </div>
          <div style={search}>🔍 Search markets…</div>
          <a style={navLink} href="#markets">Markets</a>
          <a style={navLink} href="#leaderboard">Leaderboard</a>
          <a style={navLink} href="#how">How it works</a>
          <button style={connectBtn} disabled>Connect Wallet</button>
        </header>

        {/* ---- Hero strip ---- */}
        <div style={{ marginTop: 20 }}>
          <h1 style={{ fontSize: 26, margin: 0, letterSpacing: "-0.02em" }}>
            A new 5-minute SOL market, every 5 minutes.
          </h1>
          <p style={{ color: MUTED, margin: "6px 0 0", fontSize: 15 }}>
            Created and resolved by machines. No human in the loop.{" "}
            <span style={{ color: TEXT, fontWeight: 600 }}>
              Built for Solana Requests for Startups — Perps and onchain trading.
            </span>
          </p>
        </div>

        {/* ---- Market + trade panel ---- */}
        <div style={grid} id="markets">
          <section style={card}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div>
                <span style={{ ...chip, background: "#1d3a24", color: "#4ade80" }}>● LIVE</span>{" "}
                <span style={{ ...chip, background: "#3a2f10", color: GOLD }}>DEMO DATA</span>
                <h2 style={{ fontSize: 21, margin: "10px 0 0", lineHeight: 1.3 }}>
                  Will SOL be above $73.42 in 5 minutes?
                </h2>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <div style={{ fontSize: 26, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>04:32</div>
                <div style={{ fontSize: 12, color: MUTED }}>left in this window</div>
              </div>
            </div>

            {/* Strike / price / S-K */}
            <div style={{ display: "flex", gap: 32, marginTop: 16, flexWrap: "wrap" }}>
              <div>
                <p style={statLabel}>Strike (price to beat)</p>
                <p style={statValue}>$73.42</p>
              </div>
              <div>
                <p style={statLabel}>SOL now</p>
                <p style={statValue}>$73.18</p>
              </div>
              <div>
                <p style={statLabel}>S−K distance</p>
                <p style={{ ...statValue, color: RED }}>−$0.24</p>
              </div>
              <div>
                <p style={statLabel}>Volume</p>
                <p style={statValue}>$1,240</p>
              </div>
            </div>

            {/* Chart — real SVG line + dashed strike line, not a text box. */}
            <div style={{ marginTop: 16, background: CARD2, borderRadius: 10, padding: "12px 8px 4px" }}>
              <svg viewBox="0 0 560 160" width="100%" height="160" role="img" aria-label="SOL price chart with strike line at $73.42">
                <defs>
                  <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#27ae60" stopOpacity="0.25" />
                    <stop offset="100%" stopColor="#27ae60" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d="M0,60 L70,66 L140,58 L210,74 L280,68 L350,82 L420,76 L490,88 L560,84 L560,160 L0,160 Z" fill="url(#areaFill)" />
                <line x1="0" y1="70" x2="560" y2="70" stroke="#f5b301" strokeWidth="1.5" strokeDasharray="6 5" />
                <text x="552" y="62" fill="#f5b301" fontSize="11" fontWeight="700" textAnchor="end">Strike $73.42</text>
                <polyline points="0,60 70,66 140,58 210,74 280,68 350,82 420,76 490,88 560,84" fill="none" stroke="#27ae60" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                <circle cx="560" cy="84" r="4.5" fill="#27ae60" stroke="#0e141b" strokeWidth="2" />
                <text x="552" y="104" fill="#e8edf2" fontSize="12" fontWeight="700" textAnchor="end">$73.18</text>
                <text x="8" y="20" fill="#8b98a9" fontSize="11">$73.60</text>
                <text x="8" y="152" fill="#8b98a9" fontSize="11">$73.00</text>
              </svg>
            </div>

            {/* YES / NO odds */}
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 16, fontSize: 15, fontWeight: 700 }}>
              <span style={{ color: GREEN }}>YES 46%</span>
              <span style={{ color: RED }}>NO 54%</span>
            </div>
            <SplitBar yesPct={46} />
            <div style={{ display: "flex", gap: 12, marginTop: 14 }}>
              <button style={{ ...yesNoBtn, background: GREEN, color: "#fff" }} disabled>
                Buy Yes — 46¢
              </button>
              <button style={{ ...yesNoBtn, background: RED, color: "#fff" }} disabled>
                Buy No — 54¢
              </button>
            </div>
            <p style={{ margin: "12px 0 0", fontSize: 13, color: MUTED }}>
              Payout 1 mUSDC per winning share · Tie goes to YES · Resolved by
              the keeper from the Pyth SOL price (EMA)
            </p>
          </section>

          {/* ---- Trade panel ---- */}
          <aside style={card}>
            <div style={{ display: "flex", background: CARD2, borderRadius: 10, padding: 4 }}>
              <button style={{ ...tabBtn, background: GREEN_DIM, color: "#fff" }} disabled>Buy Yes</button>
              <button style={tabBtn} disabled>Buy No</button>
            </div>
            <p style={{ fontSize: 13, color: MUTED, margin: "16px 0 6px" }}>Amount (mUSDC)</p>
            <div style={{ display: "flex", alignItems: "center", gap: 8, background: CARD2, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "12px 14px" }}>
              <span style={{ fontSize: 18, fontWeight: 700, flex: 1 }}>25</span>
              <span style={{ color: MUTED, fontSize: 13 }}>mUSDC</span>
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              <button style={amountChip} disabled>10</button>
              <button style={{ ...amountChip, borderColor: GREEN }} disabled>25</button>
              <button style={amountChip} disabled>50</button>
              <button style={amountChip} disabled>100</button>
            </div>
            <div style={{ marginTop: 16, fontSize: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${BORDER}` }}>
                <span style={{ color: MUTED }}>Avg. price</span><b>46¢</b>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${BORDER}` }}>
                <span style={{ color: MUTED }}>Shares</span><b>≈ 54.3</b>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0" }}>
                <span style={{ color: MUTED }}>To win 💰</span><b style={{ color: GREEN }}>$54.35</b>
              </div>
            </div>
            <button style={{ width: "100%", marginTop: 14, padding: "13px 0", borderRadius: 10, border: "none", background: GREEN, color: "#fff", fontSize: 15, fontWeight: 800, cursor: "not-allowed" }} disabled>
              Trade
            </button>
            <p style={{ fontSize: 12, color: MUTED, margin: "10px 0 0", textAlign: "center" }}>
              Connect a burner wallet to trade — one tap, no signup.
            </p>
          </aside>
        </div>

        {/* ---- Upcoming windows ---- */}
        <h2 style={sectionTitle}>Next windows</h2>
        <p style={{ color: MUTED, fontSize: 14, margin: "0 0 4px" }}>
          A fresh market opens every 5 minutes. Demo data — real windows start when the keeper goes live.
        </p>
        <WindowRow time="11:45" question="Will SOL be above $73.60 in 5 minutes?" yesPct={52} vol="$980" />
        <WindowRow time="11:50" question="Will SOL be above $73.85 in 5 minutes?" yesPct={38} vol="$410" />
        <WindowRow time="11:55" question="Will SOL be above $74.10 in 5 minutes?" yesPct={61} vol="$120" />

        {/* ---- Just settled ---- */}
        <h2 style={sectionTitle}>Just settled</h2>
        <div style={rowCard}>
          <div style={{ ...chip, background: "#1d3a24", color: "#4ade80", flexShrink: 0 }}>YES WON</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>Will SOL be above $73.42 in 5 minutes?</div>
            <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>
              Resolved $73.51 vs strike $73.42 · Pyth EMA · demo window
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: GREEN }}>1 mUSDC / share</div>
            <div style={{ fontSize: 12, color: MUTED }}>claimed via keeper</div>
          </div>
        </div>

        {/* ---- Leaderboard ---- */}
        <h2 style={sectionTitle} id="leaderboard">Leaderboard</h2>
        <p style={{ color: MUTED, fontSize: 14, margin: "0 0 4px" }}>
          Most wins · best streak · most volume.{" "}
          <span style={{ ...chip, background: "#3a2f10", color: GOLD }}>DEMO DATA</span>{" "}
          Real standings start when the stream goes live.
        </p>
        <div style={card}>
          {[
            ["1", "demo-trader-1", "14 wins", "8 streak", "$2,310 vol"],
            ["2", "demo-trader-2", "11 wins", "5 streak", "$1,870 vol"],
            ["3", "demo-trader-3", "9 wins", "6 streak", "$1,240 vol"],
          ].map(([rank, name, wins, streak, vol]) => (
            <div key={rank} style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", borderBottom: rank === "3" ? "none" : `1px solid ${BORDER}`, fontSize: 14 }}>
              <span style={{ fontWeight: 800, width: 28 }}>#{rank}</span>
              <span style={{ flex: 1, fontWeight: 600 }}>{name}</span>
              <span style={{ color: MUTED, width: 90 }}>{wins}</span>
              <span style={{ color: MUTED, width: 90 }}>{streak}</span>
              <span style={{ fontWeight: 700, width: 110, textAlign: "right" }}>{vol}</span>
            </div>
          ))}
        </div>

        <footer style={{ marginTop: 36, fontSize: 13, color: MUTED, borderTop: `1px solid ${BORDER}`, paddingTop: 16 }} id="how">
          Solana devnet only · pm-AMM engine · Hackathon Dec 1–5, 2026 ·{" "}
          <span style={{ color: TEXT }}>How it works:</span> strike = Pyth
          price at creation · resolve = Pyth EMA at expiry · tie goes YES · 1
          mUSDC per winning share.
        </footer>
      </div>
    </div>
  );
}
