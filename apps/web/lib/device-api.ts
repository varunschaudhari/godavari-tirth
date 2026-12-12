import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { deviceContext, type DeviceContext } from "@gt/shared/server";
import { db } from "@/lib/db";

const KNOWN = new Set(["CounterError", "StockError", "TransferError", "ProductionError", "OrderError", "OtpError", "PaymentError"]);

/** Run a phone API handler: checks the phone's sign-in and turns our errors into JSON the app can show. */
export async function withDevice(req: Request, fn: (ctx: DeviceContext) => Promise<unknown>) {
  try {
    const auth = req.headers.get("authorization") ?? "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
    const ctx = await deviceContext(db(), token, req.headers.get("x-device-id"));
    return NextResponse.json(await fn(ctx), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

export function errorResponse(e: unknown) {
  if (e instanceof z.ZodError || (e instanceof Error && e.name === "ZodError")) return NextResponse.json({ error: (e as z.ZodError).issues.map((i) => i.message).join(" ") }, { status: 400 });
  if (e instanceof Error && e.name === "AuthError") return NextResponse.json({ error: e.message }, { status: 401 });
  if (e instanceof Error && KNOWN.has(e.name)) return NextResponse.json({ error: e.message }, { status: 409 });
  if (e instanceof SyntaxError) return NextResponse.json({ error: "Bad request." }, { status: 400 });
  console.error(e);
  return NextResponse.json({ error: "Something went wrong on the server." }, { status: 500 });
}
