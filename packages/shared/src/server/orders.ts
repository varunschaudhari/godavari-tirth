import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { dailyNumber, istDate } from "../codes";
import { BATH_DAYS, BATH_DAY_PLACES, LANGUAGES, ORDER_SOURCES, type BathDay, type OrderSource, type OrderStatus } from "../constants";
import type { Db } from "../db";
import {
  addresses,
  batchCollections,
  batches,
  campaigns,
  collections,
  coupons,
  customers,
  integrationJobs,
  orderEvents,
  orderItems,
  orders,
  packs,
  payments,
  preorders,
  refunds,
  shipmentEvents,
  shipments,
} from "../db/schema";
import { AuthError, normalisePhone, type SessionUser } from "./auth";
import { writeAudit } from "./audit";
import { currentPrices } from "./catalogue";
import { getSetting } from "./counter";
import { requirePermission } from "./guard";
import { rowsOf } from "./home";
import type { PaymentProvider } from "./payments";
import { consumeOtpToken } from "./otp";
import { allocateFifo, onHand, recordMovements, systemLocations, withStockLock, type Conn } from "./stock";

export class OrderError extends Error {
  override name = "OrderError";
}

const SHOP_SOURCES = ["website", "youtube_influencer"] as const satisfies readonly OrderSource[];

export const cartLineSchema = z.object({
  packId: z.string().uuid(),
  qty: z.number().int().min(1).max(100),
  bathDay: z.enum(BATH_DAYS).optional(),
  certificateName: z.string().trim().min(2, "Write the name for the certificate.").max(60).optional(),
});
export type CartLine = z.input<typeof cartLineSchema>;

export const indiaAddressSchema = z.object({
  name: z.string().trim().min(2, "Write the name for delivery.").max(80),
  lines: z.string().trim().min(5, "Write the full address.").max(300),
  city: z.string().trim().min(2).max(60),
  state: z.string().trim().min(2).max(60),
  pin: z.string().trim().regex(/^[1-9]\d{5}$/, "PIN code is 6 digits."),
  phone: z.string().trim().max(20).optional(),
});

export const checkoutSchema = z.object({
  lines: z.array(cartLineSchema).min(1, "Your cart is empty.").max(20),
  phone: z.string().trim().min(10, "Write your mobile number."),
  otpToken: z.string().min(10),
  name: z.string().trim().min(2).max(80),
  email: z.union([z.literal(""), z.string().trim().email("Email looks wrong.")]).optional(),
  language: z.enum(LANGUAGES).default("mr"),
  address: indiaAddressSchema,
  notifyWhatsapp: z.boolean().default(false),
  notifyEmail: z.boolean().default(false),
  couponCode: z.string().trim().max(40).optional(),
  campaignSlug: z.string().trim().max(40).optional(),
});
export type CheckoutInput = z.input<typeof checkoutSchema>;

export type QuoteLine = {
  packId: string;
  sku: string;
  nameEn: string;
  nameMr: string;
  nameHi: string;
  imagePath: string | null;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  isPreorder: boolean;
  bathDay?: BathDay;
  certificateName?: string;
};
export type Quote = {
  lines: QuoteLine[];
  subtotal: number;
  discount: number;
  shipping: number;
  /** GST included in the prices (prices are shown with taxes). */
  taxIncluded: number;
  total: number;
  coupon: { id: string; code: string } | null;
  campaign: { id: string; slug: string } | null;
  problems: string[];
};

/** Packs the India shop sells, with today's price. */
export async function shopCatalogue(db: Db, now = new Date()) {
  const [rows, prices, packSize] = await Promise.all([
    db.select().from(packs).where(and(isNull(packs.deletedAt), eq(packs.active, true))).orderBy(asc(packs.sortOrder)),
    currentPrices(db, undefined, now),
    getSetting(db, "kumbh_prasad_online_pack_size"),
  ]);
  return rows
    .filter((p) => p.sellsOn.indiaShop)
    .map((p) => ({
      ...p,
      price: priceOf(prices, p.id),
      minQty: p.minOnlineQty > 1 ? packSize : 1,
    }));
}

function priceOf(prices: Awaited<ReturnType<typeof currentPrices>>, packId: string): number | null {
  const pick = (channel: string) => prices.find((p) => p.packId === packId && p.channel === channel && p.currency === "INR" && !p.country);
  return (pick("website") ?? pick("base"))?.price ?? null;
}

/** Units at the Nashik unit not yet promised to paid orders waiting to be packed. */
export async function availableToSell(db: Conn, packIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (packIds.length === 0) return out;
  const sys = await systemLocations(db);
  const res = await db.execute(sql`
    select oi.pack_id, coalesce(sum(oi.qty), 0)::int as qty
    from order_items oi join orders o on o.id = oi.order_id
    left join preorders po on po.order_id = o.id
    where o.status in ('paid', 'held') and o.deleted_at is null and po.id is null
      and oi.pack_id in (${sql.join(packIds.map((i) => sql`${i}::uuid`), sql`, `)})
    group by oi.pack_id`);
  const reserved = new Map(rowsOf<{ pack_id: string; qty: number }>(res).map((r) => [r.pack_id, Number(r.qty)]));
  for (const id of packIds) {
    const have = await onHand(db, { itemType: "pack", itemId: id, locationId: sys.unit });
    out.set(id, Math.max(0, have - (reserved.get(id) ?? 0)));
  }
  return out;
}

