import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { can } from "../auth/permissions";
import { batchCode } from "../codes";
import { BATH_DAYS, QC_CHECKS } from "../constants";
import type { Db } from "../db";
import { batchCollections, batches, collections, components, packComponents, packingRuns, packs, qcChecks, users } from "../db/schema";
import { writeAudit } from "./audit";
import { AuthError, type SessionUser } from "./auth";
import { requirePermission } from "./guard";
import { rowsOf } from "./home";
import { type Conn, type Movement, onHand, recordMovements, StockError, stockLevels, systemLocations, withStockLock } from "./stock";

export class ProductionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProductionError";
  }
}

const litres = (v: string | number) => Math.round(Number(v) * 100) / 100;

// ---------- Collections ----------

export const collectionInputSchema = z.object({
  clientUuid: z.string().uuid().optional(),
  collectedAt: z.coerce.date(),
  place: z.string().trim().min(2).max(120),
  cans: z.number().int().min(1).max(10_000),
  litres: z.number().positive().max(1_000_000),
  waterNote: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => v || null),
  videoUrl: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => v || null),
  bathDay: z
    .enum(BATH_DAYS)
    .nullish()
    .transform((v) => v ?? null),
});
export type CollectionInput = z.input<typeof collectionInputSchema>;

/** The crew lead logs a collection (from the Android app; the admin can log one too). Logging twice with the same phone id stores it once. */
export async function recordCollection(db: Db, actor: SessionUser, input: CollectionInput) {
  if (!can(actor.role, "collection:log") && !can(actor.role, "production:write")) {
    throw new AuthError("Your login isn't allowed to do that.");
  }
  const v = collectionInputSchema.parse(input);
  if (v.collectedAt.getTime() > Date.now() + 10 * 60_000) throw new ProductionError("The collection time is in the future.");
  if (v.clientUuid) {
    const [existing] = await db.select().from(collections).where(eq(collections.clientUuid, v.clientUuid)).limit(1);
    if (existing) return existing;
  }
  const [row] = await db
    .insert(collections)
    .values({ ...v, litres: String(v.litres), crewLeadId: actor.id === "00000000-0000-0000-0000-000000000000" ? null : actor.id })
    .returning();
  await writeAudit(db, { userId: actor.id, entity: "collection", entityId: row!.id, action: "logged", after: row });
  return row!;
}

/** Check a collection: accept it for batching, or flag a problem with a note. */
export async function reviewCollection(db: Db, actor: SessionUser, id: string, decision: "accept" | "flag", note?: string) {
  requirePermission(actor, "production:write");
  const [row] = await db.select().from(collections).where(eq(collections.id, id)).limit(1);
  if (!row) throw new ProductionError("That collection doesn't exist.");
  if (decision === "flag" && !note?.trim()) throw new ProductionError("Say what the problem is.");
  const used = await db.select({ id: batchCollections.id }).from(batchCollections).where(eq(batchCollections.collectionId, id)).limit(1);
  if (used.length && decision === "flag") throw new ProductionError("This water is already in a batch; hold or fail the batch instead.");
  const status = decision === "accept" ? "accepted" : "flagged";
  await db
    .update(collections)
    .set({ status, checkedBy: actor.id, problemNote: decision === "flag" ? note!.trim() : null, updatedAt: new Date() })
    .where(eq(collections.id, id));
  await writeAudit(db, { userId: actor.id, entity: "collection", entityId: id, action: status, before: row, after: { note: note ?? null } });
}

/** Collections, newest first, with litres already put into batches. */
export async function listCollections(db: Conn, opts: { onlyAvailable?: boolean } = {}) {
  const rows = await db
    .select({
      id: collections.id,
      collectedAt: collections.collectedAt,
      place: collections.place,
      cans: collections.cans,
      litres: collections.litres,
      waterNote: collections.waterNote,
      videoUrl: collections.videoUrl,
      bathDay: collections.bathDay,
      status: collections.status,
      problemNote: collections.problemNote,
      crewLead: users.name,
      usedLitres: sql<string>`coalesce((select sum(bc.litres) from batch_collections bc where bc.collection_id = ${collections.id}), 0)`,
    })
    .from(collections)
    .leftJoin(users, eq(users.id, collections.crewLeadId))
    .where(isNull(collections.deletedAt))
    .orderBy(desc(collections.collectedAt))
    .limit(300);
  const out = rows.map((r) => ({ ...r, litres: litres(r.litres), usedLitres: litres(r.usedLitres), leftLitres: litres(Number(r.litres) - Number(r.usedLitres)) }));
  return opts.onlyAvailable ? out.filter((r) => r.status === "accepted" && r.leftLitres > 0) : out;
}

