// FlashMarkets — Probly-style market screen (redesign 2026-12-01, Lyso:
// "Kaya gini bro tampilannya https://www.probly.com/en").
// Design tokens sampled live from probly.com/en (browser, 2026-12-01 12:35 WIB):
// near-black bg #0A0A0A, cards #0F0F0F, faint 1px borders, ~18px radius,
// fully pill buttons (999px), brand purple #8A52FF / light #AE88FF, muted
// grey-blue #8291A0, YES/NO as dark-tinted pills with bright text + arrows
// (NOT solid green/red). Header: 2 rows + recent-trades ticker. Market cards:
// question, outcome pills (label + multiplier + %), thin % bar, meta row
// (⚡ NEW, $ liq., comments, clock + expiry, bookmark). "Why Trust" 3 cards.
// ALL values are static DEMO placeholders — no market logic yet, no pm-AMM
// client, no swaps, no chain reads. Day 3 wires each section to the live
// market feed + burner wallet. Demo data is labeled DEMO on the page.
import type { CSSProperties } from "react";

// --- Probly palette (pixel-sampled live) ------------------------------------
const BG = "#0a0a0a";
const CARD = "#0f0f0f";
const BORDER = "#232323";
const TEXT = "#ffffff";
const MUTED = "#8291a0";
const PURPLE = "#8a52ff";
const PURPLE_LIGHT = "#ae88ff";
const GREEN_TEXT = "#4ade80";
const GREEN_TINT = "rgba(39,174,96,0.14)";
const GREEN_BORDER = "rgba(39,174,96,0.35)";
const RED_TEXT = "#f87171";
const RED_TINT = "rgba(229,72,77,0.14)";
const RED_BORDER = "rgba(229,72,77,0.35)";
const GOLD = "#f5b301";

const page: CSSProperties = {
  background: BG,
  color: TEXT,
  fontFamily: "system-ui, -apple-system, sans-serif",
  minHeight: "100vh",
};

const wrap: CSSProperties = {
  maxWidth: 1200,
  margin: "0 auto",
  padding: "0 20px 48px",
};

const header: CSSProperties = {
  position: "sticky",
  top: 0,
  zIndex: 10,
  background: BG,
  paddingTop: 14,
};

const headerRow1: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 14,
};

const logo: CSSProperties = {
  fontSize: 21,
  fontWeight: 800,
  letterSpacing: "-0.02em",
  whiteSpace: "nowrap",
};

const search: CSSProperties = {
  flex: 1,
  maxWidth: 460,
  background: CARD,
  border: `1px solid ${BORDER}`,
  borderRadius: 999,
  padding: "10px 18px",
  color: MUTED,
  fontSize: 14,
};

const promoPill: CSSProperties = {
  background: PURPLE,
  color: "#fff",
  borderRadius: 999,
  padding: "8px 14px",
  fontSize: 13,
  fontWeight: 700,
  whiteSpace: "nowrap",
};

const getStartedBtn: CSSProperties = {
  background: PURPLE,
  color: "#fff",
  border: "none",
  borderRadius: 999,
  padding: "10px 20px",
  fontSize: 14,
  fontWeight: 700,
  cursor: "not-allowed",
  whiteSpace: "nowrap",
};

const catNav: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 22,
  padding: "14px 0 12px",
  borderBottom: `1px solid ${BORDER}`,
  overflowX: "auto",
  fontSize: 14,
  fontWeight: 600,
  color: MUTED,
  whiteSpace: "nowrap",
};

const ticker: CSSProperties = {
  display: "flex",
  gap: 28,
  padding: "10px 0",
  borderBottom: `1px solid ${BORDER}`,
  fontSize: 13,
  color: MUTED,
  overflowX: "auto",
  whiteSpace: "nowrap",
};

const card: CSSProperties = {
  background: CARD,
  border: `1px solid ${BORDER}`,
  borderRadius: 18,
  padding: 20,
};

