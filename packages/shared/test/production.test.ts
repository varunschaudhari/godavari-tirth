import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { QC_CHECKS } from "../src/constants";
import { components, packs } from "../src/db/schema";
import { createUser, type SessionUser } from "../src/server/auth";
import { receiveComponent } from "../src/server/catalogue";
import {
  batchDetail,
  batchesReadyToPack,
  createBatch,
  decideBatch,
  listBatches,
  listCollections,
  recordCollection,
  recordPackingRun,
  recordQcCheck,
  reviewCollection,
} from "../src/server/production";
import { SYSTEM_ACTOR } from "../src/server/seed";
import { onHand, systemLocations } from "../src/server/stock";
import { testDb } from "./helpers";

describe("water to pack", () => {
  let t: Awaited<ReturnType<typeof testDb>>;
  let ops: SessionUser;
  let crew: SessionUser;
  const comp: Record<string, string> = {};
  let kumbh: string;
  let amritSnan: string;
  let sys: Awaited<ReturnType<typeof systemLocations>>;

  beforeAll(async () => {
    t = await testDb({ seed: true });
    sys = await systemLocations(t.db);
    ops = (await createUser(t.db, SYSTEM_ACTOR, { name: "Ops", email: "ops@example.com", role: "ops_manager" })).user;
    crew = (await createUser(t.db, SYSTEM_ACTOR, { name: "Crew", phone: "9000000001", role: "crew_lead", locationIds: [sys.unit] })).user;
    for (const c of await t.db.select().from(components)) comp[c.sku] = c.id;
    kumbh = (await t.db.select().from(packs).where(eq(packs.sku, "KUMBH-PRASAD-100")))[0]!.id;
    amritSnan = (await t.db.select().from(packs).where(eq(packs.sku, "AMRIT-SNAN-DAY-250")))[0]!.id;
    for (const sku of ["BTL-PET-100", "CAP-STD", "LBL-100", "SEAL-SHRINK"]) await receiveComponent(t.db, ops, comp[sku]!, 1000);
  });
  afterAll(() => t.close());

  it("logs a collection once even if the phone sends it twice", async () => {
    const input = { clientUuid: "6f1d3b8e-2c4a-4f5e-9a7b-1c2d3e4f5a6b", collectedAt: new Date("2026-12-10T05:30:00Z"), place: "Kushavarta", cans: 10, litres: 200 };
    const a = await recordCollection(t.db, crew, input);
    const b = await recordCollection(t.db, crew, input);
    expect(a.id).toBe(b.id);
    expect(await listCollections(t.db)).toHaveLength(1);
    expect(await listCollections(t.db, { onlyAvailable: true })).toHaveLength(0);
    await expect(reviewCollection(t.db, crew, a.id, "accept")).rejects.toThrow(/isn't allowed/);
    await reviewCollection(t.db, ops, a.id, "accept");
    expect((await listCollections(t.db, { onlyAvailable: true }))[0]?.leftLitres).toBe(200);
  });

  it("makes a batch: empty bottles out, filled bottles into QC hold", async () => {
    const [col] = await listCollections(t.db);
    await expect(
      createBatch(t.db, ops, { filledOn: "2026-12-11", collections: [{ collectionId: col!.id, litres: 50 }], bottles: [{ componentId: comp["BTL-PET-100"]!, count: 600 }] }),
    ).rejects.toThrow(/hold 60 litres but only 50/);
    const batch = await createBatch(t.db, ops, {
      filledOn: "2026-12-11",
      collections: [{ collectionId: col!.id, litres: 60 }],
      bottles: [{ componentId: comp["BTL-PET-100"]!, count: 500 }],
      retainSamples: 3,
    });
    expect(batch.code).toBe("GT-261211-A");
    expect(await onHand(t.db, { itemType: "component", itemId: comp["BTL-PET-100"]!, locationId: sys.unit })).toBe(500);
    expect(await onHand(t.db, { itemType: "bottle", itemId: comp["BTL-PET-100"]!, locationId: sys.qcHold, batchId: batch.id })).toBe(500);
    expect((await listCollections(t.db))[0]?.leftLitres).toBe(140);
    const second = await createBatch(t.db, ops, {
      filledOn: "2026-12-11",
      collections: [{ collectionId: col!.id, litres: 20 }],
      bottles: [{ componentId: comp["BTL-PET-100"]!, count: 100 }],
    });
    expect(second.code).toBe("GT-261211-B");
  });

  it("passes a batch only after every check passes, then packs it", async () => {
    const [batch] = (await listBatches(t.db)).filter((b) => b.code === "GT-261211-A");
    await expect(recordPackingRun(t.db, ops, { packId: kumbh, batchId: batch!.id, qty: 10 })).rejects.toThrow(/hasn't passed QC/);
    await recordQcCheck(t.db, ops, batch!.id, { check: "look_smell", result: "pass" });
    await expect(decideBatch(t.db, ops, batch!.id, "pass")).rejects.toThrow(/fill level/);
    for (const check of QC_CHECKS) await recordQcCheck(t.db, ops, batch!.id, { check, result: "pass" });
    await decideBatch(t.db, ops, batch!.id, "pass");
    expect(await onHand(t.db, { itemType: "bottle", itemId: comp["BTL-PET-100"]!, locationId: sys.unit, batchId: batch!.id })).toBe(500);
    expect((await batchesReadyToPack(t.db)).map((b) => b.code)).toEqual(["GT-261211-A"]);

    await expect(recordPackingRun(t.db, ops, { packId: kumbh, batchId: batch!.id, qty: 501 })).rejects.toThrow(/501 filled/);
    await recordPackingRun(t.db, ops, { packId: kumbh, batchId: batch!.id, qty: 200 });
    expect(await onHand(t.db, { itemType: "pack", itemId: kumbh, locationId: sys.unit, batchId: batch!.id })).toBe(200);
    expect(await onHand(t.db, { itemType: "component", itemId: comp["CAP-STD"]!, locationId: sys.unit })).toBe(800);
    const d = await batchDetail(t.db, batch!.id);
    expect(d.bottles[0]).toMatchObject({ filled: 500, inQc: 0, ready: 300 });
    expect(d.runs).toHaveLength(1);
  });

  it("fails a batch to write-off and keeps Amrit Snan packs for bath-day water", async () => {
    const [b] = (await listBatches(t.db)).filter((x) => x.code === "GT-261211-B");
    await expect(decideBatch(t.db, ops, b!.id, "fail")).rejects.toThrow(/Say why/);
    await decideBatch(t.db, ops, b!.id, "fail", "Cloudy water");
    expect(await onHand(t.db, { itemType: "bottle", itemId: comp["BTL-PET-100"]!, locationId: sys.writeOff, batchId: b!.id })).toBe(100);
    const [a] = (await listBatches(t.db)).filter((x) => x.code === "GT-261211-A");
    await expect(recordPackingRun(t.db, ops, { packId: amritSnan, batchId: a!.id, qty: 1 })).rejects.toThrow(/bath-day batch/);
  });

  it("keeps Amrit Snan water apart from ordinary water", async () => {
    const snan = await recordCollection(t.db, crew, { collectedAt: new Date("2026-12-11T04:00:00Z"), place: "Ramkund", cans: 2, litres: 40, bathDay: "2027-08-02" });
    await reviewCollection(t.db, ops, snan.id, "accept");
    const ordinary = (await listCollections(t.db, { onlyAvailable: true })).find((c) => !c.bathDay)!;
    await expect(
      createBatch(t.db, ops, {
        filledOn: "2026-12-12",
        collections: [{ collectionId: snan.id, litres: 10 }, { collectionId: ordinary.id, litres: 10 }],
        bottles: [{ componentId: comp["BTL-PET-100"]!, count: 10 }],
      }),
    ).rejects.toThrow(/separate batches/);
  });
});
