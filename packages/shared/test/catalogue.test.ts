import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { components, packs } from "../src/db/schema";
import { cancelApproval, decideApproval, listApprovals, requestPriceChange } from "../src/server/approvals";
import { createUser, type SessionUser } from "../src/server/auth";
import {
  adjustComponent,
  currentPrices,
  listPacks,
  materialsOverview,
  packBom,
  receiveComponent,
  savePack,
  setPackBom,
} from "../src/server/catalogue";
import { SYSTEM_ACTOR } from "../src/server/seed";
import { testDb } from "./helpers";

describe("catalogue and price approvals", () => {
  let t: Awaited<ReturnType<typeof testDb>>;
  let varun: SessionUser;
  let ashish: SessionUser;
  let ops: SessionUser;
  let kumbhId: string;
  beforeAll(async () => {
    t = await testDb({ seed: true });
    varun = (await createUser(t.db, SYSTEM_ACTOR, { name: "Varun", email: "v@example.com", role: "owner" })).user;
    ashish = (await createUser(t.db, SYSTEM_ACTOR, { name: "Ashish", email: "a@example.com", role: "owner" })).user;
    ops = (await createUser(t.db, SYSTEM_ACTOR, { name: "Ops", email: "o@example.com", role: "ops_manager" })).user;
    const [k] = await t.db.select().from(packs).where(eq(packs.sku, "KUMBH-PRASAD-100"));
    kumbhId = k!.id;
  });
  afterAll(() => t.close());

  it("lists the 8 packs with their base price", async () => {
    const list = await listPacks(t.db);
    expect(list).toHaveLength(8);
    expect(list.find((p) => p.sku === "KUMBH-PRASAD-100")?.basePrice).toBe(1900);
    expect(list.find((p) => p.sku === "CORP-DIWALI-BOX")?.quoteOnly).toBe(true);
  });

  it("changes a price only after the other owner approves", async () => {
    const req = await requestPriceChange(
      t.db,
      varun,
      { packId: kumbhId, lines: [{ channel: "base", currency: "INR", price: 2100 }] },
      "Kumbh Prasad base price ₹19 to ₹21",
    );
    expect((await currentPrices(t.db, kumbhId)).find((p) => p.channel === "base")?.price).toBe(1900);
    await expect(decideApproval(t.db, varun, req.id, "approve")).rejects.toThrow(/other owner/);
    await expect(decideApproval(t.db, ops, req.id, "approve")).rejects.toThrow(/isn't allowed/);
    await decideApproval(t.db, ashish, req.id, "approve");
    expect((await currentPrices(t.db, kumbhId)).find((p) => p.channel === "base")?.price).toBe(2100);
    await expect(decideApproval(t.db, ashish, req.id, "approve")).rejects.toThrow(/already decided/);
  });

  it("keeps country prices apart and lets the asker withdraw", async () => {
    const [nri] = await t.db.select().from(packs).where(eq(packs.sku, "NRI-PUJA-BOX"));
    const req = await requestPriceChange(t.db, ashish, { packId: nri!.id, lines: [{ channel: "base", currency: "USD", country: "us", price: 2999 }] }, "NRI box $29.99 in the US");
    await expect(cancelApproval(t.db, varun, req.id)).rejects.toThrow(/Only the person/);
    await cancelApproval(t.db, ashish, req.id);
    expect(await listApprovals(t.db, "pending")).toHaveLength(0);
    const prices = await currentPrices(t.db, nri!.id);
    expect(prices.filter((p) => p.country)).toHaveLength(4);
    expect(prices.some((p) => p.currency === "USD")).toBe(false);
  });

  it("doesn't let ops change packs but lets them receive materials", async () => {
    await expect(savePack(t.db, ops, kumbhId, {} as never)).rejects.toThrow(/isn't allowed/);
    const [cap] = await t.db.select().from(components).where(eq(components.sku, "CAP-STD"));
    await receiveComponent(t.db, ops, cap!.id, 5000);
    await adjustComponent(t.db, ops, cap!.id, -20, "Cracked caps in the box");
    await expect(adjustComponent(t.db, ops, cap!.id, -10_000, "Too many")).rejects.toThrow(/Only 4980/);
    const m = (await materialsOverview(t.db)).find((c) => c.sku === "CAP-STD");
    expect(m?.onHand).toBe(4980);
    expect(m?.belowReorder).toBe(true);
  });

  it("edits a pack and its bill of materials", async () => {
    const [k] = await t.db.select().from(packs).where(eq(packs.id, kumbhId));
    const saved = await savePack(t.db, varun, kumbhId, {
      sku: k!.sku,
      nameEn: k!.nameEn,
      nameMr: k!.nameMr,
      nameHi: k!.nameHi,
      hsn: "2201",
      gstRate: 5,
      weightG: 130,
      minOnlineQty: 5,
      isPreorder: false,
      quoteOnly: false,
      sellsOn: k!.sellsOn,
      sortOrder: 1,
      active: true,
    });
    expect(saved.hsn).toBe("2201");
    expect(saved.gstRate).toBe("5.00");
    const bom = await packBom(t.db, kumbhId);
    expect(bom.map((b) => b.sku)).toContain("BTL-PET-100");
    const bottle250 = (await t.db.select().from(components).where(eq(components.sku, "BTL-PET-250")))[0]!;
    await expect(
      setPackBom(t.db, varun, kumbhId, [...bom.map((b) => ({ componentId: b.componentId, qty: Number(b.qty) })), { componentId: bottle250.id, qty: 1 }]),
    ).rejects.toThrow(/one bottle line/);
    await setPackBom(
      t.db,
      varun,
      kumbhId,
      bom.filter((b) => b.sku !== "SEAL-SHRINK").map((b) => ({ componentId: b.componentId, qty: Number(b.qty) })),
    );
    expect((await packBom(t.db, kumbhId)).map((b) => b.sku)).not.toContain("SEAL-SHRINK");
  });
});
