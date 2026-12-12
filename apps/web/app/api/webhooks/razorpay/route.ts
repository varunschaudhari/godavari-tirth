import { NextResponse } from "next/server";
import { getSetting, handlePaymentWebhook, providerFor } from "@gt/shared/server";
import { db } from "@/lib/db";

/**
 * Razorpay webhooks: set this URL in the Razorpay dashboard with the events payment.captured, order.paid and
 * payment_link.paid, and the same webhook secret as RAZORPAY_TEST_WEBHOOK_SECRET (or LIVE).
 */
export async function POST(req: Request) {
  const raw = await req.text();
  try {
    const provider = providerFor(await getSetting(db(), "payment_mode"));
    const r = await handlePaymentWebhook(db(), provider, raw, req.headers.get("x-razorpay-signature"));
    return NextResponse.json({ ok: true, status: r.status });
  } catch (e) {
    if (e instanceof Error && e.name === "AuthError") return NextResponse.json({ ok: false }, { status: 401 });
    console.error("razorpay webhook", e);
    // A 500 makes Razorpay retry later, which is what we want for a database hiccup.
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
