import { z } from "zod";
import { confirmCheckout } from "@gt/shared/server";
import { db } from "@/lib/db";
import { paymentProvider } from "@/lib/shop";
import { shopJson } from "@/lib/shop-api";

/** Razorpay Checkout's success handler posts here; the signature proves it came from Razorpay. */
export async function POST(req: Request) {
  return shopJson(async () => {
    const b = z
      .object({ razorpay_order_id: z.string().max(100), razorpay_payment_id: z.string().max(100), razorpay_signature: z.string().max(200) })
      .parse(await req.json());
    const r = await confirmCheckout(db(), await paymentProvider(), { providerOrderId: b.razorpay_order_id, paymentId: b.razorpay_payment_id, signature: b.razorpay_signature });
    return { status: r.status };
  });
}