// ---------- Batches ----------

export const batchInputSchema = z.object({
  filledOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the date the bottles were filled"),
  collections: z.array(z.object({ collectionId: z.string().uuid(), litres: z.number().positive() })).min(1, "Pick at least one collection"),
  bottles: z.array(z.object({ componentId: z.string().uuid(), count: z.number().int().min(0) })),
  retainSamples: z.number().int().min(0).max(1000).default(0),
  note: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => v || null),
});
export type BatchInput = z.input<typeof batchInputSchema>;

/**
 * Make a batch from accepted collections. Empty bottles leave Nashik stock and the filled
 * bottles wait in QC hold until the batch passes.
 */
export async function createBatch(db: Db, actor: SessionUser, input: BatchInput) {
  requirePermission(actor, "production:write");
  const v = batchInputSchema.parse(input);
  const bottles = v.bottles.filter((b) => b.count > 0);
  if (bottles.length === 0) throw new ProductionError("Enter how many bottles were filled.");
  if (new Set(v.collections.map((c) => c.collectionId)).size !== v.collections.length) throw new ProductionError("Each collection can appear once.");

  return withStockLock(db, async (tx) => {
    const sys = await systemLocations(tx);
    const available = await listCollections(tx);
    const chosen = v.collections.map((c) => {
      const col = available.find((a) => a.id === c.collectionId);
      if (!col) throw new ProductionError("One of the collections doesn't exist.");
      if (col.status !== "accepted") throw new ProductionError(`The collection from ${col.place} hasn't been accepted yet.`);
      if (c.litres > col.leftLitres + 0.001) throw new ProductionError(`Only ${col.leftLitres} litres are left from the ${col.place} collection.`);
      return { ...c, col };
    });
    const bathDays = new Set(chosen.map((c) => c.col.bathDay ?? "none"));
    if (bathDays.size > 1) throw new ProductionError("Amrit Snan water from different bath days, or mixed with ordinary water, has to go in separate batches.");
    const bathDay = chosen[0]!.col.bathDay;

    const bottleRows = await tx
      .select()
      .from(components)
      .where(inArray(components.id, bottles.map((b) => b.componentId)));
    let bottleLitres = 0;
    for (const b of bottles) {
      const c = bottleRows.find((r) => r.id === b.componentId);
      if (!c || c.kind !== "bottle" || !c.volumeMl) throw new ProductionError("Bottles must be a bottle material with a size.");
      bottleLitres += (c.volumeMl * b.count) / 1000;
      const have = await onHand(tx, { itemType: "component", itemId: c.id, locationId: sys.unit });
      if (have < b.count) throw new StockError(`Only ${have} empty ${c.nameEn} at the Nashik unit; ${b.count} filled. Receive the bottles first.`);
    }
    const waterLitres = chosen.reduce((s, c) => s + c.litres, 0);
    if (bottleLitres > waterLitres + 0.001) {
      throw new ProductionError(`The bottles hold ${litres(bottleLitres)} litres but only ${litres(waterLitres)} litres of water were picked.`);
    }

    const sameDay = await tx.select({ id: batches.id }).from(batches).where(eq(batches.filledOn, v.filledOn));
    const code = batchCode(new Date(`${v.filledOn}T12:00:00+05:30`), sameDay.length);
    const [batch] = await tx
      .insert(batches)
      .values({
        code,
        filledOn: v.filledOn,
        bottlesBySizeJson: Object.fromEntries(bottles.map((b) => [b.componentId, b.count])),
        retainSamples: v.retainSamples,
        bathDay,
        note: v.note,
        createdBy: actor.id,
      })
      .returning();
    await tx.insert(batchCollections).values(chosen.map((c) => ({ batchId: batch!.id, collectionId: c.collectionId, litres: String(c.litres) })));
    const moves: Movement[] = bottles.flatMap((b) => [
      { itemType: "component", itemId: b.componentId, from: sys.unit, qty: b.count, reason: "filled", refType: "batch", refId: batch!.id, userId: actor.id },
      { itemType: "bottle", itemId: b.componentId, batchId: batch!.id, to: sys.qcHold, qty: b.count, reason: "batch_filled", refType: "batch", refId: batch!.id, userId: actor.id },
    ]);
    await recordMovements(tx, moves);
    await writeAudit(tx, { userId: actor.id, entity: "batch", entityId: batch!.id, action: "created", after: { ...batch, collections: v.collections } });
    return batch!;
  });
}

