import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "FlashMarkets — a new 5-minute SOL market every 5 minutes",
  description:
    "Prediction markets created and resolved by machines on Solana devnet. Trade YES/NO on SOL's price in one tap.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif" }}>
        {children}
      </body>
    </html>
  );
}
