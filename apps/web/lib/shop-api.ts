import "server-only";
import { NextResponse } from "next/server";
import { errorResponse } from "./device-api";

/** Run a shop API handler; our own errors come back as { error } the page can show. Never cached. */
export async function shopJson(fn: () => Promise<unknown>) {
  try {
    return NextResponse.json(await fn(), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