export const qcCheckSchema = z.object({
  check: z.enum(QC_CHECKS),
  result: z.enum(["pass", "fail"]),
  note: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => v || null),
});

export async function recordQcCheck(db: Db, actor: SessionUser, batchId: string, input: z.input<typeof qcCheckSchema>) {
  requirePermission(actor, "production:write");
  const v = qcCheckSchema.parse(input);
  const batch = await getBatchRow(db, batchId);
  if (batch.qcStatus !== "hold") throw new ProductionError("This batch is already decided.");
  await db.insert(qcChecks).values({ batchId, ...v, checkedBy: actor.id });
  await writeAudit(db, { userId: actor.id, entity: "batch", entityId: batchId, action: "qc_check", after: v });
}

export async function setLabReport(db: Db, actor: SessionUser, batchId: string, url: string) {
  requirePermission(actor, "production:write");
  const clean = url.trim();
  if (clean && !/^(https:\/\/|\/)/.test(clean)) throw new ProductionError("Give a link starting with https:// or a file path starting with /.");
  await getBatchRow(db, batchId);
  await db.update(batches).set({ labReportUrl: clean || null, updatedAt: new Date() }).where(eq(batches.id, batchId));
  await writeAudit(db, { userId: actor.id, entity: "batch", entityId: batchId, action: "lab_report", after: { url: clean || null } });
}

async function getBatchRow(db: Conn, id: string) {
  const [b] = await db.select().from(batches).where(eq(batches.id, id)).limit(1);
  if (!b) throw new ProductionError("That batch doesn't exist.");
  return b;
}

/** Latest result for each standard check. */
async function latestChecks(db: Conn, batchId: string) {
  const rows = await db.select().from(qcChecks).where(eq(qcChecks.batchId, batchId)).orderBy(asc(qcChecks.createdAt));
  const latest = new Map<string, (typeof rows)[number]>();
  for (const r of rows) latest.set(r.check, r);
  return { rows, latest };
}

/**
 * Pass releases the filled bottles from QC hold to the Nashik unit; it needs every standard check passed.
 * Fail sends them to write-off.
 */
export async function decideBatch(db: Db, actor: SessionUser, batchId: string, decision: "pass" | "fail", note?: string) {
  requirePermission(actor, "production:write");
  return withStockLock(db, async (tx) => {
    const batch = await getBatchRow(tx, batchId);
    if (batch.qcStatus !== "hold") throw new ProductionError("This batch is already decided.");
    if (decision === "pass") {
      const { latest } = await latestChecks(tx, batchId);
      const missing = QC_CHECKS.filter((c) => latest.get(c)?.result !== "pass");
      if (missing.length) throw new ProductionError(`These checks still need a pass: ${missing.join(", ").replaceAll("_", " ")}.`);
    } else if (!note?.trim()) {
      throw new ProductionError("Say why the batch failed.");
    }
    const sys = await systemLocations(tx);
    const held = await stockLevels(tx, { itemType: "bottle", locationIds: [sys.qcHold], batchId });
    await recordMovements(
      tx,
      held
        .filter((h) => h.qty > 0)
        .map((h) => ({
          itemType: "bottle" as const,
          itemId: h.itemId,
          batchId,
          from: sys.qcHold,
          to: decision === "pass" ? sys.unit : sys.writeOff,
          qty: h.qty,
          reason: decision === "pass" ? "qc_passed" : "qc_failed",
          refType: "batch",
          refId: batchId,
          userId: actor.id,
        })),
    );
    const status = decision === "pass" ? "passed" : "failed";
    await tx
      .update(batches)
      .set({
        qcStatus: status,
        qcDecidedAt: new Date(),
        qcDecidedBy: actor.id,
        note: decision === "fail" ? [batch.note, `Failed: ${note!.trim()}`].filter(Boolean).join("\n") : batch.note,
        updatedAt: new Date(),
      })
      .where(eq(batches.id, batchId));
    await writeAudit(tx, { userId: actor.id, entity: "batch", entityId: batchId, action: `qc_${status}`, after: { note: note ?? null } });
    return status;
  });
}