/** Prices a cart for the India shop and lists anything that stops checkout. Never trusts prices from the browser. */
export async function quoteCart(
  db: Db,
  input: { lines: CartLine[]; couponCode?: string | null; campaignSlug?: string | null },
  now = new Date(),
): Promise<Quote> {
  const lines = z.array(cartLineSchema).max(20).parse(input.lines);
  const catalogue = await shopCatalogue(db, now);
  const byId = new Map(catalogue.map((p) => [p.id, p]));
  const problems: string[] = [];
  const out: QuoteLine[] = [];
  const today = istDate(now);

  for (const l of lines) {
    const p = byId.get(l.packId);
    if (!p) {
      problems.push("One item in your cart isn't sold on the shop any more.");
      continue;
    }
    if (p.quoteOnly) {
      problems.push(`${p.nameEn} is sold by quote only; use the corporate gifting form.`);
      continue;
    }
    if (p.price === null) {
      problems.push(`${p.nameEn} has no price yet.`);
      continue;
    }
    if (l.qty < p.minQty || l.qty % p.minQty !== 0) problems.push(`${p.nameEn} is sold online in packs of ${p.minQty}.`);
    if (p.isPreorder) {
      if (!l.bathDay) problems.push(`Choose a bath day for ${p.nameEn}.`);
      else if (l.bathDay <= today) problems.push(`Pre-orders for ${l.bathDay} are closed.`);
      if (!l.certificateName) problems.push(`Write the name for the ${p.nameEn} certificate.`);
    }
    out.push({
      packId: p.id,
      sku: p.sku,
      nameEn: p.nameEn,
      nameMr: p.nameMr,
      nameHi: p.nameHi,
      imagePath: p.imagePath,
      qty: l.qty,
      unitPrice: p.price,
      lineTotal: p.price * l.qty,
      isPreorder: p.isPreorder,
      ...(p.isPreorder ? { bathDay: l.bathDay, certificateName: l.certificateName } : {}),
    });
  }

  // Stock for ready packs (pre-orders are bottled on their bath day).
  const ready = out.filter((l) => !l.isPreorder);
  const wanted = new Map<string, number>();
  for (const l of ready) wanted.set(l.packId, (wanted.get(l.packId) ?? 0) + l.qty);
  const avail = await availableToSell(db, [...wanted.keys()]);
  for (const [packId, qty] of wanted) {
    const have = avail.get(packId) ?? 0;
    if (have < qty) {
      const name = byId.get(packId)?.nameEn ?? "An item";
      problems.push(have === 0 ? `${name} is out of stock.` : `Only ${have} of ${name} left.`);
    }
  }

  const subtotal = out.reduce((s, l) => s + l.lineTotal, 0);
  const taxIncluded = out.reduce((s, l) => {
    const rate = Number(byId.get(l.packId)?.gstRate ?? 0);
    return s + (rate > 0 ? Math.round((l.lineTotal * rate) / (100 + rate)) : 0);
  }, 0);

  let campaign: Quote["campaign"] = null;
  let couponCode = input.couponCode?.trim().toUpperCase() || null;
  if (input.campaignSlug) {
    const [c] = await db.select().from(campaigns).where(eq(campaigns.linkSlug, input.campaignSlug.trim().toUpperCase())).limit(1);
    if (c) {
      campaign = { id: c.id, slug: c.linkSlug };
      couponCode ??= c.couponCode?.toUpperCase() ?? null;
    }
  }
  let coupon: Quote["coupon"] = null;
  let discount = 0;
  if (couponCode) {
    const [c] = await db.select().from(coupons).where(eq(coupons.code, couponCode)).limit(1);
    if (!c || (c.validTo && c.validTo <= now)) problems.push("That coupon code isn't valid.");
    else {
      coupon = { id: c.id, code: c.code };
      discount = c.discountPercent ? Math.round((subtotal * c.discountPercent) / 100) : Math.min(subtotal, c.discountFlat ?? 0);
      if (!campaign && c.campaignId) {
        const [camp] = await db.select().from(campaigns).where(eq(campaigns.id, c.campaignId)).limit(1);
        if (camp) campaign = { id: camp.id, slug: camp.linkSlug };
      }
    }
  }

  const ship = await getSetting(db, "india_shipping");
  const afterDiscount = subtotal - discount;
  const shipping = out.length === 0 ? 0 : afterDiscount >= ship.freeFromPaise ? 0 : ship.flatPaise;
  return { lines: out, subtotal, discount, shipping, taxIncluded, total: afterDiscount + shipping, coupon, campaign, problems };
}

async function nextOrderNumber(tx: Conn, at: Date): Promise<string> {
  const prefix = dailyNumber("GTO", at, 0).slice(0, -3);
  const res = await tx.execute(sql`select count(*)::int as n from orders where number like ${prefix + "%"}`);
  const n = Number(rowsOf<{ n: number }>(res)[0]?.n ?? 0);
  return dailyNumber("GTO", at, n + 1);
}

async function upsertCustomer(
  tx: Conn,
  c: { phone: string; name?: string | null; email?: string | null; language?: (typeof LANGUAGES)[number]; source: OrderSource; whatsappOptIn?: boolean; emailOptIn?: boolean; country?: string },
) {
  const [existing] = await tx.select().from(customers).where(eq(customers.phone, c.phone)).limit(1);
  if (existing) {
    const [u] = await tx
      .update(customers)
      .set({
        name: c.name || existing.name,
        email: c.email || existing.email,
        language: c.language ?? existing.language,
        whatsappOptIn: existing.whatsappOptIn || !!c.whatsappOptIn,
        emailOptIn: existing.emailOptIn || !!c.emailOptIn,
      })
      .where(eq(customers.id, existing.id))
      .returning();
    return u!;
  }
  const [row] = await tx
    .insert(customers)
    .values({
      phone: c.phone,
      name: c.name || null,
      email: c.email || null,
      language: c.language ?? "mr",
      source: c.source,
      country: c.country ?? "IN",
      whatsappOptIn: !!c.whatsappOptIn,
      emailOptIn: !!c.emailOptIn,
    })
    .returning();
  return row!;
}

