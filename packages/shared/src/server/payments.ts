import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { Currency, PaymentMode } from "../constants";

/**
 * One payment interface for every online order (spec: Payments). Razorpay is the only real provider in v1;
 * a fake provider lets the shop be tried end to end before a Razorpay account exists. Amounts are in paise (or cents).
 */
export interface PaymentProvider {
  readonly name: string;
  readonly mode: PaymentMode;
  /** Public key for the checkout script (never the secret). Null for the fake provider. */
  readonly publicKey: string | null;
  createOrder(input: { amount: number; currency: Currency; receipt: string; notes?: Record<string, string> }): Promise<{ providerOrderId: string }>;
  createPaymentLink(input: {
    amount: number;
    currency: Currency;
    description: string;
    referenceId: string;
    customer: { name?: string | null; phone?: string | null; email?: string | null };
    expireBy?: Date;
    callbackUrl?: string;
  }): Promise<{ linkId: string; url: string }>;
  /** Checks the signature the checkout hands back after a payment. */
  verifyCheckout(input: { providerOrderId: string; paymentId: string; signature: string }): boolean;
  /** Checks a webhook's signature over its raw body. */
  verifyWebhook(rawBody: string, signature: string | null): boolean;
  refund(input: { paymentId: string; amount: number; notes?: Record<string, string> }): Promise<{ refundId: string; status: string }>;
}

export class PaymentError extends Error {
  override name = "PaymentError";
}

export function hmacHex(secret: string, data: string): string {
  return createHmac("sha256", secret).update(data).digest("hex");
}

export function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

