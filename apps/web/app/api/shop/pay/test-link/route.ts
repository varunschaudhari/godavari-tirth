import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@gt/shared/db";
import { FakeProvider, handlePaymentWebhook, PaymentError } from "@gt/shared/server";
import { db } from "@/lib/db";
import { paymentProvider } from "@/lib/shop";
import { shopJson } from "@/lib/shop-api";

/** The test payment link page's "Pay" button: plays the webhook Razorpay would send. Test provider only. */
export async function POST(req: Request) {
  return shopJson(async () => {
    const { linkId } = z.object({ linkId: z.string().startsWith("fake_link_").max(100) }).parse(await req.json());
    const provider = await paymentProvider();
    if (!(provider instanceof FakeProvider)) throw new PaymentError("Test payments are off.");
    const [p] = await db().select().from(schema.payments).where(and(eq(schema.payments.provider, "fake"), eq(schema.payments.providerRef, linkId))).limit(1);
    if (!p) throw new PaymentError("That payment link doesn't exist.");
    const body = JSON.stringify({
      event: "payment_link.paid",
      payload: { payment_link: { entity: { id: linkId } }, payment: { entity: { id: `fake_pay_${randomUUID().replace(/-/g, "")}`, amount: p.amount, method: "upi" } } },
    });
    const r = await handlePaymentWebhook(db(), provider, body, provider.signWebhook(body));
    return { status: r.status };
  });
}