export async function addOrderEvent(db: Conn, orderId: string, kind: string, data?: Record<string, unknown>, userId?: string | null, at = new Date()) {
  await db.insert(orderEvents).values({ orderId, kind, at, dataJson: data ?? null, userId: userId ?? null });
}

/** Buyer updates go out from the worker. One job per order and event, so nothing is sent twice. */
export async function queueOrderMessage(db: Conn, order: { id: string; notifyWhatsapp: boolean; notifyEmail: boolean }, kind: string) {
  const rows = [
    ...(order.notifyWhatsapp ? [{ channel: "whatsapp", kind, dedupeKey: order.id, payloadJson: { orderId: order.id } }] : []),
    ...(order.notifyEmail ? [{ channel: "email", kind, dedupeKey: order.id, payloadJson: { orderId: order.id } }] : []),
  ];
  if (rows.length) await db.insert(integrationJobs).values(rows).onConflictDoNothing();
}

/** A buyer places an order on the India shop. The phone must have passed the OTP check. The order waits as a draft until paid. */
export async function placeShopOrder(db: Db, raw: CheckoutInput, now = new Date()) {
  const input = checkoutSchema.parse(raw);
  const phone = normalisePhone(input.phone);
  if (!/^\+91[6-9]\d{9}$/.test(phone)) throw new OrderError("Use an Indian mobile number on the India shop.");
  const quote = await quoteCart(db, { lines: input.lines, couponCode: input.couponCode, campaignSlug: input.campaignSlug }, now);
  if (quote.problems.length) throw new OrderError(quote.problems.join(" "));
  if (quote.total <= 0) throw new OrderError("The order total must be above zero.");
  if (input.notifyEmail && !input.email) throw new OrderError("Add an email to get email updates.");

  return db.transaction(async (txRaw) => {
    const tx = txRaw as unknown as Conn;
    await consumeOtpToken(tx, phone, input.otpToken, now);
    const source: OrderSource = quote.campaign ? "youtube_influencer" : "website";
    const customer = await upsertCustomer(tx, {
      phone,
      name: input.name,
      email: input.email || null,
      language: input.language,
      source,
      whatsappOptIn: input.notifyWhatsapp,
      emailOptIn: input.notifyEmail,
    });
    const [addr] = await tx
      .insert(addresses)
      .values({
        customerId: customer.id,
        name: input.address.name,
        country: "IN",
        pinOrPostcode: input.address.pin,
        lines: input.address.lines,
        city: input.address.city,
        state: input.address.state,
        phone: input.address.phone ? normalisePhone(input.address.phone) : phone,
      })
      .returning();
    const mode = await getSetting(tx, "payment_mode");
    const number = await nextOrderNumber(tx, now);
    const [order] = await tx
      .insert(orders)
      .values({
        number,
        customerId: customer.id,
        addressId: addr!.id,
        source,
        market: "in",
        status: "draft",
        currency: "INR",
        subtotal: quote.subtotal,
        tax: quote.taxIncluded,
        shipping: quote.shipping,
        discount: quote.discount,
        total: quote.total,
        couponId: quote.coupon?.id ?? null,
        campaignId: quote.campaign?.id ?? null,
        notifyWhatsapp: input.notifyWhatsapp,
        notifyEmail: input.notifyEmail,
        isTest: mode === "test",
      })
      .returning();
    for (const l of quote.lines) {
      await tx.insert(orderItems).values({ orderId: order!.id, packId: l.packId, qty: l.qty, unitPrice: l.unitPrice });
      if (l.isPreorder && l.bathDay && l.certificateName) {
        await tx.insert(preorders).values({ orderId: order!.id, bathDay: l.bathDay, certificateName: l.certificateName });
      }
    }
    await addOrderEvent(tx, order!.id, "placed", { source, total: quote.total }, null, now);
    return order!;
  });
}

const draftOrderSchema = z.object({
  source: z.enum(ORDER_SOURCES),
  phone: z.string().trim().min(10),
  name: z.string().trim().max(80).optional(),
  email: z.union([z.literal(""), z.string().trim().email()]).optional(),
  language: z.enum(LANGUAGES).optional(),
  address: indiaAddressSchema.optional(),
  lines: z.array(z.object({ packId: z.string().uuid(), qty: z.number().int().min(1).max(1000), unitPrice: z.number().int().min(0).optional() })).min(1),
  shipping: z.number().int().min(0).optional(),
  notifyWhatsapp: z.boolean().default(true),
  notifyEmail: z.boolean().default(false),
});
export type DraftOrderInput = z.input<typeof draftOrderSchema>;

