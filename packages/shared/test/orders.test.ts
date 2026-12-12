import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { batches, campaigns, coupons, integrationJobs, orders, packs, payments, stockMovements } from "../src/db/schema";
import { createUser, type SessionUser } from "../src/server/auth";
import {
  cancelOrder,
  confirmCheckout,
  createDraftOrder,
  createShipment,
  handlePaymentWebhook,
  orderDetail,
  packOrder,
  placeShopOrder,
  quoteCart,
  recordShipmentEvent,
  sendPaymentLink,
  setTrackingNumber,
  startPayment,
  trackOrder,
} from "../src/server/orders";
import { DevOtpSender, requestOtp, verifyOtp } from "../src/server/otp";
import { FakeProvider, RazorpayProvider, hmacHex, providerFor } from "../src/server/payments";
import { SYSTEM_ACTOR } from "../src/server/seed";
import { onHand, recordMovements, systemLocations } from "../src/server/stock";
import { testDb } from "./helpers";

const address = { name: "Sunita Patil", lines: "12 Gangapur Road, near the temple", city: "Nashik", state: "Maharashtra", pin: "422013" };

describe("orders and payments", () => {
  let t: Awaited<ReturnType<typeof testDb>>;
  let owner: SessionUser;
  let packer: SessionUser;
  let agent: SessionUser;
  let sys: Awaited<ReturnType<typeof systemLocations>>;
  let kalash: string;
  let kumbh: string;
  let amrit: string;
  let corp: string;
  let batchA: string;
  let batchB: string;
  const sender = new DevOtpSender();
  const provider = new FakeProvider("test-secret");
  let phoneN = 0;

  async function otp(phone: string) {
    await requestOtp(t.db, sender, phone);
    const code = sender.sent.get(`+91${phone}`)!;
    return (await verifyOtp(t.db, phone, code)).token;
  }
  async function place(lines: { packId: string; qty: number; bathDay?: "2027-08-02"; certificateName?: string }[], extra: Record<string, unknown> = {}) {
    const phone = `98${String(++phoneN).padStart(8, "0")}`;
    const order = await placeShopOrder(t.db, { lines, phone, otpToken: await otp(phone), name: "Sunita", address, notifyWhatsapp: true, ...extra });
    return { order, phone };
  }
  async function pay(orderId: string) {
    const s = await startPayment(t.db, provider, orderId);
    const paymentId = `pay_${orderId.slice(0, 8)}`;
    return confirmCheckout(t.db, provider, { providerOrderId: s.providerOrderId, paymentId, signature: provider.sign(s.providerOrderId, paymentId) });
  }

  beforeAll(async () => {
    t = await testDb({ seed: true });
    sys = await systemLocations(t.db);
    owner = (await createUser(t.db, SYSTEM_ACTOR, { name: "Owner", email: "o@example.com", role: "owner" })).user;
    packer = (await createUser(t.db, SYSTEM_ACTOR, { name: "Packer", email: "p@example.com", role: "packer" })).user;
    agent = (await createUser(t.db, SYSTEM_ACTOR, { name: "Agent", email: "a@example.com", role: "inbox_agent" })).user;
    const bySku = async (sku: string) => (await t.db.select().from(packs).where(eq(packs.sku, sku)))[0]!.id;
    kalash = await bySku("TIRTH-KALASH-250");
    kumbh = await bySku("KUMBH-PRASAD-100");
    amrit = await bySku("AMRIT-SNAN-DAY-250");
    corp = await bySku("CORP-DIWALI-BOX");
    const [a] = await t.db.insert(batches).values({ code: "GT-261201-A", filledOn: "2026-12-01", bottlesBySizeJson: {}, qcStatus: "passed" }).returning();
    const [b] = await t.db.insert(batches).values({ code: "GT-261205-A", filledOn: "2026-12-05", bottlesBySizeJson: {}, qcStatus: "passed" }).returning();
    batchA = a!.id;
    batchB = b!.id;
    await recordMovements(t.db, [
      { itemType: "pack", itemId: kalash, batchId: batchA, to: sys.unit, qty: 2, reason: "packed", userId: null },
      { itemType: "pack", itemId: kalash, batchId: batchB, to: sys.unit, qty: 10, reason: "packed", userId: null },
      { itemType: "pack", itemId: kumbh, batchId: batchA, to: sys.unit, qty: 50, reason: "packed", userId: null },
    ]);
  });
  afterAll(() => t.close());

  it("prices a cart from the server's prices and lists what blocks checkout", async () => {
    const q = await quoteCart(t.db, { lines: [{ packId: kalash, qty: 1 }, { packId: kumbh, qty: 3 }, { packId: corp, qty: 1 }] });
    expect(q.lines.map((l) => l.unitPrice)).toEqual([24900, 1900]);
    expect(q.problems.join(" ")).toMatch(/packs of 5/);
    expect(q.problems.join(" ")).toMatch(/quote only/);
    expect(q.shipping).toBe(6000);
    const ok = await quoteCart(t.db, { lines: [{ packId: kalash, qty: 2 }, { packId: kumbh, qty: 5 }] });
    expect(ok.problems).toEqual([]);
    expect(ok.subtotal).toBe(2 * 24900 + 5 * 1900);
    expect(ok.shipping).toBe(0);
    expect(ok.total).toBe(ok.subtotal);
    expect((await quoteCart(t.db, { lines: [{ packId: kalash, qty: 13 }] })).problems).toEqual(["Only 12 of Tirth Kalash left."]);
  });

  it("asks pre-orders for a bath day and certificate name", async () => {
    const q = await quoteCart(t.db, { lines: [{ packId: amrit, qty: 1 }] }, new Date("2026-12-12T10:00:00Z"));
    expect(q.problems).toEqual(["Choose a bath day for Amrit Snan Day pre-order.", "Write the name for the Amrit Snan Day pre-order certificate."]);
    const late = await quoteCart(t.db, { lines: [{ packId: amrit, qty: 1, bathDay: "2027-08-02", certificateName: "Asha" }] }, new Date("2027-08-02T10:00:00Z"));
    expect(late.problems).toEqual(["Pre-orders for 2027-08-02 are closed."]);
  });

  it("applies a creator's link: coupon and source", async () => {
    const [c] = await t.db.insert(campaigns).values({ kind: "youtube", name: "Kumbh vlog", linkSlug: "KUMBH01", couponCode: "KUMBH10" }).returning();
    await t.db.insert(coupons).values({ code: "KUMBH10", discountPercent: 10, campaignId: c!.id });
    const q = await quoteCart(t.db, { lines: [{ packId: kalash, qty: 1 }], campaignSlug: "kumbh01" });
    expect(q.discount).toBe(2490);
    expect(q.campaign?.slug).toBe("KUMBH01");
    expect((await quoteCart(t.db, { lines: [{ packId: kalash, qty: 1 }], couponCode: "NOPE" })).problems).toEqual(["That coupon code isn't valid."]);
    const { order } = await place([{ packId: kalash, qty: 1 }], { campaignSlug: "KUMBH01" });
    expect(order.source).toBe("youtube_influencer");
    expect(order.total).toBe(24900 - 2490 + 6000);
  });

  it("needs a confirmed phone, and each confirmation places one order", async () => {
    const phone = "9811111111";
    await expect(placeShopOrder(t.db, { lines: [{ packId: kalash, qty: 1 }], phone, otpToken: "x".repeat(20), name: "Asha", address })).rejects.toThrow(/confirm your mobile/);
    await requestOtp(t.db, sender, phone);
    await expect(verifyOtp(t.db, phone, "000000" === sender.sent.get(`+91${phone}`) ? "111111" : "000000")).rejects.toThrow(/isn't right/);
    const token = (await verifyOtp(t.db, phone, sender.sent.get(`+91${phone}`)!)).token;
    await placeShopOrder(t.db, { lines: [{ packId: kalash, qty: 1 }], phone, otpToken: token, name: "Asha", address });
    await expect(placeShopOrder(t.db, { lines: [{ packId: kalash, qty: 1 }], phone, otpToken: token, name: "Asha", address })).rejects.toThrow(/again/);
    await requestOtp(t.db, sender, phone);
    await requestOtp(t.db, sender, phone);
    await expect(requestOtp(t.db, sender, phone)).rejects.toThrow(/Too many codes/);
  });

  it("goes from paid to packed (oldest batch first) to shipped to delivered, once each", async () => {
    const { order, phone } = await place([{ packId: kalash, qty: 3 }], { notifyEmail: false });
    expect(order.status).toBe("draft");
    expect(order.isTest).toBe(true);
    const paid = await pay(order.id);
    expect(paid.status).toBe("paid");
    // The same payment reported again (webhook after checkout) changes nothing.
    const [p] = await t.db.select().from(payments).where(eq(payments.orderId, order.id));
    const body = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: p!.providerPaymentId, order_id: p!.providerRef, amount: p!.amount, method: "upi" } } } });
    expect((await handlePaymentWebhook(t.db, provider, body, provider.signWebhook(body))).status).toBe("already");
    await expect(handlePaymentWebhook(t.db, provider, body, "bad")).rejects.toThrow(/signature/);

    await expect(packOrder(t.db, agent, order.id)).rejects.toThrow(/allowed/);
    const packed = await packOrder(t.db, packer, order.id);
    expect(packed.batches).toEqual(["GT-261201-A", "GT-261205-A"]);
    expect(await onHand(t.db, { itemType: "pack", itemId: kalash, locationId: sys.unit, batchId: batchA })).toBe(0);
    const detail = await orderDetail(t.db, order.id);
    expect(detail.items.map((i) => [i.batchCode, i.item.qty])).toEqual([
      ["GT-261201-A", 2],
      ["GT-261205-A", 1],
    ]);

    const ship = await createShipment(t.db, packer, order.id, { carrier: "speed_post" });
    expect((await orderDetail(t.db, order.id)).order.status).toBe("packed");
    await setTrackingNumber(t.db, packer, ship.id, "ee123456789in");
    expect((await orderDetail(t.db, order.id)).order.status).toBe("shipped");
    expect((await recordShipmentEvent(t.db, { trackingNo: "EE123456789IN", status: "in_transit", place: "Nashik HPO", at: new Date("2026-12-14T05:00:00Z") })).status).toBe("ok");
    expect((await recordShipmentEvent(t.db, { trackingNo: "EE123456789IN", status: "in_transit", place: "Nashik HPO", at: new Date("2026-12-14T05:00:00Z") })).status).toBe("duplicate");
    await recordShipmentEvent(t.db, { shipmentId: ship.id, status: "delivered", place: "Pune", at: new Date("2026-12-16T07:00:00Z") });
    // A late "in transit" never moves a delivered order back.
    await recordShipmentEvent(t.db, { shipmentId: ship.id, status: "in_transit", place: "Pune", at: new Date("2026-12-15T07:00:00Z") });
    expect((await orderDetail(t.db, order.id)).order.status).toBe("delivered");

    const jobs = await t.db.select().from(integrationJobs);
    const mine = jobs.filter((j) => (j.payloadJson as { orderId: string }).orderId === order.id).map((j) => `${j.channel}:${j.kind}`);
    expect(mine.sort()).toEqual(["whatsapp:order_delivered", "whatsapp:order_paid", "whatsapp:order_shipped"]);

    const tracked = await trackOrder(t.db, { phone: `+91 ${phone}`, number: order.number.toLowerCase() });
    expect(tracked?.status).toBe("delivered");
    expect(tracked?.timeline.map((s) => s.kind)).toEqual(["batch", "batch", "placed", "paid", "packed", "shipped", "in_transit", "delivered"]);
    expect(await trackOrder(t.db, { phone: "9999999999", number: order.number })).toBeNull();
  });

  it("keeps stock promised to paid orders out of the shop", async () => {
    const left = (await quoteCart(t.db, { lines: [{ packId: kalash, qty: 1 }] })).lines[0];
    expect(left).toBeDefined();
    const { order } = await place([{ packId: kalash, qty: 5 }]);
    await pay(order.id);
    const q = await quoteCart(t.db, { lines: [{ packId: kalash, qty: 5 }] });
    expect(q.problems[0]).toMatch(/^Only \d of Tirth Kalash left\.$/);
  });

  it("ships a pre-order only with its own bath day's water", async () => {
    const { order } = await place([{ packId: amrit, qty: 1, bathDay: "2027-08-02", certificateName: "Asha Patil" }]);
    await pay(order.id);
    expect((await t.db.select().from(integrationJobs).where(eq(integrationJobs.kind, "preorder_paid"))).length).toBe(1);
    await expect(packOrder(t.db, packer, order.id)).rejects.toThrow(/No passed batch from the 2027-08-02/);
    const [snan] = await t.db.insert(batches).values({ code: "GT-270802-A", filledOn: "2027-08-02", bottlesBySizeJson: {}, qcStatus: "passed", bathDay: "2027-08-02" }).returning();
    await recordMovements(t.db, [{ itemType: "pack", itemId: amrit, batchId: snan!.id, to: sys.unit, qty: 1, reason: "packed", userId: null }]);
    expect((await packOrder(t.db, packer, order.id)).batches).toEqual(["GT-270802-A"]);
  });

  it("refunds a paid order on cancel, owners only, and won't cancel once packed", async () => {
    const { order } = await place([{ packId: kumbh, qty: 5 }]);
    await pay(order.id);
    await expect(cancelOrder(t.db, agent, order.id, "Buyer asked", provider)).rejects.toThrow(/allowed/);
    await cancelOrder(t.db, owner, order.id, "Buyer asked", provider);
    const [p] = await t.db.select().from(payments).where(eq(payments.orderId, order.id));
    expect(p!.status).toBe("refunded");
    const second = await place([{ packId: kumbh, qty: 5 }]);
    await pay(second.order.id);
    await packOrder(t.db, packer, second.order.id);
    await expect(cancelOrder(t.db, owner, second.order.id, "Changed mind", provider)).rejects.toThrow(/return/);
    const moves = await t.db.select().from(stockMovements).where(eq(stockMovements.refId, second.order.id));
    expect(moves.reduce((s, m) => s + m.qty, 0)).toBe(5);
  });

  it("pays a chat order through a payment link and its webhook", async () => {
    const order = await createDraftOrder(t.db, agent, { source: "whatsapp", phone: "9822222222", name: "Ramesh", lines: [{ packId: kalash, qty: 1 }], address });
    expect(order.total).toBe(24900 + 6000);
    const link = await sendPaymentLink(t.db, provider, agent, order.id);
    expect(link.url).toContain("/pay/test-link/");
    const body = JSON.stringify({
      event: "payment_link.paid",
      payload: { payment_link: { entity: { id: link.linkId } }, payment: { entity: { id: "pay_link1", order_id: "order_x", amount: 99, method: "upi" } } },
    });
    expect((await handlePaymentWebhook(t.db, provider, body, provider.signWebhook(body))).status).toBe("mismatch");
    const good = body.replace('"amount":99', `"amount":${order.total}`);
    expect((await handlePaymentWebhook(t.db, provider, good, provider.signWebhook(good))).status).toBe("paid");
  });

  it("pays a fresh payment link exactly once", async () => {
    const order = await createDraftOrder(t.db, agent, { source: "instagram", phone: "9833333333", lines: [{ packId: kumbh, qty: 10 }] });
    const link = await sendPaymentLink(t.db, provider, agent, order.id);
    const body = JSON.stringify({
      event: "payment_link.paid",
      payload: { payment_link: { entity: { id: link.linkId } }, payment: { entity: { id: "pay_link2", amount: order.total, method: "upi" } } },
    });
    expect((await handlePaymentWebhook(t.db, provider, body, provider.signWebhook(body))).status).toBe("paid");
    expect((await handlePaymentWebhook(t.db, provider, body, provider.signWebhook(body))).status).toBe("already");
    expect((await t.db.select().from(orders).where(eq(orders.id, order.id)))[0]!.status).toBe("paid");
  });

  it("refuses to take payments in a mode the order wasn't made in", async () => {
    const { order } = await place([{ packId: kumbh, qty: 5 }]);
    const live = new RazorpayProvider("live", { keyId: "rzp_live_x", keySecret: "s", webhookSecret: "w" }, async () => ({ ok: true, status: 200, json: async () => ({ id: "order_1" }) }));
    await expect(startPayment(t.db, live, order.id)).rejects.toThrow(/payment mode changed/);
  });
});