/** Razorpay over its REST API (https://razorpay.com/docs/api/). Keys come from the server's environment. */
export class RazorpayProvider implements PaymentProvider {
  readonly name = "razorpay";
  readonly publicKey: string;
  constructor(
    readonly mode: PaymentMode,
    private readonly keys: { keyId: string; keySecret: string; webhookSecret: string },
    private readonly fetchFn: FetchLike = fetch as unknown as FetchLike,
    private readonly base = "https://api.razorpay.com/v1",
  ) {
    this.publicKey = keys.keyId;
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const auth = Buffer.from(`${this.keys.keyId}:${this.keys.keySecret}`).toString("base64");
    const res = await this.fetchFn(`${this.base}${path}`, {
      method,
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: { description?: string } };
    if (!res.ok) throw new PaymentError(`Razorpay said no (${res.status}): ${data.error?.description ?? "unknown error"}`);
    return data;
  }

  async createOrder(input: { amount: number; currency: Currency; receipt: string; notes?: Record<string, string> }) {
    const r = await this.call<{ id: string }>("POST", "/orders", {
      amount: input.amount,
      currency: input.currency,
      receipt: input.receipt.slice(0, 40),
      notes: input.notes ?? {},
    });
    return { providerOrderId: r.id };
  }

  async createPaymentLink(input: Parameters<PaymentProvider["createPaymentLink"]>[0]) {
    const r = await this.call<{ id: string; short_url: string }>("POST", "/payment_links", {
      amount: input.amount,
      currency: input.currency,
      description: input.description.slice(0, 2048),
      reference_id: input.referenceId.slice(0, 40),
      customer: {
        ...(input.customer.name ? { name: input.customer.name } : {}),
        ...(input.customer.phone ? { contact: input.customer.phone } : {}),
        ...(input.customer.email ? { email: input.customer.email } : {}),
      },
      // We send the link ourselves in the chat; Razorpay doesn't message the buyer.
      notify: { sms: false, email: false },
      reminder_enable: false,
      ...(input.expireBy ? { expire_by: Math.floor(input.expireBy.getTime() / 1000) } : {}),
      ...(input.callbackUrl ? { callback_url: input.callbackUrl, callback_method: "get" } : {}),
    });
    return { linkId: r.id, url: r.short_url };
  }

  verifyCheckout(input: { providerOrderId: string; paymentId: string; signature: string }) {
    return safeEqualHex(hmacHex(this.keys.keySecret, `${input.providerOrderId}|${input.paymentId}`), input.signature);
  }

  verifyWebhook(rawBody: string, signature: string | null) {
    if (!signature || !this.keys.webhookSecret) return false;
    return safeEqualHex(hmacHex(this.keys.webhookSecret, rawBody), signature);
  }

  async refund(input: { paymentId: string; amount: number; notes?: Record<string, string> }) {
    const r = await this.call<{ id: string; status: string }>("POST", `/payments/${encodeURIComponent(input.paymentId)}/refund`, {
      amount: input.amount,
      notes: input.notes ?? {},
    });
    return { refundId: r.id, status: r.status };
  }
}

/**
 * A stand-in for Razorpay so the whole shop can be tried before the firm has an account. Test mode only.
 * Its "checkout" is a page on our own site that signs the payment with a secret only the server knows.
 */
export class FakeProvider implements PaymentProvider {
  readonly name = "fake";
  readonly mode = "test" as const;
  readonly publicKey = null;
  constructor(
    private readonly secret: string,
    private readonly siteUrl = "",
  ) {
    if (!secret) throw new PaymentError("The test payment provider needs a secret.");
  }
  async createOrder() {
    return { providerOrderId: `fake_order_${randomUUID().replace(/-/g, "")}` };
  }
  async createPaymentLink(input: Parameters<PaymentProvider["createPaymentLink"]>[0]) {
    const linkId = `fake_link_${randomUUID().replace(/-/g, "")}`;
    return { linkId, url: `${this.siteUrl}/pay/test-link/${linkId}?ref=${encodeURIComponent(input.referenceId)}` };
  }
  /** What the fake checkout page signs; mirrors Razorpay's order_id|payment_id signature. */
  sign(providerOrderId: string, paymentId: string) {
    return hmacHex(this.secret, `${providerOrderId}|${paymentId}`);
  }
  verifyCheckout(input: { providerOrderId: string; paymentId: string; signature: string }) {
    return safeEqualHex(this.sign(input.providerOrderId, input.paymentId), input.signature);
  }
  signWebhook(rawBody: string) {
    return hmacHex(this.secret, rawBody);
  }
  verifyWebhook(rawBody: string, signature: string | null) {
    return !!signature && safeEqualHex(this.signWebhook(rawBody), signature);
  }
  async refund(input: { paymentId: string; amount: number }) {
    return { refundId: `fake_refund_${input.paymentId.slice(-8)}_${input.amount}`, status: "processed" };
  }
}

/** Environment names for the keys. Values live only in the server's .env, never in the repo. */
export const PAYMENT_ENV = {
  test: { keyId: "RAZORPAY_TEST_KEY_ID", keySecret: "RAZORPAY_TEST_KEY_SECRET", webhookSecret: "RAZORPAY_TEST_WEBHOOK_SECRET" },
  live: { keyId: "RAZORPAY_LIVE_KEY_ID", keySecret: "RAZORPAY_LIVE_KEY_SECRET", webhookSecret: "RAZORPAY_LIVE_WEBHOOK_SECRET" },
  fakeSecret: "PAYMENTS_FAKE_SECRET",
} as const;

/**
 * The provider for the mode in Settings. Live needs live keys. Test uses Razorpay test keys when they're set,
 * otherwise the fake provider if PAYMENTS_FAKE_SECRET is set. Anything else is an error, never a silent fallback.
 */
export function providerFor(mode: PaymentMode, env: Record<string, string | undefined> = process.env, siteUrl = ""): PaymentProvider {
  const names = PAYMENT_ENV[mode];
  const keyId = env[names.keyId];
  const keySecret = env[names.keySecret];
  if (keyId && keySecret) return new RazorpayProvider(mode, { keyId, keySecret, webhookSecret: env[names.webhookSecret] ?? "" });
  if (mode === "live") throw new PaymentError("Live payments are on, but the Razorpay live keys aren't set on the server.");
  const fake = env[PAYMENT_ENV.fakeSecret];
  if (fake) return new FakeProvider(fake, siteUrl);
  throw new PaymentError("No payment provider is set up: add Razorpay test keys, or PAYMENTS_FAKE_SECRET to try the shop.");
}