/** Staff make an order for a chat, phone, wholesale or corporate buyer; it is paid by a payment link. */
export async function createDraftOrder(db: Db, actor: SessionUser, raw: DraftOrderInput, now = new Date()) {
  requirePermission(actor, "orders:write");
  const input = draftOrderSchema.parse(raw);
  const phone = normalisePhone(input.phone);
  const prices = await currentPrices(db, undefined, now);
  const packRows = await db.select().from(packs).where(inArray(packs.id, input.lines.map((l) => l.packId)));
  const lines = input.lines.map((l) => {
    const p = packRows.find((x) => x.id === l.packId);
    if (!p) throw new OrderError("One pack in the order doesn't exist.");
    const pick = (channel: string) => prices.find((x) => x.packId === p.id && x.channel === channel && x.currency === "INR" && !x.country);
    const listPrice = (pick(input.source) ?? pick("base"))?.price;
    const unitPrice = l.unitPrice ?? listPrice;
    if (unitPrice === undefined) throw new OrderError(`${p.nameEn} has no price; type one.`);
    return { packId: p.id, qty: l.qty, unitPrice, isPreorder: p.isPreorder, nameEn: p.nameEn };
  });
  if (lines.some((l) => l.isPreorder)) throw new OrderError("Amrit Snan pre-orders are taken on the shop, where the buyer picks the bath day.");
  const subtotal = lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
  const ship = await getSetting(db, "india_shipping");
  const shipping = input.shipping ?? (subtotal >= ship.freeFromPaise ? 0 : ship.flatPaise);

  return db.transaction(async (txRaw) => {
    const tx = txRaw as unknown as Conn;
    const customer = await upsertCustomer(tx, {
      phone,
      name: input.name,
      email: input.email || null,
      language: input.language,
      source: input.source,
      whatsappOptIn: input.notifyWhatsapp,
      emailOptIn: input.notifyEmail,
    });
    let addressId: string | null = null;
    if (input.address) {
      const [a] = await tx
        .insert(addresses)
        .values({
          customerId: customer.id,
          name: input.address.name,
          country: "IN",
          pinOrPostcode: input.address.pin,
          lines: input.address.lines,
          city: input.address.city,
          state: input.address.state,
          phone: input.address.phone ? normalisePhone(input.address.phone) : phone,
        })
        .returning();
      addressId = a!.id;
    }
    const mode = await getSetting(tx, "payment_mode");
    const [order] = await tx
      .insert(orders)
      .values({
        number: await nextOrderNumber(tx, now),
        customerId: customer.id,
        addressId,
        source: input.source,
        market: "in",
        status: "draft",
        currency: "INR",
        subtotal,
        shipping,
        total: subtotal + shipping,
        notifyWhatsapp: input.notifyWhatsapp,
        notifyEmail: input.notifyEmail,
        isTest: mode === "test",
        createdBy: actor.id,
      })
      .returning();
    for (const l of lines) await tx.insert(orderItems).values({ orderId: order!.id, packId: l.packId, qty: l.qty, unitPrice: l.unitPrice });
    await addOrderEvent(tx, order!.id, "placed", { source: input.source, total: order!.total, by: actor.name }, actor.id, now);
    await writeAudit(tx, { userId: actor.id, entity: "order", entityId: order!.id, action: "order.create", after: { number: order!.number, total: order!.total } });
    return order!;
  });
}

async function loadOrder(db: Conn, orderId: string) {
  const [o] = await db.select().from(orders).where(and(eq(orders.id, orderId), isNull(orders.deletedAt))).limit(1);
  if (!o) throw new OrderError("That order doesn't exist.");
  return o;
}

/** Starts payment for a draft shop order: a provider order the checkout script pays. */
export async function startPayment(db: Db, provider: PaymentProvider, orderId: string) {
  const o = await loadOrder(db, orderId);
  if (o.status !== "draft") throw new OrderError(o.status === "cancelled" ? "This order was cancelled." : "This order is already paid.");
  if (o.isTest !== (provider.mode === "test")) throw new OrderError("The payment mode changed after this order was placed; place it again.");
  const [existing] = await db
    .select()
    .from(payments)
    .where(and(eq(payments.orderId, o.id), eq(payments.provider, provider.name), eq(payments.status, "created"), isNull(payments.linkUrl)))
    .orderBy(desc(payments.createdAt))
    .limit(1);
  if (existing?.providerRef && existing.amount === o.total) {
    return { providerOrderId: existing.providerRef, amount: o.total, currency: o.currency, publicKey: provider.publicKey, orderNumber: o.number };
  }
  const { providerOrderId } = await provider.createOrder({ amount: o.total, currency: o.currency, receipt: o.number, notes: { order: o.number } });
  await db.insert(payments).values({
    orderId: o.id,
    provider: provider.name,
    mode: provider.mode,
    amount: o.total,
    currency: o.currency,
    status: "created",
    providerRef: providerOrderId,
  });
  return { providerOrderId, amount: o.total, currency: o.currency, publicKey: provider.publicKey, orderNumber: o.number };
}

/** A payment link for a draft order (chat, phone or manual orders). */
export async function sendPaymentLink(db: Db, provider: PaymentProvider, actor: SessionUser, orderId: string, opts: { callbackUrl?: string; now?: Date } = {}) {
  requirePermission(actor, "orders:write");
  const now = opts.now ?? new Date();
  const o = await loadOrder(db, orderId);
  if (o.status !== "draft") throw new OrderError("Only unpaid orders get a payment link.");
  if (o.isTest !== (provider.mode === "test")) throw new OrderError("The payment mode changed after this order was made; make it again.");
  const [cust] = o.customerId ? await db.select().from(customers).where(eq(customers.id, o.customerId)).limit(1) : [];
  const link = await provider.createPaymentLink({
    amount: o.total,
    currency: o.currency,
    description: `Godavari Tirth order ${o.number}`,
    referenceId: o.number,
    customer: { name: cust?.name, phone: cust?.phone, email: cust?.email },
    expireBy: new Date(now.getTime() + 3 * 86_400_000),
    callbackUrl: opts.callbackUrl,
  });
  await db.insert(payments).values({
    orderId: o.id,
    provider: provider.name,
    mode: provider.mode,
    amount: o.total,
    currency: o.currency,
    status: "created",
    providerRef: link.linkId,
    linkUrl: link.url,
  });
  await addOrderEvent(db, o.id, "payment_link_sent", { url: link.url }, actor.id, now);
  return link;
}

