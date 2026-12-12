import { NextResponse } from "next/server";
import { deviceLogin } from "@gt/shared/server";
import { db } from "@/lib/db";
import { errorResponse } from "@/lib/device-api";

export async function POST(req: Request) {
  try {
    const res = await deviceLogin(db(), await req.json());
    return NextResponse.json(res, { status: res.ok ? 200 : 401, headers: { "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
