import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { saleTotal } from "../src/contracts/device";
import { batches, counterSessions, locations, packs } from "../src/db/schema";
import { createUser, type SessionUser } from "../src/server/auth";
import {
  deviceBootstrap,
  deviceContext,
  deviceLogin,
  deviceReceiveTransfer,
  liveCounters,
  listDayCloses,
  revokeDevice,
  reviewDayClose,
  syncDevice,
} from "../src/server/counter";
import { createTransfer, dispatchTransfer } from "../src/server/inventory";
import { SYSTEM_ACTOR } from "../src/server/seed";
import { onHand, recordMovements, systemLocations } from "../src/server/stock";
import { testDb } from "./helpers";

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("counter app", () => {
  let t: Awaited<ReturnType<typeof testDb>>;
  let owner: SessionUser;
  let staffPin: string;
  let amalner: string;
  let kumbh: { id: string; price: number };
  let batchId: string;
  let sys: Awaited<ReturnType<typeof systemLocations>>;
  let token: string;
  let deviceId: string;

  beforeAll(async () => {
    t = await testDb({ seed: true });
    sys = await systemLocations(t.db);
    amalner = (await t.db.select().from(locations).where(eq(locations.code, "AMN-COUNTER")))[0]!.id;
    owner = (await createUser(t.db, SYSTEM_ACTOR, { name: "Owner", email: "o@example.com", role: "owner" })).user;
    staffPin = (await createUser(t.db, SYSTEM_ACTOR, { name: "Counter 1", phone: "9000000011", role: "counter_staff", locationIds: [amalner] })).pin;
    const k = (await t.db.select().from(packs).where(eq(packs.sku, "KUMBH-PRASAD-100")))[0]!;
    kumbh = { id: k.id, price: 0 };
    const [b] = await t.db.insert(batches).values({ code: "GT-261201-A", filledOn: "2026-12-01", bottlesBySizeJson: {}, qcStatus: "passed" }).returning();
    batchId = b!.id;
    await recordMovements(t.db, [{ itemType: "pack", itemId: k.id, batchId, to: amalner, qty: 10, reason: "transfer_in", userId: null }]);
    await recordMovements(t.db, [{ itemType: "pack", itemId: k.id, batchId, to: sys.unit, qty: 100, reason: "packed", userId: null }]);
  });
  afterAll(() => t.close());

  it("signs staff in with phone and PIN and registers the phone to their counter", async () => {
    expect((await deviceLogin(t.db, { phone: "9000000011", pin: staffPin === "0000" ? "1111" : "0000" })).ok).toBe(false);
    const first = await deviceLogin(t.db, { phone: "+91 90000 00011", pin: staffPin, model: "Redmi 12" });
    if (!first.ok) throw new Error(first.message);
    expect(first.location.code).toBe("AMN-COUNTER");
    expect(first.user.canSell).toBe(true);
    const again = await deviceLogin(t.db, { phone: "9000000011", pin: staffPin, deviceId: first.deviceId });
    if (!again.ok) throw new Error(again.message);
    expect(again.deviceId).toBe(first.deviceId);
    token = again.token;
    deviceId = again.deviceId;
  });

  it("refuses web-only logins on the phone", async () => {
    const { pin } = await createUser(t.db, SYSTEM_ACTOR, { name: "Packer", phone: "9000000012", role: "packer" });
    const r = await deviceLogin(t.db, { phone: "9000000012", pin });
    expect(r.ok === false && r.reason).toBe("wrong_app");
  });

  it("gives the phone its packs, counter prices and stock", async () => {
    const ctx = await deviceContext(t.db, token, deviceId);
    const boot = await deviceBootstrap(t.db, ctx);
    const k = boot.packs.find((p) => p.id === kumbh.id)!;
    expect(k.stock).toBe(10);
    expect(k.price).toBeGreaterThan(0);
    kumbh.price = k.price;
    expect(boot.packs.every((p) => p.price > 0)).toBe(true);
    expect(boot.openSession).toBeNull();
    expect(boot.bill.businessName).toBe("Godavari Tirth");
  });

  it("stores each event once, even when the phone sends the queue twice", async () => {
    const ctx = await deviceContext(t.db, token, deviceId);
    const sale1 = { kind: "sale" as const, clientUuid: u(2), sessionClientUuid: u(1), soldAt: new Date(), lines: [{ packId: kumbh.id, qty: 3, unitPrice: kumbh.price }], paymentType: "cash" as const, total: 3 * kumbh.price };
    const sale2 = { ...sale1, clientUuid: u(3), lines: [{ packId: kumbh.id, qty: 2, unitPrice: kumbh.price }], total: 2 * kumbh.price, paymentType: "upi" as const };
    const events = [
      { kind: "open" as const, clientUuid: u(1), openedAt: new Date(Date.now() - 3600_000), openingCash: 50000, openingStock: [{ packId: kumbh.id, counted: 10 }] },
      sale1,
      sale2,
    ];
    const r1 = await syncDevice(t.db, ctx, { queuedCount: 3, events });
    expect(r1.results.map((r) => r.status)).toEqual(["ok", "ok", "ok"]);
    const r2 = await syncDevice(t.db, ctx, { queuedCount: 3, events });
    expect(r2.results.map((r) => r.status)).toEqual(["duplicate", "duplicate", "duplicate"]);
    expect(await onHand(t.db, { itemType: "pack", itemId: kumbh.id, locationId: amalner })).toBe(5);
    expect(r2.stock.find((s) => s.packId === kumbh.id)!.qty).toBe(5);

    const bad = await syncDevice(t.db, ctx, { queuedCount: 1, events: [{ ...sale1, clientUuid: u(4), total: 1 }] });
    expect(bad.results[0]).toMatchObject({ status: "error", message: expect.stringMatching(/total/) });
    expect(saleTotal(sale1.lines)).toBe(sale1.total);
  });

  it("keeps a sale made offline even when stock shows too little", async () => {
    const ctx = await deviceContext(t.db, token, deviceId);
    await syncDevice(t.db, ctx, {
      queuedCount: 1,
      events: [{ kind: "sale", clientUuid: u(5), sessionClientUuid: u(1), soldAt: new Date(), lines: [{ packId: kumbh.id, qty: 7, unitPrice: kumbh.price }], paymentType: "cash", total: 7 * kumbh.price }],
    });
    expect(await onHand(t.db, { itemType: "pack", itemId: kumbh.id, locationId: amalner })).toBe(-2);
  });

  it("closes the day with expected cash and stock, and the owner's approval books the count", async () => {
    const ctx = await deviceContext(t.db, token, deviceId);
    // The transfer that was on its way arrives through the phone.
    const tr = await createTransfer(t.db, owner, { fromLocationId: sys.unit, toLocationId: amalner, lines: [{ itemType: "pack", itemId: kumbh.id, qty: 20 }] });
    await dispatchTransfer(t.db, owner, tr.id);
    await deviceReceiveTransfer(t.db, ctx, tr.id, { lines: [{ receivedQty: 20, damagedQty: 0 }] });
    expect(await onHand(t.db, { itemType: "pack", itemId: kumbh.id, locationId: amalner })).toBe(18);

    const cashSales = 10 * kumbh.price;
    const r = await syncDevice(t.db, ctx, {
      queuedCount: 1,
      events: [{ kind: "close", clientUuid: u(1), closedAt: new Date(), cashCounted: 50000 + cashSales - 1000, upiTotal: 2 * kumbh.price, closingStock: [{ packId: kumbh.id, counted: 17 }] }],
    });
    expect(r.results[0]!.status).toBe("ok");
    const [s] = await t.db.select().from(counterSessions).where(eq(counterSessions.clientUuid, u(1)));
    expect(s!.variance).toBe(-1000);
    expect(s!.reviewStatus).toBe("to_review");
    const closes = await listDayCloses(t.db, { status: "to_review" });
    expect(closes[0]!.closing!.packs).toEqual([{ packId: kumbh.id, expected: 18, counted: 17 }]);

    await expect(reviewDayClose(t.db, ctx.user, s!.id, "approve")).rejects.toThrow(/isn't allowed/);
    await reviewDayClose(t.db, owner, s!.id, "approve", "One bottle broke at the counter");
    expect(await onHand(t.db, { itemType: "pack", itemId: kumbh.id, locationId: amalner })).toBe(17);

    const live = await liveCounters(t.db);
    const amn = live.find((l) => l.id === amalner)!;
    expect(amn.bills).toBe(3);
    expect(amn.cash).toBe(cashSales);
    expect(amn.devices[0]!.model).toBe("Redmi 12");
  });

  it("lets a second phone at the same counter join the day it opened offline", async () => {
    const pin2 = (await createUser(t.db, SYSTEM_ACTOR, { name: "Counter 2", phone: "9000000031", role: "counter_staff", locationIds: [amalner] })).pin;
    const b = await deviceLogin(t.db, { phone: "9000000031", pin: pin2, model: "Lava" });
    if (!b.ok) throw new Error(b.message);
    const ctxA = await deviceContext(t.db, token, deviceId);
    const ctxB = await deviceContext(t.db, b.token, b.deviceId);
    const open = (id: string) => ({ kind: "open" as const, clientUuid: id, openedAt: new Date(Date.now() - 60_000), openingCash: 10000, openingStock: [] });
    expect((await syncDevice(t.db, ctxA, { queuedCount: 1, events: [open(u(30))] })).results[0]!.status).toBe("ok");
    const rb = await syncDevice(t.db, ctxB, {
      queuedCount: 2,
      events: [open(u(31)), { kind: "sale", clientUuid: u(32), sessionClientUuid: u(31), soldAt: new Date(), lines: [{ packId: kumbh.id, qty: 1, unitPrice: kumbh.price }], paymentType: "cash", total: kumbh.price }],
    });
    expect(rb.results.map((r) => r.status)).toEqual(["duplicate", "ok"]);
    expect((await deviceBootstrap(t.db, ctxB)).openSession!.clientUuid).toBe(u(30));
    const close = await syncDevice(t.db, ctxB, { queuedCount: 1, events: [{ kind: "close", clientUuid: u(31), closedAt: new Date(), cashCounted: 10000 + kumbh.price, upiTotal: 0, closingStock: [] }] });
    expect(close.results[0]!.status).toBe("ok");
    const [s] = await t.db.select().from(counterSessions).where(eq(counterSessions.clientUuid, u(30)));
    expect(s!.closedAt).not.toBeNull();
    expect(s!.variance).toBe(0);
  });

  it("stops a phone the owner switches off", async () => {
    await revokeDevice(t.db, owner, deviceId);
    await expect(deviceContext(t.db, token, deviceId)).rejects.toThrow(/sign in again|switched off/);
    const r = await deviceLogin(t.db, { phone: "9000000011", pin: staffPin, deviceId });
    expect(r.ok === false && r.reason).toBe("device_revoked");
  });
});