type PaidInput = { provider: string; providerRef: string; paymentId: string; amount?: number; method?: string | null; raw?: unknown; at?: Date };

/** Marks an order paid once. Safe to call again for the same payment (webhook and checkout both report it). */
export async function markPaid(db: Db, p: PaidInput): Promise<{ status: "paid" | "already" | "unknown" | "mismatch"; orderId?: string }> {
  const at = p.at ?? new Date();
  return db.transaction(async (txRaw) => {
    const tx = txRaw as unknown as Conn;
    await tx.execute(sql`select pg_advisory_xact_lock(4712)`);
    const [pay] = await tx.select().from(payments).where(and(eq(payments.provider, p.provider), eq(payments.providerRef, p.providerRef))).limit(1);
    if (!pay) return { status: "unknown" as const };
    if (pay.status === "captured") return { status: "already" as const, orderId: pay.orderId };
    if (p.amount !== undefined && p.amount !== pay.amount) {
      await tx.update(payments).set({ status: "amount_mismatch", rawJson: p.raw ?? null }).where(eq(payments.id, pay.id));
      return { status: "mismatch" as const, orderId: pay.orderId };
    }
    await tx
      .update(payments)
      .set({ status: "captured", providerPaymentId: p.paymentId, method: p.method ?? null, paidAt: at, rawJson: p.raw ?? null })
      .where(eq(payments.id, pay.id));
    const o = await loadOrder(tx, pay.orderId);
    if (o.status === "draft") {
      await tx.update(orders).set({ status: "paid", placedAt: at }).where(eq(orders.id, o.id));
      await addOrderEvent(tx, o.id, "paid", { amount: pay.amount, method: p.method ?? null, mode: pay.mode }, null, at);
      await queueOrderMessage(tx, o, (await isPreorderOrder(tx, o.id)) ? "preorder_paid" : "order_paid");
    } else {
      // Paid twice (two links, or paid after a cancel): flag it for a refund instead of losing it.
      await addOrderEvent(tx, o.id, "paid_again", { amount: pay.amount, paymentId: p.paymentId }, null, at);
    }
    return { status: "paid" as const, orderId: o.id };
  });
}

async function isPreorderOrder(db: Conn, orderId: string) {
  const rows = await db.select({ id: preorders.id }).from(preorders).where(eq(preorders.orderId, orderId)).limit(1);
  return rows.length > 0;
}

/** After the checkout script reports success. */
export async function confirmCheckout(db: Db, provider: PaymentProvider, input: { providerOrderId: string; paymentId: string; signature: string }) {
  if (!provider.verifyCheckout(input)) throw new OrderError("We couldn't confirm that payment. If money left your account, it will be matched or refunded.");
  return markPaid(db, { provider: provider.name, providerRef: input.providerOrderId, paymentId: input.paymentId });
}

type RazorpayWebhook = {
  event?: string;
  payload?: {
    payment?: { entity?: { id: string; order_id?: string | null; amount?: number; method?: string } };
    payment_link?: { entity?: { id: string } };
  };
};

/** Razorpay webhooks (payment.captured, order.paid, payment_link.paid). Unknown events are ignored, never errors. */
export async function handlePaymentWebhook(db: Db, provider: PaymentProvider, rawBody: string, signature: string | null) {
  if (!provider.verifyWebhook(rawBody, signature)) throw new AuthError("Bad webhook signature.");
  const body = JSON.parse(rawBody) as RazorpayWebhook;
  const payment = body.payload?.payment?.entity;
  if (!payment) return { status: "ignored" as const };
  if (body.event === "payment_link.paid") {
    const linkId = body.payload?.payment_link?.entity?.id;
    if (!linkId) return { status: "ignored" as const };
    return markPaid(db, { provider: provider.name, providerRef: linkId, paymentId: payment.id, amount: payment.amount, method: payment.method, raw: body });
  }
  if ((body.event === "payment.captured" || body.event === "order.paid") && payment.order_id) {
    const r = await markPaid(db, { provider: provider.name, providerRef: payment.order_id, paymentId: payment.id, amount: payment.amount, method: payment.method, raw: body });
    // Payments made through a link also carry an order id we never saw; the payment_link.paid event covers them.
    return r.status === "unknown" ? { status: "ignored" as const } : r;
  }
  return { status: "ignored" as const };
}

