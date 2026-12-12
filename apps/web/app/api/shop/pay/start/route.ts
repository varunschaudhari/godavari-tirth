import { z } from "zod";
import { startPayment } from "@gt/shared/server";
import { db } from "@/lib/db";
import { paymentProvider } from "@/lib/shop";
import { shopJson } from "@/lib/shop-api";

/** Opens the payment again for an unpaid order (the buyer closed the payment window). */
export async function POST(req: Request) {
  return shopJson(async () => {
    const { orderId } = z.object({ orderId: z.string().uuid() }).parse(await req.json());
    const provider = await paymentProvider();
    return { provider: provider.name, mode: provider.mode, ...(await startPayment(db(), provider, orderId)) };
  });
}