const chip: CSSProperties = {
  display: "inline-block",
  fontSize: 11,
  fontWeight: 800,
  letterSpacing: "0.05em",
  padding: "3px 8px",
  borderRadius: 999,
};

const splitBar: CSSProperties = {
  display: "flex",
  height: 6,
  borderRadius: 999,
  overflow: "hidden",
  marginTop: 10,
};

const outcomePill: CSSProperties = {
  flex: 1,
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  padding: "12px 16px",
  borderRadius: 999,
  fontSize: 14,
  fontWeight: 700,
  cursor: "not-allowed",
  border: "1px solid transparent",
};

const filterPill: CSSProperties = {
  padding: "8px 16px",
  borderRadius: 999,
  border: `1px solid ${BORDER}`,
  background: CARD,
  color: MUTED,
  fontSize: 13,
  fontWeight: 700,
  cursor: "not-allowed",
  whiteSpace: "nowrap",
};

const sectionHead: CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "baseline",
  marginTop: 36,
};

const sectionTitle: CSSProperties = {
  fontSize: 20,
  fontWeight: 800,
  margin: 0,
};

const viewAll: CSSProperties = {
  color: PURPLE_LIGHT,
  fontSize: 14,
  fontWeight: 700,
  textDecoration: "none",
};

const metaRow: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 14,
  marginTop: 14,
  fontSize: 13,
  color: MUTED,
};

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
    <div style={splitBar}>
      <div style={{ width: `${yesPct}%`, background: "#27ae60" }} />
      <div style={{ width: `${100 - yesPct}%`, background: "#e5484d" }} />
    </div>
  );
}

