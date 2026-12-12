import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { schema } from "@gt/shared/db";
import { formatMoney } from "@gt/shared/money";
import { TestPayButton } from "@/components/shop/test-pay";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Stands in for a Razorpay payment link page while the shop runs on the test provider. */
export default async function TestLinkPage({ params }: { params: Promise<{ linkId: string }> }) {
  const { linkId } = await params;
  const [row] = await db()
    .select({ amount: schema.payments.amount, status: schema.payments.status, number: schema.orders.number })
    .from(schema.payments)
    .innerJoin(schema.orders, eq(schema.orders.id, schema.payments.orderId))
    .where(and(eq(schema.payments.provider, "fake"), eq(schema.payments.providerRef, linkId)))
    .limit(1);
  if (!row) notFound();
  return (
    <section className="card stack narrow">
      <h1>Test payment link</h1>
      <p className="msg ok">Test mode: no real money is taken.</p>
      <p>
        Godavari Tirth order {row.number}: <strong>{formatMoney(row.amount, "INR")}</strong>
      </p>
      {row.status === "created" ? <TestPayButton url="/api/shop/pay/test-link" body={{ linkId }} next={`/order/${row.number}`} /> : <p>Already paid.</p>}
    </section>
  );
}
