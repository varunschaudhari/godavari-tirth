import { cookies } from "next/headers";
import { z } from "zod";
import { quoteCart } from "@gt/shared/server";
import { db } from "@/lib/db";
import { REF_COOKIE } from "@/lib/shop";
import { shopJson } from "@/lib/shop-api";

const body = z.object({ lines: z.array(z.unknown()).max(20), couponCode: z.string().max(40).optional() });

export async function POST(req: Request) {
  return shopJson(async () => {
    const b = body.parse(await req.json());
    const ref = (await cookies()).get(REF_COOKIE)?.value;
    return quoteCart(db(), { lines: b.lines as never, couponCode: b.couponCode, campaignSlug: ref });
  });
}
