import { eq } from "drizzle-orm";
import { schema } from "@gt/shared/db";
import { db } from "@/lib/db";
import { shopJson } from "@/lib/shop-api";

/** Status only, for the thank-you page to poll. No names, items or addresses. */
export async function GET(req: Request) {
  return shopJson(async () => {
    const number = new URL(req.url).searchParams.get("number")?.trim().toUpperCase() ?? "";
    if (!/^GTO-\d{6}-\d{3,}$/.test(number)) return { status: null };
    const [o] = await db().select({ status: schema.orders.status }).from(schema.orders).where(eq(schema.orders.number, number)).limit(1);
    return { status: o?.status ?? null };
  });
}
