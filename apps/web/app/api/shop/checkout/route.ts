import { cookies } from "next/headers";
import { placeShopOrder, startPayment } from "@gt/shared/server";
import { db } from "@/lib/db";
import { paymentProvider, REF_COOKIE } from "@/lib/shop";
import { shopJson } from "@/lib/shop-api";

/** Places the order (as unpaid) and opens a payment for it. Prices come from the server, not the browser. */
export async function POST(req: Request) {
  return shopJson(async () => {
    const input = (await req.json()) as Record<string, unknown>;
    const ref = (await cookies()).get(REF_COOKIE)?.value;
    const provider = await paymentProvider();
    const order = await placeShopOrder(db(), { ...input, campaignSlug: ref } as Parameters<typeof placeShopOrder>[1]);
    const pay = await startPayment(db(), provider, order.id);
    return { ...pay, orderId: order.id, provider: provider.name, mode: provider.mode };
  });
}
