import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { counterSales, locations, orderItems, orders, packs, partners, partnerSettlements, stockMovements, users } from "../src/db/schema";
import { homeNumbers } from "../src/server/home";
import { testDb } from "./helpers";

describe("admin Home numbers", () => {
  let t: Awaited<ReturnType<typeof testDb>>;
  // 10:00 IST on 13 Dec 2026, so "yesterday" is 12 Dec IST.
  const now = new Date("2026-12-13T04:30:00Z");
  beforeAll(async () => {
    t = await testDb({ seed: true });
    const [kp] = await t.db.select().from(packs).where(eq(packs.sku, "KUMBH-PRASAD-100"));
    const [tk] = await t.db.select().from(packs).where(eq(packs.sku, "TIRTH-KALASH-250"));
    const [nsk] = await t.db.select().from(locations).where(eq(locations.code, "NSK-UNIT"));
    const [amn] = await t.db.select().from(locations).where(eq(locations.code, "AMN-COUNTER"));
    const [u] = await t.db.insert(users).values({ name: "Staff", role: "counter_staff", locationIds: [amn!.id] }).returning();

    // 500 Kumbh Prasad packed at Nashik, 100 sent to Amalner.
    await t.db.insert(stockMovements).values([
      { itemType: "pack", itemId: kp!.id, toLocationId: nsk!.id, qty: 500, reason: "packing_run" },
      { itemType: "pack", itemId: kp!.id, fromLocationId: nsk!.id, toLocationId: amn!.id, qty: 100, reason: "transfer" },
    ]);
    // Yesterday: one paid website order of 2 Tirth Kalash; one test order; one order from the day before.
    const [o1] = await t.db
      .insert(orders)
      .values({ number: "O-1", source: "website", status: "paid", total: 49800, placedAt: new Date("2026-12-12T08:00:00Z") })
      .returning();
    await t.db.insert(orderItems).values({ orderId: o1!.id, packId: tk!.id, qty: 2, unitPrice: 24900 });
    await t.db.insert(orders).values({ number: "O-2", source: "website", status: "paid", total: 99999, isTest: true, placedAt: new Date("2026-12-12T08:00:00Z") });
    await t.db.insert(orders).values({ number: "O-3", source: "whatsapp", status: "packed", total: 5100, placedAt: new Date("2026-12-11T08:00:00Z") });
    // Counter sale at 23:30 IST on 12 Dec (18:00 UTC) counts as yesterday.
    await t.db.insert(counterSales).values({
      clientUuid: crypto.randomUUID(),
      locationId: amn!.id,
      userId: u!.id,
      linesJson: [{ packId: kp!.id, qty: 3, unitPrice: 1900 }],
      paymentType: "cash",
      total: 5700,
      soldAt: new Date("2026-12-12T18:00:00Z"),
    });
    const [p] = await t.db.insert(partners).values({ type: "temple", name: "Partner temple" }).returning();
    await t.db.insert(partnerSettlements).values([
      { partnerId: p!.id, period: "2026-11", unitsSold: 10, amountDue: 10000 },
      { partnerId: p!.id, period: "2026-10", unitsSold: 10, amountDue: 9000, paidOn: "2026-11-05" },
    ]);
  });
  afterAll(() => t.close());

  it("shows yesterday by channel, Nashik stock, unshipped orders and partner dues", async () => {
    const h = await homeNumbers(t.db, now);
    expect(h.yesterday.date).toBe("2026-12-12");
    expect(h.yesterday.bySource).toEqual([
      { source: "website", amount: 49800, units: 2, orders: 1 },
      { source: "counter", amount: 5700, units: 3, orders: 1 },
    ]);
    expect(h.nashikStock.find((s) => s.sku === "KUMBH-PRASAD-100")?.qty).toBe(400);
    expect(h.unshipped.count).toBe(2); // O-1 and O-3; the test order is left out
    expect(h.partnerDues.total).toBe(10000);
  });
});