function MarketCard({
  time,
  question,
  yesPct,
  liq,
  comments,
  expiry,
  isNew,
  live,
}: {
  time: string;
  question: string;
  yesPct: number;
  liq: string;
  comments: number;
  expiry: string;
  isNew?: boolean;
  live?: boolean;
}) {
  return (
    <div style={card} className="fm-card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
        <h3 style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.35, margin: 0 }}>
          {question}
        </h3>
        <span style={{ fontSize: 16, color: MUTED, flexShrink: 0, cursor: "not-allowed" }}>🔖</span>
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 16 }} className="fm-pills">
        <button style={{ ...outcomePill, background: GREEN_TINT, borderColor: GREEN_BORDER, color: GREEN_TEXT }} disabled>
          <span>↗ Yes {yesPct}¢</span>
          <span style={{ background: "rgba(0,0,0,0.35)", borderRadius: 999, padding: "2px 8px", fontSize: 12 }}>{yesPct}%</span>
        </button>
        <button style={{ ...outcomePill, background: RED_TINT, borderColor: RED_BORDER, color: RED_TEXT }} disabled>
          <span>↘ No {100 - yesPct}¢</span>
          <span style={{ background: "rgba(0,0,0,0.35)", borderRadius: 999, padding: "2px 8px", fontSize: 12 }}>{100 - yesPct}%</span>
        </button>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, fontSize: 13, fontWeight: 700 }}>
        <span style={{ color: GREEN_TEXT }}>{yesPct}%</span>
        <span style={{ color: RED_TEXT }}>{100 - yesPct}%</span>
      </div>
      <SplitBar yesPct={yesPct} />
      <div style={metaRow} className="fm-meta">
        {isNew && <span style={{ ...chip, background: "rgba(138,82,255,0.16)", color: PURPLE_LIGHT }}>⚡ NEW</span>}
        {live && <span style={{ ...chip, background: "rgba(229,72,77,0.16)", color: RED_TEXT }}>● LIVE</span>}
        <span>🔥 {liq} liq.</span>
        <span>💬 {comments}</span>
        <span style={{ marginLeft: "auto" }}>🕐 {live ? time : expiry}</span>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <div style={page}>
      <style>{mobileCss}</style>
      <div style={wrap} className="fm-wrap">
        {/* ---- Header, Probly-style: 2 rows, sticky ---- */}
        <header style={header}>
          <div style={headerRow1} className="fm-header-row">
            <div style={logo}>
              <span style={{ color: PURPLE }}>(</span>FlashMarkets<span style={{ color: PURPLE }}>)</span>
            </div>
            <div style={search} className="fm-search">🔍&nbsp; Search markets…</div>
            <span style={promoPill} className="fm-promo">Solana Hackathon · Dec 1–5</span>
            <button style={getStartedBtn} className="fm-get-started" disabled>Get Started</button>
            <span style={{ fontSize: 20, color: MUTED }}>☰</span>
          </div>
          <nav style={catNav} className="fm-catnav">
            <span>🔖 Watchlist</span>
            <span style={{ color: TEXT, fontWeight: 800 }}>Trending</span>
            <span><span style={{ color: "#e5484d" }}>●</span> Live <span style={{ color: "#e5484d" }}>1</span></span>
            <span>Crypto</span>
            <span>Up or Down</span>
            <span>SOL Price</span>
            <span>Leaderboard</span>
            <span style={{ marginLeft: "auto" }}>›</span>
          </nav>
        </header>

        {/* ---- Recent trades ticker ---- */}
        <div style={ticker} className="fm-ticker">
          <span>Recent trades</span>
          <span>Bought <b style={{ color: GREEN_TEXT }}>Yes $25</b> on SOL Up or Down · 5 min — 2m ago</span>
          <span>Bought <b style={{ color: RED_TEXT }}>No $50</b> on SOL above $73.42 — 6m ago</span>
          <span>Bought <b style={{ color: GREEN_TEXT }}>Yes $10</b> on SOL above $73.60 — 11m ago</span>
        </div>

        {/* ---- Hero strip ---- */}
        <div style={{ marginTop: 22 }}>
          <h1 style={{ fontSize: 26, margin: 0, letterSpacing: "-0.02em" }} className="fm-hero-h1">
            A new 5-minute SOL market, every 5 minutes.
          </h1>
          <p style={{ color: MUTED, margin: "6px 0 0", fontSize: 15 }}>
            A new 5-minute SOL-price market every 5 minutes, created and
            resolved by machines. Built for Solana Requests for Startups —
            Perps and onchain trading.
          </p>
        </div>

        {/* ---- Featured live market + trade panel ---- */}
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 320px", gap: 16, marginTop: 20, alignItems: "start" }} className="fm-live-grid">
          <section style={card} className="fm-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div>
                <span style={{ ...chip, background: "rgba(229,72,77,0.16)", color: RED_TEXT }}>● LIVE</span>{" "}
                <span style={{ ...chip, background: "rgba(138,82,255,0.16)", color: PURPLE_LIGHT }}>⚡ NEW</span>{" "}
                <span style={{ ...chip, background: "rgba(245,179,1,0.14)", color: GOLD }}>DEMO DATA</span>
                <h2 style={{ fontSize: 21, margin: "10px 0 0", lineHeight: 1.3 }}>
                  Will SOL be above $73.42 in 5 minutes?
                </h2>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <div style={{ fontSize: 26, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>04:32</div>
                <div style={{ fontSize: 12, color: MUTED }}>left in this window</div>
              </div>
            </div>

            <div style={{ display: "flex", gap: 32, marginTop: 16, flexWrap: "wrap" }}>
              <div>
                <p style={{ fontSize: 12, color: MUTED, margin: 0 }}>Strike (price to beat)</p>
                <p style={{ fontSize: 18, fontWeight: 700, margin: "2px 0 0" }}>$73.42</p>
              </div>
              <div>
                <p style={{ fontSize: 12, color: MUTED, margin: 0 }}>SOL now</p>
                <p style={{ fontSize: 18, fontWeight: 700, margin: "2px 0 0" }}>$73.18</p>
              </div>
              <div>
                <p style={{ fontSize: 12, color: MUTED, margin: 0 }}>S−K distance</p>
                <p style={{ fontSize: 18, fontWeight: 700, margin: "2px 0 0", color: RED_TEXT }}>−$0.24</p>
              </div>
              <div>
                <p style={{ fontSize: 12, color: MUTED, margin: 0 }}>Volume</p>
                <p style={{ fontSize: 18, fontWeight: 700, margin: "2px 0 0" }}>$1,240</p>
              </div>
            </div>

            {/* Chart — real SVG line + dashed strike line. */}
            <div style={{ marginTop: 16, background: "#0a0a0a", border: `1px solid ${BORDER}`, borderRadius: 14, padding: "12px 8px 4px" }}>
              <svg viewBox="0 0 560 160" width="100%" height="160" role="img" aria-label="SOL price chart with strike line at $73.42">
                <defs>
                  <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8a52ff" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#8a52ff" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d="M0,60 L70,66 L140,58 L210,74 L280,68 L350,82 L420,76 L490,88 L560,84 L560,160 L0,160 Z" fill="url(#areaFill)" />
                <line x1="0" y1="70" x2="560" y2="70" stroke={GOLD} strokeWidth="1.5" strokeDasharray="6 5" />
                <text x="552" y="62" fill={GOLD} fontSize="11" fontWeight="700" textAnchor="end">Strike $73.42</text>
                <polyline points="0,60 70,66 140,58 210,74 280,68 350,82 420,76 490,88 560,84" fill="none" stroke={PURPLE_LIGHT} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                <circle cx="560" cy="84" r="4.5" fill={PURPLE_LIGHT} stroke="#0a0a0a" strokeWidth="2" />
                <text x="552" y="104" fill={TEXT} fontSize="12" fontWeight="700" textAnchor="end">$73.18</text>
                <text x="8" y="20" fill={MUTED} fontSize="11">$73.60</text>
                <text x="8" y="152" fill={MUTED} fontSize="11">$73.00</text>
              </svg>
            </div>

            <div style={{ display: "flex", gap: 10, marginTop: 16 }} className="fm-pills">
              <button style={{ ...outcomePill, background: GREEN_TINT, borderColor: GREEN_BORDER, color: GREEN_TEXT, padding: "14px 18px", fontSize: 15 }} disabled>
                <span>↗ Buy Yes — 46¢</span>
                <span style={{ background: "rgba(0,0,0,0.35)", borderRadius: 999, padding: "2px 8px", fontSize: 12 }}>46%</span>
              </button>
              <button style={{ ...outcomePill, background: RED_TINT, borderColor: RED_BORDER, color: RED_TEXT, padding: "14px 18px", fontSize: 15 }} disabled>
                <span>↘ Buy No — 54¢</span>
                <span style={{ background: "rgba(0,0,0,0.35)", borderRadius: 999, padding: "2px 8px", fontSize: 12 }}>54%</span>
              </button>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, fontSize: 13, fontWeight: 700 }}>
              <span style={{ color: GREEN_TEXT }}>46%</span>
              <span style={{ color: RED_TEXT }}>54%</span>
            </div>
            <SplitBar yesPct={46} />
            <p style={{ margin: "12px 0 0", fontSize: 13, color: MUTED }}>
              Payout 1 mUSDC per winning share · Tie goes to YES · Resolved by
              the keeper from the Pyth SOL price (EMA)
            </p>
          </section>

          {/* ---- Trade panel ---- */}
          <aside style={card} className="fm-card">
            <h3 style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 800 }}>Trade</h3>
            <p style={{ margin: "0 0 14px", fontSize: 13, color: MUTED }}>SOL Up or Down · 5 min · demo</p>
            <div style={{ display: "flex", background: "#0a0a0a", border: `1px solid ${BORDER}`, borderRadius: 999, padding: 4 }}>
              <button style={{ flex: 1, padding: "9px 0", borderRadius: 999, border: "none", background: GREEN_TINT, color: GREEN_TEXT, fontSize: 14, fontWeight: 700, cursor: "not-allowed" }} disabled>↗ Buy Yes</button>
              <button style={{ flex: 1, padding: "9px 0", borderRadius: 999, border: "none", background: "transparent", color: MUTED, fontSize: 14, fontWeight: 700, cursor: "not-allowed" }} disabled>↘ Buy No</button>
            </div>
            <p style={{ fontSize: 13, color: MUTED, margin: "16px 0 6px" }}>Amount (mUSDC)</p>
            <div style={{ display: "flex", alignItems: "center", gap: 8, background: "#0a0a0a", border: `1px solid ${BORDER}`, borderRadius: 999, padding: "12px 16px" }}>
              <span style={{ fontSize: 18, fontWeight: 700, flex: 1 }}>25</span>
              <span style={{ color: MUTED, fontSize: 13 }}>mUSDC</span>
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              {["10", "25", "50", "100"].map((v) => (
                <button key={v} style={{ flex: 1, padding: "8px 0", borderRadius: 999, border: `1px solid ${v === "25" ? PURPLE : BORDER}`, background: v === "25" ? "rgba(138,82,255,0.14)" : CARD, color: v === "25" ? PURPLE_LIGHT : TEXT, fontSize: 13, fontWeight: 700, cursor: "not-allowed" }} disabled>{v}</button>
              ))}
            </div>
            <div style={{ marginTop: 16, fontSize: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${BORDER}` }}>
                <span style={{ color: MUTED }}>Avg. price</span><b>46¢</b>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${BORDER}` }}>
                <span style={{ color: MUTED }}>Shares</span><b>≈ 54.3</b>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0" }}>
                <span style={{ color: MUTED }}>To win 💰</span><b style={{ color: GREEN_TEXT }}>$54.35</b>
              </div>
            </div>
            <button style={{ width: "100%", marginTop: 14, padding: "13px 0", borderRadius: 999, border: "none", background: PURPLE, color: "#fff", fontSize: 15, fontWeight: 800, cursor: "not-allowed" }} disabled>
              Trade
            </button>
            <p style={{ fontSize: 12, color: MUTED, margin: "10px 0 0", textAlign: "center" }}>
              Connect a burner wallet to trade — one tap, no signup.
            </p>
          </aside>
        </div>

        {/* ---- Hot Markets: next windows, Probly 3-col grid ---- */}
        <div style={sectionHead}>
          <h2 style={sectionTitle}>SOL Price — 5-min Markets</h2>
          <a style={viewAll} href="#markets">View All ›</a>
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 14 }} className="fm-filters">
          <button style={{ ...filterPill, background: PURPLE, borderColor: PURPLE, color: "#fff" }} disabled>Top Volume</button>
          <button style={filterPill} disabled>Top Volatility</button>
          <button style={filterPill} disabled>Ending Soon</button>
        </div>
        <p style={{ color: MUTED, fontSize: 13, margin: "10px 0 0" }}>
          A fresh market opens every 5 minutes. Demo data — real windows start when the keeper goes live.
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 16, marginTop: 12 }} id="markets" className="fm-grid-3">
          <MarketCard time="11:45" question="Will SOL be above $73.60 in 5 minutes?" yesPct={52} liq="$980" comments={8} expiry="11:45" isNew />
          <MarketCard time="11:50" question="Will SOL be above $73.85 in 5 minutes?" yesPct={38} liq="$410" comments={3} expiry="11:50" />
          <MarketCard time="11:55" question="Will SOL be above $74.10 in 5 minutes?" yesPct={61} liq="$120" comments={1} expiry="11:55" isNew />
        </div>

        {/* ---- Just settled ---- */}
        <div style={sectionHead}>
          <h2 style={sectionTitle}>Just settled</h2>
        </div>
        <div style={{ ...card, display: "flex", alignItems: "center", gap: 16, marginTop: 12 }} className="fm-settled">
          <div style={{ ...chip, background: GREEN_TINT, color: GREEN_TEXT, flexShrink: 0 }}>YES WON</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>Will SOL be above $73.42 in 5 minutes?</div>
            <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>
              Resolved $73.51 vs strike $73.42 · Pyth EMA · demo window
            </div>
          </div>
          <div style={{ textAlign: "right" }} className="fm-settled-pay">
            <div style={{ fontSize: 14, fontWeight: 700, color: GREEN_TEXT }}>1 mUSDC / share</div>
            <div style={{ fontSize: 12, color: MUTED }}>claimed via keeper</div>
          </div>
        </div>

        {/* ---- Why Trust FlashMarkets (Probly 3-card layout, our copy) ---- */}
        <div style={sectionHead}>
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
              <p style={{ fontSize: 14, color: MUTED, margin: 0, lineHeight: 1.5 }}>{desc}</p>
            </div>
          ))}
        </div>

        {/* ---- Leaderboard ---- */}
        <div style={sectionHead} id="leaderboard">
          <h2 style={sectionTitle}>Leaderboard</h2>
        </div>
        <p style={{ color: MUTED, fontSize: 14, margin: "8px 0 0" }}>
          Most wins · best streak · most volume.{" "}
          <span style={{ ...chip, background: "rgba(245,179,1,0.14)", color: GOLD }}>DEMO DATA</span>{" "}
          Real standings start when the stream goes live.
        </p>
        <div style={{ ...card, marginTop: 12 }}>
          {[
            ["1", "demo-trader-1", "14 wins", "8 streak", "$2,310 vol"],
            ["2", "demo-trader-2", "11 wins", "5 streak", "$1,870 vol"],
            ["3", "demo-trader-3", "9 wins", "6 streak", "$1,240 vol"],
          ].map(([rank, name, wins, streak, vol]) => (
            <div key={rank} style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", borderBottom: rank === "3" ? "none" : `1px solid ${BORDER}`, fontSize: 14 }}>
              <span style={{ fontWeight: 800, width: 28 }}>#{rank}</span>
              <span style={{ flex: 1, fontWeight: 600 }}>{name}</span>
              <span style={{ color: MUTED, width: 90 }}>{wins}</span>
              <span style={{ color: MUTED, width: 90 }} className="fm-lb-streak">{streak}</span>
              <span style={{ fontWeight: 700, width: 110, textAlign: "right" }}>{vol}</span>
            </div>
          ))}
        </div>

        {/* ---- Footer, Probly-style ---- */}
        <footer style={{ marginTop: 40, borderTop: `1px solid ${BORDER}`, paddingTop: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 24, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 800 }}>
                <span style={{ color: PURPLE }}>(</span>FlashMarkets<span style={{ color: PURPLE }}>)</span>
              </div>
              <p style={{ fontSize: 13, color: MUTED, margin: "6px 0 0", maxWidth: 280 }}>
                A new 5-minute SOL market, every 5 minutes. Solana devnet only · pm-AMM engine · Hackathon Dec 1–5, 2026.
              </p>
            </div>
            <div style={{ fontSize: 13, color: MUTED, lineHeight: 2 }}>
              <b style={{ color: TEXT }}>Markets</b><br />SOL Price<br />Up or Down<br />Leaderboard
            </div>
            <div style={{ fontSize: 13, color: MUTED, lineHeight: 2 }}>
              <b style={{ color: TEXT }}>Resources</b><br />How it works<br />Keeper &amp; Pyth<br />GitHub
            </div>
          </div>
          <p style={{ fontSize: 12, color: MUTED, margin: "20px 0 0" }}>
            © 2026 FlashMarkets. Trading involves risk of loss. Devnet only — play money, no real value.
          </p>
        </footer>
      </div>

      {/* Floating Quick Buy, Probly-style (decorative for now) */}
      <button
        disabled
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
          cursor: "not-allowed",
          boxShadow: "0 4px 16px rgba(138,82,255,0.5)",
        }}
        aria-label="Quick Buy"
      >
        ⚡
      </button>
    </div>
  );
}
