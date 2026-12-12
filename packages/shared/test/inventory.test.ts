import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { batches, components, locations, packs } from "../src/db/schema";
import { createUser, type SessionUser } from "../src/server/auth";
import {
  cancelTransfer,
  cellMovements,
  closeLocation,
  createTransfer,
  dispatchTransfer,
  listLocations,
  listTransfers,
  receiveTransfer,
  saveLocation,
  stockGrid,
  transferDetail,
} from "../src/server/inventory";
import { SYSTEM_ACTOR } from "../src/server/seed";
import { onHand, recordMovements, systemLocations } from "../src/server/stock";
import { testDb } from "./helpers";

describe("stock and transfers", () => {
  let t: Awaited<ReturnType<typeof testDb>>;
  let ops: SessionUser;
  let viewer: SessionUser;
  let counterStaff: SessionUser;
  let sys: Awaited<ReturnType<typeof systemLocations>>;
  let amalner: string;
  let kumbh: string;
  let cap: string;
  const batchIds: string[] = [];

  beforeAll(async () => {
    t = await testDb({ seed: true });
    sys = await systemLocations(t.db);
    amalner = (await t.db.select().from(locations).where(eq(locations.code, "AMN-COUNTER")))[0]!.id;
    ops = (await createUser(t.db, SYSTEM_ACTOR, { name: "Ops", email: "ops@example.com", role: "ops_manager" })).user;
    viewer = (await createUser(t.db, SYSTEM_ACTOR, { name: "Mandir", email: "m@example.com", role: "shareholder", shareholderKey: "mandir" })).user;
    counterStaff = (await createUser(t.db, SYSTEM_ACTOR, { name: "Counter", phone: "9000000002", role: "counter_staff", locationIds: [amalner] })).user;
    kumbh = (await t.db.select().from(packs).where(eq(packs.sku, "KUMBH-PRASAD-100")))[0]!.id;
    cap = (await t.db.select().from(components).where(eq(components.sku, "CAP-STD")))[0]!.id;
    // Two batches of Kumbh Prasad packs at Nashik: 30 from an older batch, 50 from a newer one.
    for (const [code, filledOn, qty] of [["GT-261201-A", "2026-12-01", 30], ["GT-261205-A", "2026-12-05", 50]] as const) {
      const [b] = await t.db.insert(batches).values({ code, filledOn, bottlesBySizeJson: {}, qcStatus: "passed" }).returning();
      batchIds.push(b!.id);
      await recordMovements(t.db, [{ itemType: "pack", itemId: kumbh, batchId: b!.id, to: sys.unit, qty, reason: "packed", userId: null }]);
    }
    await recordMovements(t.db, [{ itemType: "component", itemId: cap, to: sys.unit, qty: 500, reason: "received", userId: null }]);
  });
  afterAll(() => t.close());

  it("sends oldest batch first and holds stock in transit", async () => {
    const draft = await createTransfer(t.db, ops, {
      fromLocationId: sys.unit,
      toLocationId: amalner,
      lines: [
        { itemType: "pack", itemId: kumbh, qty: 20 },
        { itemType: "pack", itemId: kumbh, qty: 20 },
        { itemType: "component", itemId: cap, qty: 100 },
      ],
    });
    expect(draft.number).toMatch(/^TR-\d{6}-001$/);
    expect(draft.linesJson).toHaveLength(2); // the two Kumbh lines merge
    expect(await onHand(t.db, { itemType: "pack", itemId: kumbh, locationId: sys.unit })).toBe(80); // a draft moves nothing

    const sent = await dispatchTransfer(t.db, ops, draft.id);
    expect(sent.status).toBe("sent");
    const kumbhLines = sent.linesJson.filter((l) => l.itemId === kumbh);
    expect(kumbhLines.map((l) => [l.batchId, l.qty])).toEqual([
      [batchIds[0], 30],
      [batchIds[1], 10],
    ]);
    expect(await onHand(t.db, { itemType: "pack", itemId: kumbh, locationId: sys.unit })).toBe(40);
    expect(await onHand(t.db, { itemType: "pack", itemId: kumbh, locationId: sys.transit })).toBe(40);
    await expect(dispatchTransfer(t.db, ops, draft.id)).rejects.toThrow(/already sent/);

    const grid = await stockGrid(t.db);
    const row = grid.rows.find((r) => r.packId === kumbh)!;
    expect(row.cells[sys.unit]!.qty).toBe(40);
    expect(row.inTransit).toBe(40);
    expect(grid.columns.some((c) => c.code === "IN-TRANSIT" || c.code === "QC-HOLD")).toBe(false);
  });

  it("lets Amalner staff take it in, with broken and missing units written off", async () => {
    const list = await listTransfers(t.db, { status: "sent" });
    const id = list[0]!.id;
    const detail = await transferDetail(t.db, id);
    // lines: kumbh (old batch) 30, kumbh (new batch) 10, caps 100
    const receipt = detail.lines.map((l) => ({ receivedQty: l.qty, damagedQty: 0 }));
    receipt[0] = { receivedQty: 27, damagedQty: 2 }; // 1 missing
    await expect(receiveTransfer(t.db, viewer, id, { lines: receipt, note: "x" })).rejects.toThrow(/isn't allowed/);
    await expect(receiveTransfer(t.db, counterStaff, id, { lines: receipt })).rejects.toThrow(/add a note/);
    const done = await receiveTransfer(t.db, counterStaff, id, { lines: receipt, note: "Two bottles cracked, one box short" });
    expect(done.status).toBe("received");
    expect(await onHand(t.db, { itemType: "pack", itemId: kumbh, locationId: amalner })).toBe(37);
    expect(await onHand(t.db, { itemType: "pack", itemId: kumbh, locationId: sys.writeOff })).toBe(3);
    expect(await onHand(t.db, { itemType: "pack", itemId: kumbh, locationId: sys.transit })).toBe(0);
    expect(await onHand(t.db, { itemType: "component", itemId: cap, locationId: amalner })).toBe(100);

    const moves = await cellMovements(t.db, { itemType: "pack", itemId: kumbh, locationId: amalner });
    expect(moves.map((m) => m.change).sort()).toEqual([10, 27]);
    expect(moves.every((m) => m.reason === "transfer_in")).toBe(true);
  });

  it("refuses to send more than the place holds and lists every shortfall", async () => {
    const d = await createTransfer(t.db, ops, {
      fromLocationId: sys.unit,
      toLocationId: amalner,
      lines: [
        { itemType: "pack", itemId: kumbh, qty: 41 },
        { itemType: "component", itemId: cap, qty: 401 },
      ],
    });
    await expect(dispatchTransfer(t.db, ops, d.id)).rejects.toThrow(/Only 40 of .* 41 needed; Only 400 of .* 401 needed/);
    await cancelTransfer(t.db, ops, d.id);
  });

  it("returns stock to the sender when a sent transfer is cancelled", async () => {
    const d = await createTransfer(t.db, ops, { fromLocationId: sys.unit, toLocationId: amalner, lines: [{ itemType: "pack", itemId: kumbh, qty: 15 }] });
    await dispatchTransfer(t.db, ops, d.id);
    expect(await onHand(t.db, { itemType: "pack", itemId: kumbh, locationId: sys.unit })).toBe(25);
    await cancelTransfer(t.db, ops, d.id);
    expect(await onHand(t.db, { itemType: "pack", itemId: kumbh, locationId: sys.unit })).toBe(40);
    expect(await onHand(t.db, { itemType: "pack", itemId: kumbh, locationId: sys.transit })).toBe(0);
    await expect(createTransfer(t.db, ops, { fromLocationId: sys.unit, toLocationId: sys.unit, lines: [{ itemType: "pack", itemId: kumbh, qty: 1 }] })).rejects.toThrow(
      /two different places/,
    );
    await expect(createTransfer(t.db, ops, { fromLocationId: sys.unit, toLocationId: sys.writeOff, lines: [{ itemType: "pack", itemId: kumbh, qty: 1 }] })).rejects.toThrow(
      /system ones/,
    );
  });

  it("adds places, and won't close one that holds stock", async () => {
    const owner = (await createUser(t.db, SYSTEM_ACTOR, { name: "Owner", email: "o@example.com", role: "owner" })).user;
    await expect(saveLocation(t.db, ops, { code: "STALL-01", type: "stall", name: "Ramkund stall" })).rejects.toThrow(/isn't allowed/);
    const stall = await saveLocation(t.db, owner, { code: "stall-01", type: "stall", name: "Ramkund stall" });
    expect(stall.code).toBe("STALL-01");
    await expect(saveLocation(t.db, owner, { code: "STALL-01", type: "stall", name: "Other" })).rejects.toThrow(/already used/);
    await expect(closeLocation(t.db, owner, amalner)).rejects.toThrow(/still holds 137 units/);
    await closeLocation(t.db, owner, stall.id);
    const open = await listLocations(t.db);
    expect(open.some((l) => l.id === stall.id)).toBe(false);
    const amn = open.find((l) => l.id === amalner)!;
    expect(amn.staff.map((s) => s.name)).toEqual(["Counter"]);
    expect(amn.packUnits).toBe(37);
    await expect(createTransfer(t.db, ops, { fromLocationId: sys.unit, toLocationId: stall.id, lines: [{ itemType: "pack", itemId: kumbh, qty: 1 }] })).rejects.toThrow(
      /closed/,
    );
  });
});