export async function listBatches(db: Db) {
  const rows = await db.select().from(batches).where(isNull(batches.deletedAt)).orderBy(desc(batches.filledOn), desc(batches.code)).limit(300);
  const res = await db.execute(sql`
    select sl.batch_id, l.code as location_code, sum(sl.qty)::int as qty
    from stock_levels sl join locations l on l.id = sl.location_id
    where sl.item_type = 'bottle' and sl.batch_id is not null
    group by sl.batch_id, l.code`);
  const bottlesAt = new Map<string, Record<string, number>>();
  for (const r of rowsOf<{ batch_id: string; location_code: string; qty: number }>(res)) {
    const m = bottlesAt.get(r.batch_id) ?? {};
    m[r.location_code] = Number(r.qty);
    bottlesAt.set(r.batch_id, m);
  }
  return rows.map((b) => {
    const at = bottlesAt.get(b.id) ?? {};
    return {
      ...b,
      bottlesFilled: Object.values(b.bottlesBySizeJson).reduce((s, n) => s + n, 0),
      bottlesInQc: at["QC-HOLD"] ?? 0,
      bottlesReady: at["NSK-UNIT"] ?? 0,
    };
  });
}

export async function batchDetail(db: Db, id: string) {
  const batch = await getBatchRow(db, id);
  const [cols, checks, runs, bottleComps, sys] = await Promise.all([
    db
      .select({ id: collections.id, place: collections.place, collectedAt: collections.collectedAt, litres: batchCollections.litres, bathDay: collections.bathDay })
      .from(batchCollections)
      .innerJoin(collections, eq(collections.id, batchCollections.collectionId))
      .where(eq(batchCollections.batchId, id)),
    db
      .select({ id: qcChecks.id, check: qcChecks.check, result: qcChecks.result, note: qcChecks.note, at: qcChecks.createdAt, by: users.name })
      .from(qcChecks)
      .leftJoin(users, eq(users.id, qcChecks.checkedBy))
      .where(eq(qcChecks.batchId, id))
      .orderBy(desc(qcChecks.createdAt)),
    db
      .select({ id: packingRuns.id, qty: packingRuns.qty, at: packingRuns.createdAt, pack: packs.nameEn, by: users.name })
      .from(packingRuns)
      .innerJoin(packs, eq(packs.id, packingRuns.packId))
      .leftJoin(users, eq(users.id, packingRuns.packedBy))
      .where(eq(packingRuns.batchId, id))
      .orderBy(desc(packingRuns.createdAt)),
    db.select().from(components).where(eq(components.kind, "bottle")),
    systemLocations(db),
  ]);
  const levels = await stockLevels(db, { itemType: "bottle", batchId: id });
  const bottles = Object.entries(batch.bottlesBySizeJson).map(([componentId, filled]) => {
    const c = bottleComps.find((x) => x.id === componentId);
    const at = (loc: string) => levels.filter((l) => l.itemId === componentId && l.locationId === loc).reduce((s, l) => s + l.qty, 0);
    return { componentId, name: c?.nameEn ?? "Bottle", volumeMl: c?.volumeMl ?? null, filled, inQc: at(sys.qcHold), ready: at(sys.unit) };
  });
  const latest = new Map<string, string>();
  for (const c of [...checks].reverse()) latest.set(c.check, c.result);
  return { batch, collections: cols.map((c) => ({ ...c, litres: litres(c.litres) })), checks, latest, runs, bottles };
}

// ---------- Packing runs ----------

export const packingRunSchema = z.object({
  packId: z.string().uuid(),
  batchId: z.string().uuid(),
  qty: z.number().int().min(1).max(100_000),
});

/**
 * Turn filled bottles from a passed batch and packing materials into packs at the Nashik unit.
 * Every pack keeps its batch code.
 */
