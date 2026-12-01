/**
 * Server-side RPC proxy: forwards JSON-RPC to OrbitFlare devnet with the
 * license key injected as x-api-key. The key lives ONLY in Vercel server-side
 * env vars — never in NEXT_PUBLIC_* vars, never in the browser.
 *
 * Falls back to the public devnet RPC when ORBITFLARE_API_KEY is not set,
 * so the app works without the premium RPC too.
 *
 * POST  { jsonrpc, method, params, id }  →  { jsonrpc, result, id }
 * GET   { jsonrpc, method, id }         →  { jsonrpc, result, id }
 * GET   /api/rpc?method=getMarket&params=["<marketPda>"]  →  { result: <decoded market account> }
 * GET   /api/rpc?method=getHermesPrice&params=["<feedId>",<endTs>]  →  { result: { price, emaPrice, publishTime } }
 */
import { NextRequest, NextResponse } from "next/server";

const ORBITFLARE_URL = "https://rpc.oredify.com";
// The key lives in Vercel env vars (set by parent after this lands).
// NEVER use NEXT_PUBLIC_* — that exposes it to the browser.
const ORBITFLARE_KEY = process.env.ORBITFLARE_API_KEY ?? "";
const PUBLIC_RPC = "https://api.devnet.solana.com";

// Pyth Hermes
const HERMES_URL = "https://hermes.pyth.network";
const PYTH_API_KEY = process.env.PYTH_API_KEY ?? ""; // Server-side only

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body || !body.jsonrpc || !body.method) {
    return NextResponse.json(
      { jsonrpc: "2.0", error: { code: -32600, message: "Invalid Request" }, id: null },
      { status: 400 },
    );
  }

  const targetUrl = ORBITFLARE_KEY ? ORBITFLARE_URL : PUBLIC_RPC;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (ORBITFLARE_KEY) {
    headers["x-api-key"] = ORBITFLARE_KEY;
  }

  try {
    const res = await fetch(targetUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      // Don't timeout too fast — some devnet calls (getProgramAccounts) take a few seconds.
      signal: AbortSignal.timeout(30_000),
    });

    const text = await res.text();
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      return new NextResponse(text, { status: 502, headers: { "Content-Type": "text/plain" } });
    }

    return NextResponse.json(data, {
      status: res.status,
      headers: {
        // Cache control: don't let CDNs cache dynamic RPC responses
        "Cache-Control": "no-store",
        // Allow the browser to read specific headers (not the API key)
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown error";
    return NextResponse.json(
      { jsonrpc: "2.0", error: { code: -32603, message: `Upstream error: ${msg}` }, id: body.id ?? null },
      { status: 502 },
    );
  }
}

// Handle GET requests for custom methods (getMarket, getHermesPrice)
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const method = searchParams.get("method");
  const paramsParam = searchParams.get("params");

  if (!method) {
    return NextResponse.json(
      { jsonrpc: "2.0", error: { code: -32600, message: "Missing method" }, id: null },
      { status: 400 },
    );
  }

  let params: unknown[] = [];
  if (paramsParam) {
    try {
      params = JSON.parse(paramsParam);
    } catch {
      return NextResponse.json(
        { jsonrpc: "2.0", error: { code: -32600, message: "Invalid params" }, id: null },
        { status: 400 },
      );
    }
  }

  // getMarket: fetch and decode a single market account
  if (method === "getMarket") {
    return handleGetMarket(params[0] as string);
  }

  // getHermesPrice: fetch historical Pyth price at endTs
  if (method === "getHermesPrice") {
    return handleGetHermesPrice(params[0] as string, params[1] as number);
  }

  // Fall through to standard JSON-RPC
  const body = { jsonrpc: "2.0", method, params, id: searchParams.get("id") ?? null };
  const targetUrl = ORBITFLARE_KEY ? ORBITFLARE_URL : PUBLIC_RPC;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (ORBITFLARE_KEY) {
    headers["x-api-key"] = ORBITFLARE_KEY;
  }

  try {
    const res = await fetch(targetUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });

    const text = await res.text();
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      return new NextResponse(text, { status: 502, headers: { "Content-Type": "text/plain" } });
    }

    return NextResponse.json(data, {
      status: res.status,
      headers: {
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown error";
    return NextResponse.json(
      { jsonrpc: "2.0", error: { code: -32603, message: `Upstream error: ${msg}` }, id: body.id },
      { status: 502 },
    );
  }
}

// Handle preflight
export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}

