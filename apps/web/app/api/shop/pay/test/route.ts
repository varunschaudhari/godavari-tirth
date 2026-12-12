import { randomUUID } from "node:crypto";
import { z } from "zod";
import { confirmCheckout, FakeProvider, PaymentError } from "@gt/shared/server";
import { db } from "@/lib/db";
import { paymentProvider } from "@/lib/shop";
import { shopJson } from "@/lib/shop-api";

/** The test payment page's "Pay" button. Only works while the fake test provider is the one in use. */
export async function POST(req: Request) {
  return shopJson(async () => {
    const { providerOrderId } = z.object({ providerOrderId: z.string().startsWith("fake_order_").max(100) }).parse(await req.json());
    const provider = await paymentProvider();
    if (!(provider instanceof FakeProvider)) throw new PaymentError("Test payments are off.");
    const paymentId = `fake_pay_${randomUUID().replace(/-/g, "")}`;
    const r = await confirmCheckout(db(), provider, { providerOrderId, paymentId, signature: provider.sign(providerOrderId, paymentId) });
    return { status: r.status };
  });
}
