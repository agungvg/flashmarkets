// FlashMarkets — shell placeholder (pre-hackathon scaffold, 2026-11-28).
// Target layout only, from REFERENCES-2026-11-28.md §C (Polymarket Up/Down +
// Strikepit): strike line, S-K distance, countdown, YES/NO buttons with live
// odds, past windows, leaderboard. All values are static placeholders —
// NO market logic yet: no pm-AMM client, no swaps, no chain reads.
// Day 3 wires each section to the live market feed + burner wallet.
import type { CSSProperties } from "react";

const card: CSSProperties = {
  border: "1px solid #ddd",
  borderRadius: 12,
  padding: 20,
  marginTop: 16,
};

const yesNoBtn: CSSProperties = {
  flex: 1,
  padding: "14px 10px",
  borderRadius: 10,
  border: "1px solid #ddd",
  fontSize: 16,
  fontWeight: 700,
  cursor: "not-allowed",
  background: "#f6f6f6",
};

export default function Home() {
  return (
    <main
      style={{
        maxWidth: 720,
        margin: "0 auto",
        padding: "32px 20px 48px",
        color: "#111",
        fontFamily: "system-ui, sans-serif",
      }}
    >
      <h1 style={{ fontSize: 32, marginBottom: 4 }}>FlashMarkets</h1>
      <p style={{ fontSize: 16, marginTop: 0, color: "#444" }}>
        A new 5-minute SOL-price market every 5 minutes, created and resolved
        by machines. No human in the loop.
      </p>
      <p style={{ fontSize: 13, marginTop: 0, color: "#666" }}>
        Built for Solana Requests for Startups — Perps and onchain trading.
      </p>

      {/* Live market — the screen centers on this, like Polymarket Up/Down. */}
      <section style={card}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
          }}
        >
          <h2 style={{ margin: 0, fontSize: 18 }}>
            Will SOL be above $— in 5 minutes?
          </h2>
          <span style={{ fontSize: 22, fontWeight: 700 }}>⏳ --:--</span>
        </div>
        <p style={{ margin: "12px 0 4px", color: "#666" }}>
          Strike (price to beat): <b>$—</b> · SOL now: <b>$—</b>
        </p>
        <p style={{ margin: "4px 0", fontSize: 18 }}>
          S−K distance: <b>—</b> (the number traders watch)
        </p>
        {/* Chart placeholder — Day 3 draws the live price + strike line here. */}
        <div
          style={{
            height: 120,
            marginTop: 12,
            border: "1px dashed #bbb",
            borderRadius: 8,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#888",
          }}
        >
          Live chart + strike line — starts Dec 1
        </div>
        <div style={{ display: "flex", gap: 12, marginTop: 16 }}>
          <button style={{ ...yesNoBtn, color: "#15803d" }} disabled>
            YES — —%
          </button>
          <button style={{ ...yesNoBtn, color: "#b91c1c" }} disabled>
            NO — —%
          </button>
        </div>
        <p style={{ margin: "10px 0 0", fontSize: 13, color: "#888" }}>
          Payout: 1 mUSDC per winning share · Tie goes to YES · Resolved by
          the keeper from the Pyth SOL price (EMA)
        </p>
      </section>

      {/* Just settled + past windows — reviewable, like Strikepit. */}
      <section style={card}>
        <h2 style={{ marginTop: 0, fontSize: 18 }}>Just settled</h2>
        <p style={{ color: "#666" }}>
          No settled markets yet — the stream starts Dec 1. Past windows will
          list here with their result and your P&amp;L.
        </p>
      </section>

      {/* Leaderboard. */}
      <section style={card}>
        <h2 style={{ marginTop: 0, fontSize: 18 }}>Leaderboard</h2>
        <p style={{ color: "#666" }}>
          Most wins · best streak · most volume — updates every market from
          Dec 3.
        </p>
      </section>

      <footer style={{ marginTop: 32, fontSize: 13, color: "#888" }}>
        Solana devnet only · pm-AMM engine · Hackathon Dec 1–5, 2026
      </footer>
    </main>
  );
}
