import { NextResponse } from "next/server";

// Keeper health is reported here once the keeper is live (Day 2+).
// Scaffold response: the app is up, the keeper is not started yet.
export async function GET() {
  return NextResponse.json({
    ok: true,
    app: "flashmarkets",
    keeper: "not-started",
    network: "devnet",
  });
}
