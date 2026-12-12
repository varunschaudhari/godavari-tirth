import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SEED_PACKS } from "../src/catalogue/seed-data";
import { components, locations, packComponents, packPrices, packs, settings } from "../src/db/schema";
import { seedBase } from "../src/server/seed";
import { SETTING_DEFINITIONS } from "../src/settings";
import { testDb } from "./helpers";

describe("database seed", () => {
  let t: Awaited<ReturnType<typeof testDb>>;
  beforeAll(async () => {
    t = await testDb({ seed: true });
  });
  afterAll(() => t.close());

  it("adds the 8 launch packs with their spec prices", async () => {
    const rows = await t.db.select().from(packs).orderBy(packs.sortOrder);
    expect(rows.map((p) => p.nameEn)).toEqual([
      "Kumbh Prasad",
      "Mangal Grah Prasad",
      "Mangal Shanti Pack",
      "Tirth Kalash",
      "Amrit Snan Day pre-order",
      "Mangal Tamra Puja Kit",
      "NRI Puja Box",
      "Corporate Diwali box",
    ]);
    const base = await t.db
      .select({ sku: packs.sku, price: packPrices.price })
      .from(packPrices)
      .innerJoin(packs, eq(packs.id, packPrices.packId))
      .where(sql`${packPrices.channel} = 'base' and ${packPrices.country} is null`);
    const bySku = Object.fromEntries(base.map((r) => [r.sku, r.price]));
    expect(bySku).toEqual({
      "KUMBH-PRASAD-100": 1900,
      "MANGAL-GRAH-PRASAD-100": 5100,
      "MANGAL-SHANTI-250": 15100,
      "TIRTH-KALASH-250": 24900,
      "AMRIT-SNAN-DAY-250": 49900,
      "MANGAL-TAMRA-KIT": 99900,
      "NRI-PUJA-BOX": 99900,
      "CORP-DIWALI-BOX": 44900,
    });
  });

  it("gives every pack a bill of materials", async () => {
    const counts = await t.db
      .select({ packId: packComponents.packId, n: sql<number>`count(*)::int` })
      .from(packComponents)
      .groupBy(packComponents.packId);
    expect(counts).toHaveLength(8);
    const total = SEED_PACKS.reduce((s, p) => s + p.bom.length, 0);
    expect(counts.reduce((s, c) => s + c.n, 0)).toBe(total);
  });

  it("stores the open-question defaults as settings", async () => {
    const rows = await t.db.select().from(settings);
    expect(rows.map((r) => r.key).sort()).toEqual(Object.keys(SETTING_DEFINITIONS).sort());
    const paymentMode = rows.find((r) => r.key === "payment_mode");
    expect(paymentMode?.valueJson).toBe("test");
  });

  it("is safe to run twice", async () => {
    await seedBase(t.db);
    expect(await t.db.$count(packs)).toBe(8);
    expect(await t.db.$count(locations)).toBe(6);
    expect(await t.db.$count(components)).toBeGreaterThan(10);
    expect(await t.db.$count(packPrices)).toBe(12);
  });
});