/** Packs a paid order from Nashik stock, oldest batch first; pre-orders only take a passed batch from their own bath day. */
export async function packOrder(db: Db, actor: SessionUser, orderId: string, now = new Date()) {
  requirePermission(actor, "shipping:write");
  return withStockLock(db, async (tx) => {
    const o = await loadOrder(tx, orderId);
    if (o.status !== "paid") throw new OrderError(`Only paid orders can be packed; this one is ${o.status.replace(/_/g, " ")}.`);
    const sys = await systemLocations(tx);
    const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, o.id)).orderBy(asc(orderItems.createdAt));
    const packRows = await tx.select().from(packs).where(inArray(packs.id, items.map((i) => i.packId)));
    const [pre] = await tx.select().from(preorders).where(eq(preorders.orderId, o.id)).limit(1);
    const used: { packId: string; batchId: string | null; qty: number }[] = [];
    for (const it of items) {
      const p = packRows.find((x) => x.id === it.packId)!;
      let split: { batchId: string | null; qty: number }[];
      if (p.isPreorder) {
        if (!pre) throw new OrderError("This pre-order has no bath day.");
        const [b] = await tx
          .select()
          .from(batches)
          .where(and(eq(batches.bathDay, pre.bathDay), eq(batches.qcStatus, "passed"), isNull(batches.deletedAt)))
          .orderBy(asc(batches.code))
          .limit(1);
        if (!b) throw new OrderError(`No passed batch from the ${pre.bathDay} bath day yet; pre-orders ship with that day's water only.`);
        const have = await onHand(tx, { itemType: "pack", itemId: p.id, locationId: sys.unit, batchId: b.id });
        if (have < it.qty) throw new OrderError(`Only ${have} ${p.nameEn} packed from batch ${b.code}; ${it.qty} needed.`);
        split = [{ batchId: b.id, qty: it.qty }];
        await tx.update(preorders).set({ batchId: b.id }).where(eq(preorders.id, pre.id));
      } else {
        split = await allocateFifo(tx, { itemType: "pack", itemId: p.id, locationId: sys.unit, qty: it.qty, label: p.nameEn });
      }
      // One order line per batch, so each pack's batch is on record.
      const [first, ...rest] = split;
      await tx.update(orderItems).set({ qty: first!.qty, batchId: first!.batchId }).where(eq(orderItems.id, it.id));
      for (const s of rest) await tx.insert(orderItems).values({ orderId: o.id, packId: it.packId, qty: s.qty, unitPrice: it.unitPrice, batchId: s.batchId });
      for (const s of split) used.push({ packId: p.id, ...s });
    }
    await recordMovements(
      tx,
      used.map((u) => ({ itemType: "pack" as const, itemId: u.packId, batchId: u.batchId, from: sys.unit, qty: u.qty, reason: "sale", refType: "order", refId: o.id, userId: actor.id, at: now })),
    );
    await tx.update(orders).set({ status: "packed", locationId: sys.unit }).where(eq(orders.id, o.id));
    const codes = used.length
      ? (await tx.select({ id: batches.id, code: batches.code }).from(batches).where(inArray(batches.id, used.map((u) => u.batchId).filter((x): x is string => !!x)))).map((b) => b.code)
      : [];
    await addOrderEvent(tx, o.id, "packed", { batches: [...new Set(codes)] }, actor.id, now);
    return { orderId: o.id, batches: [...new Set(codes)] };
  });
}

export const SHIPMENT_STATUSES = ["in_transit", "out_for_delivery", "delivered", "returned_to_sender", "held"] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];
const FORWARD: OrderStatus[] = ["paid", "packed", "shipped", "in_transit", "out_for_delivery", "delivered"];

/** Hands a packed order to a courier. Speed Post orders may get their article number later, from the import. */
export async function createShipment(
  db: Db,
  actor: SessionUser,
  orderId: string,
  input: { carrier: "speed_post" | "shiprocket"; trackingNo?: string | null; labelUrl?: string | null; externalRef?: string | null },
  now = new Date(),
) {
  requirePermission(actor, "shipping:write");
  const o = await loadOrder(db, orderId);
  if (o.status !== "packed") throw new OrderError("Pack the order before it ships.");
  const [open] = await db.select().from(shipments).where(and(eq(shipments.orderId, o.id), sql`${shipments.status} <> 'cancelled'`)).limit(1);
  if (open) throw new OrderError("This order already has a shipment.");
  const tracking = input.trackingNo?.trim().toUpperCase() || null;
  const [s] = await db
    .insert(shipments)
    .values({ orderId: o.id, carrier: input.carrier, trackingNo: tracking, labelUrl: input.labelUrl ?? null, status: tracking ? "shipped" : "created", customsJson: input.externalRef ? { externalRef: input.externalRef } : null })
    .returning();
  if (tracking) await markShipped(db, o, s!.carrier, tracking, actor.id, now);
  return s!;
}

async function markShipped(db: Conn, o: typeof orders.$inferSelect, carrier: string, trackingNo: string, userId: string | null, at: Date) {
  await db.update(orders).set({ status: "shipped" }).where(eq(orders.id, o.id));
  await addOrderEvent(db, o.id, "shipped", { carrier, trackingNo }, userId, at);
  await queueOrderMessage(db, o, "order_shipped");
}

/** Adds the tracking number to a shipment that was booked without one (Speed Post booking file). */
export async function setTrackingNumber(db: Db, actor: SessionUser, shipmentId: string, trackingNo: string, now = new Date()) {
  requirePermission(actor, "shipping:write");
  const tn = trackingNo.trim().toUpperCase();
  if (!/^[A-Z0-9]{8,20}$/.test(tn)) throw new OrderError(`${trackingNo} doesn't look like a tracking number.`);
  const [s] = await db.select().from(shipments).where(eq(shipments.id, shipmentId)).limit(1);
  if (!s) throw new OrderError("That shipment doesn't exist.");
  if (s.trackingNo && s.trackingNo !== tn) throw new OrderError(`This shipment already has tracking number ${s.trackingNo}.`);
  if (s.trackingNo === tn) return s;
  const [u] = await db.update(shipments).set({ trackingNo: tn, status: "shipped" }).where(eq(shipments.id, s.id)).returning();
  const o = await loadOrder(db, s.orderId);
  if (o.status === "packed") await markShipped(db, o, s.carrier, tn, actor.id, now);
  return u!;
}