async function handleGetMarket(marketPda: string) {
  if (!marketPda) {
    return NextResponse.json(
      { jsonrpc: "2.0", error: { code: -32600, message: "Missing marketPda" }, id: null },
      { status: 400 },
    );
  }

  const targetUrl = ORBITFLARE_KEY ? ORBITFLARE_URL : PUBLIC_RPC;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (ORBITFLARE_KEY) {
    headers["x-api-key"] = ORBITFLARE_KEY;
  }

  try {
    // Fetch the account data
    const res = await fetch(targetUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getAccountInfo",
        params: [
          marketPda,
          { encoding: "base64", commitment: "confirmed" },
        ],
      }),
      signal: AbortSignal.timeout(15_000),
    });

    const data = await res.json();
    if (!res.ok || !data.result || !data.result.value) {
      return NextResponse.json(
        { jsonrpc: "2.0", error: { code: -32603, message: "Market not found" }, id: null },
        { status: 404 },
      );
    }

    // Decode the base64 account data
    const accountData = data.result.value.data[0];
    const buffer = Buffer.from(accountData, "base64");
    
    // Parse the market account according to the pm-AMM IDL layout:
    // Discriminator: 8 bytes
    // 1. authority: Pubkey (32 bytes)
    // 2. market_id: u64 (8 bytes)
    // 3. collateral_mint: Pubkey (32 bytes)
    // 4. yes_mint: Pubkey (32 bytes)
    // 5. no_mint: Pubkey (32 bytes)
    // 6. vault: Pubkey (32 bytes)
    // 7. start_ts: i64 (8 bytes)
    // 8. end_ts: i64 (8 bytes)
    // 9. l_zero: u128 (16 bytes)
    // 10. reserve_yes: u128 (16 bytes)
    // 11. reserve_no: u128 (16 bytes)
    // 12. last_accrual_ts: i64 (8 bytes)
    // 13. cum_yes_per_share: u128 (16 bytes)
    // 14. cum_no_per_share: u128 (16 bytes)
    // 15. total_yes_distributed: u64 (8 bytes)
    // 16. total_no_distributed: u64 (8 bytes)
    // 17. total_lp_shares: u128 (16 bytes)
    // 18. resolved: bool (1 byte)
    // 19. winning_side: u8 (1 byte)
    // 20. bump: u8 (1 byte)
    // 21. name: [u8; 64] (64 bytes)
    // 22. initial_price_bps: u16 (2 bytes)
    // 23. group: Pubkey (32 bytes)
    // 24. unclaimed_excess_yes: u64 (8 bytes)
    // 25. unclaimed_excess_no: u64 (8 bytes)
    
    const marketData = buffer.subarray(8); // Skip discriminator
    const view = new DataView(marketData.buffer, marketData.byteOffset, marketData.byteLength);
    let offset = 0;
    
    // authority (32 bytes)
    offset += 32;
    
    // market_id (u64)
    const marketId = view.getBigUint64(offset, true);
    offset += 8;
    
    // collateral_mint (32 bytes)
    offset += 32;
    
    // yes_mint (32 bytes)
    offset += 32;
    
    // no_mint (32 bytes)
    offset += 32;
    
    // vault (32 bytes)
    offset += 32;
    
    // start_ts (i64)
    const startTs = view.getBigInt64(offset, true);
    offset += 8;
    
    // end_ts (i64)
    const endTs = view.getBigInt64(offset, true);
    offset += 8;
    
    // l_zero (u128) - 16 bytes, read lower 64 bits
    const lZero = view.getBigUint64(offset, true);
    offset += 16; // skip full u128
    
    // reserve_yes (u128) - 16 bytes, read lower 64 bits
    const reserveYes = view.getBigUint64(offset, true);
    offset += 16; // skip full u128
    
    // reserve_no (u128) - 16 bytes, read lower 64 bits
    const reserveNo = view.getBigUint64(offset, true);
    offset += 16; // skip full u128
    
    // last_accrual_ts (i64)
    const lastAccrualTs = view.getBigInt64(offset, true);
    offset += 8;
    
    // cum_yes_per_share (u128) - 16 bytes, skip
    offset += 16;
    
    // cum_no_per_share (u128) - 16 bytes, skip
    offset += 16;
    
    // total_yes_distributed (u64) - skip
    offset += 8;
    
    // total_no_distributed (u64) - skip
    offset += 8;
    
    // total_lp_shares (u128) - 16 bytes, read lower 64 bits
    const totalLpShares = view.getBigUint64(offset, true);
    offset += 16; // skip full u128
    
    // resolved (bool - 1 byte)
    const resolved = view.getUint8(offset) !== 0;
    offset += 1;
    
    // winning_side (u8)
    const winningSide = view.getUint8(offset);
    offset += 1;
    
    // bump (u8)
    offset += 1;
    
    // name [u8; 64]
    const nameBytes = marketData.subarray(offset, offset + 64);
    offset += 64;
    
    // initial_price_bps (u16)
    const initialPriceBps = view.getUint16(offset, true);
    offset += 2;
    
    // group (32 bytes) - skip
    // unclaimed_excess_yes (8 bytes) - skip
    // unclaimed_excess_no (8 bytes) - skip

    return NextResponse.json({
      jsonrpc: "2.0",
      result: {
        marketId: marketId.toString(),
        endTs: Number(endTs),
        startTs: Number(startTs),
        lastAccrualTs: Number(lastAccrualTs),
        reserveYes: Number(reserveYes),
        reserveNo: Number(reserveNo),
        lZero: Number(lZero),
        initialPriceBps,
        resolved,
        winningSide,
        totalLpShares: Number(totalLpShares),
        name: new TextDecoder("utf-8", { fatal: false }).decode(nameBytes).replace(/\0/g, ""),
      },
      id: 1,
    }, {
      headers: {
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown error";
    return NextResponse.json(
      { jsonrpc: "2.0", error: { code: -32603, message: `Upstream error: ${msg}` }, id: null },
      { status: 502 },
    );
  }
}

async function handleGetHermesPrice(feedId: string, endTs: number) {
  if (!feedId || !endTs) {
    return NextResponse.json(
      { jsonrpc: "2.0", error: { code: -32600, message: "Missing feedId or endTs" }, id: null },
      { status: 400 },
    );
  }

  if (!PYTH_API_KEY) {
    return NextResponse.json(
      { jsonrpc: "2.0", error: { code: -32603, message: "PYTH_API_KEY not configured on server" }, id: null },
      { status: 500 },
    );
  }

  try {
    // Use the historical endpoint /v2/updates/price/<endTs>
    const url = `${HERMES_URL}/v2/updates/price/${endTs}?ids[]=${feedId}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${PYTH_API_KEY}` },
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      return NextResponse.json(
        { jsonrpc: "2.0", error: { code: -32603, message: `Hermes HTTP ${res.status}` }, id: null },
        { status: res.status },
      );
    }

    const data = await res.json();
    const parsed = data && data.parsed && data.parsed[0];
    if (!parsed || !parsed.price) {
      return NextResponse.json(
        { jsonrpc: "2.0", error: { code: -32603, message: "No price data in Hermes response" }, id: null },
        { status: 502 },
      );
    }

    const scale = (component: { price: string; expo: number }) => 
      Number(component.price) * 10 ** component.expo;

    const price = scale(parsed.price);
    const emaPrice = parsed.ema_price ? scale(parsed.ema_price) : null;
    const publishTime = parsed.price.publish_time;

    return NextResponse.json({
      jsonrpc: "2.0",
      result: { price, emaPrice, publishTime },
      id: 1,
    }, {
      headers: {
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown error";
    return NextResponse.json(
      { jsonrpc: "2.0", error: { code: -32603, message: `Hermes error: ${msg}` }, id: null },
      { status: 502 },
    );
  }
}