describe("payment providers", () => {
  it("talks to Razorpay with the key pair and checks its signatures", async () => {
    const calls: { url: string; body?: string; auth?: string }[] = [];
    const rp = new RazorpayProvider("test", { keyId: "rzp_test_abc", keySecret: "sec", webhookSecret: "whsec" }, async (url, init) => {
      calls.push({ url, body: init.body, auth: init.headers.Authorization });
      return { ok: true, status: 200, json: async () => (url.endsWith("/payment_links") ? { id: "plink_1", short_url: "https://rzp.io/i/abc" } : { id: "order_9" }) };
    });
    expect((await rp.createOrder({ amount: 24900, currency: "INR", receipt: "GTO-261212-001" })).providerOrderId).toBe("order_9");
    expect(calls[0]!.url).toBe("https://api.razorpay.com/v1/orders");
    expect(calls[0]!.auth).toBe(`Basic ${Buffer.from("rzp_test_abc:sec").toString("base64")}`);
    expect(JSON.parse(calls[0]!.body!)).toMatchObject({ amount: 24900, currency: "INR", receipt: "GTO-261212-001" });
    const link = await rp.createPaymentLink({ amount: 100, currency: "INR", description: "x", referenceId: "GTO-1", customer: { phone: "+919800000000" } });
    expect(link.url).toBe("https://rzp.io/i/abc");
    expect(JSON.parse(calls[1]!.body!).notify).toEqual({ sms: false, email: false });
    expect(rp.verifyCheckout({ providerOrderId: "order_9", paymentId: "pay_1", signature: hmacHex("sec", "order_9|pay_1") })).toBe(true);
    expect(rp.verifyCheckout({ providerOrderId: "order_9", paymentId: "pay_2", signature: hmacHex("sec", "order_9|pay_1") })).toBe(false);
    expect(rp.verifyWebhook("{}", hmacHex("whsec", "{}"))).toBe(true);
    expect(rp.verifyWebhook("{}", null)).toBe(false);
  });

  it("picks the provider from the mode and the server's keys, never falling back to fake in live", () => {
    expect(providerFor("test", { RAZORPAY_TEST_KEY_ID: "k", RAZORPAY_TEST_KEY_SECRET: "s" }).name).toBe("razorpay");
    expect(providerFor("test", { PAYMENTS_FAKE_SECRET: "x" }).name).toBe("fake");
    expect(() => providerFor("live", { PAYMENTS_FAKE_SECRET: "x" })).toThrow(/live keys/);
    expect(() => providerFor("test", {})).toThrow(/No payment provider/);
  });
});