/** A tracking update from a courier (webhook, pull or typed in). Order status only moves forward; side paths are allowed any time. */
export async function recordShipmentEvent(
  db: Db,
  input: { shipmentId?: string; trackingNo?: string; status: ShipmentStatus; place?: string | null; at: Date; note?: string | null },
) {
  const [s] = input.shipmentId
    ? await db.select().from(shipments).where(eq(shipments.id, input.shipmentId)).limit(1)
    : await db.select().from(shipments).where(eq(shipments.trackingNo, (input.trackingNo ?? "").trim().toUpperCase())).limit(1);
  if (!s) return { status: "unknown" as const };
  const dup = await db
    .select({ id: shipmentEvents.id })
    .from(shipmentEvents)
    .where(and(eq(shipmentEvents.shipmentId, s.id), eq(shipmentEvents.status, input.status), eq(shipmentEvents.at, input.at)))
    .limit(1);
  if (dup.length) return { status: "duplicate" as const };
  await db.insert(shipmentEvents).values({ shipmentId: s.id, status: input.status, place: input.place ?? null, at: input.at });
  await db.update(shipments).set({ status: input.status }).where(eq(shipments.id, s.id));
  const o = await loadOrder(db, s.orderId);
  const from = FORWARD.indexOf(o.status);
  const to = FORWARD.indexOf(input.status as OrderStatus);
  const side = input.status === "returned_to_sender" || input.status === "held";
  if (side || (to > from && from >= FORWARD.indexOf("shipped"))) {
    await db.update(orders).set({ status: input.status }).where(eq(orders.id, o.id));
    await addOrderEvent(db, o.id, input.status, { place: input.place ?? null, carrier: s.carrier, note: input.note ?? null }, null, input.at);
    if (input.status === "delivered") await queueOrderMessage(db, o, "order_delivered");
    if (input.status === "out_for_delivery") await queueOrderMessage(db, o, "order_out_for_delivery");
  }
  return { status: "ok" as const, orderId: o.id };
}

/** Cancels an order before packing. A paid order is refunded to the original payment (owners only). */
export async function cancelOrder(db: Db, actor: SessionUser, orderId: string, reason: string, provider: PaymentProvider | null, now = new Date()) {
  requirePermission(actor, "orders:write");
  const why = reason.trim();
  if (why.length < 3) throw new OrderError("Write why the order is cancelled.");
  const o = await loadOrder(db, orderId);
  if (!["draft", "paid", "held"].includes(o.status)) throw new OrderError("Packed or shipped orders can't be cancelled; use a return instead.");
  const paid = await db.select().from(payments).where(and(eq(payments.orderId, o.id), eq(payments.status, "captured")));
  if (paid.length) {
    requirePermission(actor, "orders:refund");
    if (!provider) throw new OrderError("No payment provider is set up to refund this order.");
    for (const pay of paid) {
      if (pay.provider !== provider.name || pay.mode !== provider.mode) throw new OrderError(`This order was paid through ${pay.provider} (${pay.mode}); refund it there.`);
      const r = await provider.refund({ paymentId: pay.providerPaymentId!, amount: pay.amount, notes: { order: o.number } });
      await db.insert(refunds).values({ paymentId: pay.id, amount: pay.amount, reason: why, approvedBy: actor.id, providerRef: r.refundId, status: r.status });
      await db.update(payments).set({ status: "refunded" }).where(eq(payments.id, pay.id));
    }
  }
  await db.update(orders).set({ status: "cancelled" }).where(eq(orders.id, o.id));
  await addOrderEvent(db, o.id, "cancelled", { reason: why, refunded: paid.reduce((s, p) => s + p.amount, 0) }, actor.id, now);
  await writeAudit(db, { userId: actor.id, entity: "order", entityId: o.id, action: "order.cancel", after: { number: o.number, reason: why, refunded: paid.length > 0 } });
}

export type TimelineStep = { kind: string; at: Date; title: string; detail?: string };

const TITLES: Record<string, string> = {
  placed: "Order placed",
  payment_link_sent: "Payment link sent",
  paid: "Payment received",
  packed: "Packed in Nashik",
  shipped: "Handed to the courier",
  in_transit: "On the way",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned_to_sender: "Returned to us",
  held: "Held",
};
const HIDDEN_FROM_BUYER = new Set(["payment_link_sent", "paid_again", "note"]);