export async function recordPackingRun(db: Db, actor: SessionUser, input: z.input<typeof packingRunSchema>) {
  requirePermission(actor, "production:write");
  const v = packingRunSchema.parse(input);
  return withStockLock(db, async (tx) => {
    const sys = await systemLocations(tx);
    const batch = await getBatchRow(tx, v.batchId);
    if (batch.qcStatus !== "passed") throw new ProductionError(`Batch ${batch.code} hasn't passed QC, so it can't be packed.`);
    const [pack] = await tx.select().from(packs).where(eq(packs.id, v.packId)).limit(1);
    if (!pack) throw new ProductionError("That pack doesn't exist.");
    if (pack.isPreorder && !batch.bathDay) {
      throw new ProductionError("The Amrit Snan Day pack needs water from a bath-day batch.");
    }
    const bom = await tx
      .select({ componentId: packComponents.componentId, qty: packComponents.qty, kind: components.kind, name: components.nameEn })
      .from(packComponents)
      .innerJoin(components, eq(components.id, packComponents.componentId))
      .where(eq(packComponents.packId, v.packId));
    const bottleLine = bom.find((b) => b.kind === "bottle");
    if (!bottleLine) throw new ProductionError(`${pack.nameEn} has no bottle in its packing materials. Add one on the pack's page.`);

    const shortfalls: string[] = [];
    const moves: Movement[] = [];
    for (const line of bom) {
      const need = Math.ceil(Number(line.qty) * v.qty);
      if (line.kind === "bottle") {
        const have = await onHand(tx, { itemType: "bottle", itemId: line.componentId, locationId: sys.unit, batchId: v.batchId });
        if (have < need) shortfalls.push(`${need} filled ${line.name} from ${batch.code} needed, ${have} ready`);
        moves.push({ itemType: "bottle", itemId: line.componentId, batchId: v.batchId, from: sys.unit, qty: need, reason: "used_in_packing", userId: actor.id });
      } else {
        const have = await onHand(tx, { itemType: "component", itemId: line.componentId, locationId: sys.unit });
        if (have < need) shortfalls.push(`${need} ${line.name} needed, ${have} in stock`);
        moves.push({ itemType: "component", itemId: line.componentId, from: sys.unit, qty: need, reason: "used_in_packing", userId: actor.id });
      }
    }
    if (shortfalls.length) throw new StockError(`Not enough to pack ${v.qty}: ${shortfalls.join("; ")}.`);

    const [run] = await tx.insert(packingRuns).values({ packId: v.packId, batchId: v.batchId, locationId: sys.unit, qty: v.qty, packedBy: actor.id }).returning();
    moves.push({ itemType: "pack", itemId: v.packId, batchId: v.batchId, to: sys.unit, qty: v.qty, reason: "packed", userId: actor.id });
    await recordMovements(tx, moves.map((m) => ({ ...m, refType: "packing_run", refId: run!.id })));
    await writeAudit(tx, { userId: actor.id, entity: "packing_run", entityId: run!.id, action: "created", after: run });
    return run!;
  });
}

export async function listPackingRuns(db: Db) {
  return db
    .select({ id: packingRuns.id, qty: packingRuns.qty, at: packingRuns.createdAt, pack: packs.nameEn, batchCode: batches.code, batchId: batches.id, by: users.name })
    .from(packingRuns)
    .innerJoin(packs, eq(packs.id, packingRuns.packId))
    .innerJoin(batches, eq(batches.id, packingRuns.batchId))
    .leftJoin(users, eq(users.id, packingRuns.packedBy))
    .orderBy(desc(packingRuns.createdAt))
    .limit(200);
}

/** Passed batches that still have filled bottles at the Nashik unit, for the packing form. */
export async function batchesReadyToPack(db: Db) {
  const sys = await systemLocations(db);
  const levels = await stockLevels(db, { itemType: "bottle", locationIds: [sys.unit] });
  const ids = [...new Set(levels.filter((l) => l.qty > 0 && l.batchId).map((l) => l.batchId!))];
  if (!ids.length) return [];
  const rows = await db.select().from(batches).where(and(inArray(batches.id, ids), eq(batches.qcStatus, "passed"))).orderBy(asc(batches.filledOn));
  return rows.map((b) => ({ id: b.id, code: b.code, bathDay: b.bathDay, ready: levels.filter((l) => l.batchId === b.id).reduce((s, l) => s + l.qty, 0) }));
}