/** The order's story from the water's collection to delivery, for the Track order page and the admin. */
export async function orderTimeline(db: Conn, orderId: string, opts: { forBuyer?: boolean } = {}): Promise<TimelineStep[]> {
  const events = await db.select().from(orderEvents).where(eq(orderEvents.orderId, orderId)).orderBy(asc(orderEvents.at));
  const batchIds = (await db.select({ b: orderItems.batchId }).from(orderItems).where(eq(orderItems.orderId, orderId))).map((r) => r.b).filter((x): x is string => !!x);
  const steps: TimelineStep[] = [];
  if (batchIds.length) {
    const bs = await db.select().from(batches).where(inArray(batches.id, [...new Set(batchIds)]));
    const cols = await db
      .select({ at: collections.collectedAt, place: collections.place, bathDay: collections.bathDay, batchId: batchCollections.batchId })
      .from(batchCollections)
      .innerJoin(collections, eq(collections.id, batchCollections.collectionId))
      .where(inArray(batchCollections.batchId, bs.map((b) => b.id)));
    for (const c of cols) {
      steps.push({
        kind: "collected",
        at: c.at,
        title: "Water collected",
        detail: `${c.place}${c.bathDay ? `, Amrit Snan ${c.bathDay} (${BATH_DAY_PLACES[c.bathDay]})` : ""}`,
      });
    }
    for (const b of bs) {
      steps.push({ kind: "batch", at: b.qcDecidedAt ?? new Date(`${b.filledOn}T12:00:00+05:30`), title: "Bottled and checked", detail: `Batch ${b.code}` });
    }
  }
  for (const e of events) {
    if (opts.forBuyer && HIDDEN_FROM_BUYER.has(e.kind)) continue;
    const d = (e.dataJson ?? {}) as Record<string, unknown>;
    let detail: string | undefined;
    if (e.kind === "shipped") detail = `${d.carrier === "speed_post" ? "Speed Post" : d.carrier === "shiprocket" ? "Shiprocket" : String(d.carrier)}, tracking ${String(d.trackingNo)}`;
    else if (e.kind === "packed" && Array.isArray(d.batches) && d.batches.length) detail = `Batch ${d.batches.join(", ")}`;
    else if (typeof d.place === "string" && d.place) detail = d.place;
    else if (!opts.forBuyer && typeof d.reason === "string") detail = d.reason;
    steps.push({ kind: e.kind, at: e.at, title: TITLES[e.kind] ?? e.kind.replace(/_/g, " "), detail });
  }
  return steps.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Track order: phone and order number must match. Says nothing about orders of other numbers. */
export async function trackOrder(db: Db, input: { phone: string; number: string }) {
  const number = input.number.trim().toUpperCase();
  const phone = normalisePhone(input.phone);
  const [row] = await db
    .select({ order: orders, phone: customers.phone })
    .from(orders)
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .where(and(eq(orders.number, number), isNull(orders.deletedAt)))
    .limit(1);
  if (!row || row.phone !== phone) return null;
  const items = await db
    .select({ qty: orderItems.qty, nameEn: packs.nameEn, nameMr: packs.nameMr, nameHi: packs.nameHi })
    .from(orderItems)
    .innerJoin(packs, eq(packs.id, orderItems.packId))
    .where(eq(orderItems.orderId, row.order.id));
  const pre = await db.select().from(preorders).where(eq(preorders.orderId, row.order.id));
  return {
    number: row.order.number,
    status: row.order.status,
    total: row.order.total,
    currency: row.order.currency,
    items: mergeItems(items),
    preorders: pre.map((p) => ({ bathDay: p.bathDay, certificateName: p.certificateName })),
    timeline: await orderTimeline(db, row.order.id, { forBuyer: true }),
  };
}

function mergeItems<T extends { qty: number; nameEn: string }>(items: T[]): T[] {
  const m = new Map<string, T>();
  for (const i of items) {
    const prev = m.get(i.nameEn);
    m.set(i.nameEn, prev ? { ...prev, qty: prev.qty + i.qty } : { ...i });
  }
  return [...m.values()];
}

export async function listOrders(db: Db, f: { status?: OrderStatus | "unshipped" | "all"; source?: OrderSource; q?: string; limit?: number } = {}) {
  const where = [isNull(orders.deletedAt)];
  if (f.status === "unshipped") where.push(inArray(orders.status, ["paid", "packed", "held"]));
  else if (f.status && f.status !== "all") where.push(eq(orders.status, f.status));
  if (f.source) where.push(eq(orders.source, f.source));
  if (f.q?.trim()) {
    const q = `%${f.q.trim()}%`;
    where.push(sql`(${orders.number} ilike ${q} or ${customers.phone} ilike ${q} or ${customers.name} ilike ${q})`);
  }
  return db
    .select({ order: orders, customerName: customers.name, customerPhone: customers.phone })
    .from(orders)
    .leftJoin(customers, eq(customers.id, orders.customerId))
    .where(and(...where))
    .orderBy(desc(orders.createdAt))
    .limit(f.limit ?? 100);
}

export async function orderDetail(db: Db, id: string) {
  const o = await loadOrder(db, id);
  const [customer] = o.customerId ? await db.select().from(customers).where(eq(customers.id, o.customerId)).limit(1) : [];
  const [address] = o.addressId ? await db.select().from(addresses).where(eq(addresses.id, o.addressId)).limit(1) : [];
  const items = await db
    .select({ item: orderItems, pack: packs, batchCode: batches.code })
    .from(orderItems)
    .innerJoin(packs, eq(packs.id, orderItems.packId))
    .leftJoin(batches, eq(batches.id, orderItems.batchId))
    .where(eq(orderItems.orderId, o.id))
    .orderBy(asc(orderItems.createdAt));
  const [pays, ships, pre, timeline] = await Promise.all([
    db.select().from(payments).where(eq(payments.orderId, o.id)).orderBy(asc(payments.createdAt)),
    db.select().from(shipments).where(eq(shipments.orderId, o.id)).orderBy(asc(shipments.createdAt)),
    db.select().from(preorders).where(eq(preorders.orderId, o.id)),
    orderTimeline(db, o.id),
  ]);
  return { order: o, customer: customer ?? null, address: address ?? null, items, payments: pays, shipments: ships, preorders: pre, timeline };
}

/** Lets staff turn buyer updates on or off for one order (spec: toggle WhatsApp or email updates). */
export async function setOrderNotifications(db: Db, actor: SessionUser, orderId: string, n: { whatsapp: boolean; email: boolean }) {
  requirePermission(actor, "orders:write");
  const o = await loadOrder(db, orderId);
  await db.update(orders).set({ notifyWhatsapp: n.whatsapp, notifyEmail: n.email }).where(eq(orders.id, o.id));
  await addOrderEvent(db, o.id, "note", { text: `Updates: WhatsApp ${n.whatsapp ? "on" : "off"}, email ${n.email ? "on" : "off"}` }, actor.id);
}

export { SHOP_SOURCES };
