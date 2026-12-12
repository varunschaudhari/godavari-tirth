import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { can } from "../auth/permissions";
import { dailyNumber } from "../codes";
import { LOCATION_TYPES, type LocationType, SYSTEM_LOCATION_TYPES } from "../constants";
import type { Db } from "../db";
import { batches, components, devices, locations, packs, transfers, users, type TransferLine } from "../db/schema";
import { writeAudit } from "./audit";
import { AuthError, type SessionUser } from "./auth";
import { requirePermission } from "./guard";
import { rowsOf } from "./home";
import { allocateFifo, type Conn, type ItemType, type Movement, openLocation, recordMovements, stockLevels, systemLocations, withStockLock } from "./stock";

export class TransferError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransferError";
  }
}

const isSystemType = (t: LocationType) => SYSTEM_LOCATION_TYPES.includes(t);

// ---------- Stock grid ----------

/** Units that left each place as sales per day, over the last `days` days. Key is `${locationId}:${packId}`. */
export async function salesPerDayByLocation(db: Conn, days = 28): Promise<Map<string, number>> {
  const res = await db.execute(sql`
    select m.from_location_id as location_id, m.item_id, sum(m.qty)::int as qty from stock_movements m
    where m.item_type = 'pack' and m.reason = 'sale' and m.from_location_id is not null and m.at > now() - make_interval(days => ${days})
    group by m.from_location_id, m.item_id`);
  return new Map(rowsOf<{ location_id: string; item_id: string; qty: number }>(res).map((r) => [`${r.location_id}:${r.item_id}`, Number(r.qty) / days]));
}

export type GridCell = { qty: number; daysOfCover: number | null };

/**
 * Packs by place: every open selling or storage place as a column, every active pack as a row.
 * System places (QC hold, write-off, in transit) are left out of the columns; units in transit get their own column.
 */
export async function stockGrid(db: Conn) {
  const [locs, packRows, levels, rate] = await Promise.all([
    db
      .select({ id: locations.id, code: locations.code, name: locations.name, type: locations.type })
      .from(locations)
      .where(and(isNull(locations.closedAt), isNull(locations.deletedAt)))
      .orderBy(asc(locations.code)),
    db
      .select({ id: packs.id, sku: packs.sku, nameEn: packs.nameEn, active: packs.active })
      .from(packs)
      .where(isNull(packs.deletedAt))
      .orderBy(asc(packs.sortOrder), asc(packs.nameEn)),
    stockLevels(db, { itemType: "pack" }),
    salesPerDayByLocation(db),
  ]);
  const transit = locs.find((l) => l.type === "transit");
  const columns = locs.filter((l) => !isSystemType(l.type));
  const qtyAt = new Map<string, number>();
  for (const l of levels) qtyAt.set(`${l.locationId}:${l.itemId}`, (qtyAt.get(`${l.locationId}:${l.itemId}`) ?? 0) + l.qty);
  const rows = packRows
    .filter((p) => p.active || columns.some((c) => (qtyAt.get(`${c.id}:${p.id}`) ?? 0) !== 0))
    .map((p) => {
      const cells: Record<string, GridCell> = {};
      let total = 0;
      for (const c of columns) {
        const qty = qtyAt.get(`${c.id}:${p.id}`) ?? 0;
        const perDay = rate.get(`${c.id}:${p.id}`) ?? 0;
        cells[c.id] = { qty, daysOfCover: perDay > 0 ? Math.floor(qty / perDay) : null };
        total += qty;
      }
      const inTransit = transit ? (qtyAt.get(`${transit.id}:${p.id}`) ?? 0) : 0;
      return { packId: p.id, sku: p.sku, name: p.nameEn, cells, total, inTransit };
    });
  return { columns, rows, transitLocationId: transit?.id ?? null };
}

/** Movements in or out of one place for one item, newest first, signed from that place's side. */
export async function cellMovements(db: Conn, q: { itemType: ItemType; itemId: string; locationId: string; limit?: number }) {
  const res = await db.execute(sql`
    select m.id, m.at, m.qty, m.reason, m.ref_type, m.ref_id, m.from_location_id, m.to_location_id,
      b.code as batch_code, fl.name as from_name, tl.name as to_name, u.name as by_name
    from stock_movements m
    left join batches b on b.id = m.batch_id
    left join locations fl on fl.id = m.from_location_id
    left join locations tl on tl.id = m.to_location_id
    left join users u on u.id = m.user_id
    where m.item_type = ${q.itemType} and m.item_id = ${q.itemId}::uuid
      and (m.from_location_id = ${q.locationId}::uuid or m.to_location_id = ${q.locationId}::uuid)
    order by m.at desc, m.created_at desc
    limit ${q.limit ?? 200}`);
  return rowsOf<{
    id: string;
    at: string | Date;
    qty: number;
    reason: string;
    ref_type: string | null;
    ref_id: string | null;
    from_location_id: string | null;
    to_location_id: string | null;
    batch_code: string | null;
    from_name: string | null;
    to_name: string | null;
    by_name: string | null;
  }>(res).map((r) => {
    const incoming = r.to_location_id === q.locationId;
    return {
      id: r.id,
      at: new Date(r.at),
      change: incoming ? Number(r.qty) : -Number(r.qty),
      reason: r.reason,
      refType: r.ref_type,
      refId: r.ref_id,
      batchCode: r.batch_code,
      other: incoming ? r.from_name : r.to_name,
      by: r.by_name,
    };
  });
}

/** Units of an item at a place split by batch, oldest batch first. */
export async function cellBatches(db: Conn, q: { itemType: ItemType; itemId: string; locationId: string }) {
  const res = await db.execute(sql`
    select sl.batch_id, b.code, b.filled_on, sl.qty from stock_levels sl left join batches b on b.id = sl.batch_id
    where sl.item_type = ${q.itemType} and sl.item_id = ${q.itemId}::uuid and sl.location_id = ${q.locationId}::uuid and sl.qty <> 0
    order by b.filled_on nulls first, b.code nulls first`);
  return rowsOf<{ batch_id: string | null; code: string | null; qty: number }>(res).map((r) => ({ batchId: r.batch_id, code: r.code, qty: Number(r.qty) }));
}

// ---------- Locations ----------

export const PLACE_TYPES = LOCATION_TYPES.filter((t) => !isSystemType(t)) as Exclude<LocationType, "qc_hold" | "write_off" | "buyer" | "transit">[];

export const locationInputSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{3,30}$/, "Code: 3 to 30 capital letters, numbers or dashes"),
  type: z.enum(PLACE_TYPES as [string, ...string[]]),
  name: z.string().trim().min(2).max(120),
  nameMr: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => v || null),
  address: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => v || null),
});
export type LocationInput = z.input<typeof locationInputSchema>;

export async function listLocations(db: Conn, opts: { includeSystem?: boolean; includeClosed?: boolean } = {}) {
  const [locs, staff, devs, levels] = await Promise.all([
    db.select().from(locations).where(isNull(locations.deletedAt)).orderBy(asc(locations.code)),
    db
      .select({ id: users.id, name: users.name, role: users.role, locationIds: users.locationIds })
      .from(users)
      .where(and(eq(users.active, true), isNull(users.deletedAt))),
    db.select({ locationId: devices.locationId, revokedAt: devices.revokedAt }).from(devices),
    stockLevels(db),
  ]);
  return locs
    .filter((l) => (opts.includeSystem || !isSystemType(l.type)) && (opts.includeClosed || !l.closedAt))
    .map((l) => ({
      ...l,
      system: isSystemType(l.type),
      staff: staff.filter((u) => u.locationIds.includes(l.id)).map((u) => ({ id: u.id, name: u.name, role: u.role })),
      devices: devs.filter((d) => d.locationId === l.id && !d.revokedAt).length,
      packUnits: levels.filter((s) => s.locationId === l.id && s.itemType === "pack").reduce((s, r) => s + r.qty, 0),
      otherUnits: levels.filter((s) => s.locationId === l.id && s.itemType !== "pack").reduce((s, r) => s + r.qty, 0),
    }));
}

/** Add a place, or change one. System places can't be changed here. */
export async function saveLocation(db: Db, actor: SessionUser, input: LocationInput, id?: string) {
  requirePermission(actor, "locations:write");
  const v = locationInputSchema.parse(input);
  const [clash] = await db.select({ id: locations.id }).from(locations).where(eq(locations.code, v.code)).limit(1);
  if (clash && clash.id !== id) throw new TransferError(`The code ${v.code} is already used by another place.`);
  if (id) {
    const [before] = await db.select().from(locations).where(eq(locations.id, id)).limit(1);
    if (!before) throw new TransferError("That place doesn't exist.");
    if (isSystemType(before.type)) throw new TransferError("System places can't be changed.");
    const [after] = await db
      .update(locations)
      .set({ ...v, type: v.type as LocationType, updatedAt: new Date() })
      .where(eq(locations.id, id))
      .returning();
    await writeAudit(db, { userId: actor.id, entity: "location", entityId: id, action: "updated", before, after });
    return after!;
  }
  const [row] = await db
    .insert(locations)
    .values({ ...v, type: v.type as LocationType })
    .returning();
  await writeAudit(db, { userId: actor.id, entity: "location", entityId: row!.id, action: "created", after: row });
  return row!;
}

/** Close a place. Refused while it holds stock or has a transfer on the way. */
export async function closeLocation(db: Db, actor: SessionUser, id: string) {
  requirePermission(actor, "locations:write");
  return withStockLock(db, async (tx) => {
    const [loc] = await tx.select().from(locations).where(eq(locations.id, id)).limit(1);
    if (!loc) throw new TransferError("That place doesn't exist.");
    if (isSystemType(loc.type)) throw new TransferError("System places can't be closed.");
    if (loc.closedAt) return loc;
    const held = (await stockLevels(tx, { locationIds: [id] })).reduce((s, r) => s + Math.abs(r.qty), 0);
    if (held > 0) throw new TransferError(`${loc.name} still holds ${held} units. Transfer them out or write them off first.`);
    const open = await tx
      .select({ number: transfers.number })
      .from(transfers)
      .where(and(inArray(transfers.status, ["draft", "sent"]), sql`(${transfers.fromLocationId} = ${id} or ${transfers.toLocationId} = ${id})`));
    if (open.length) throw new TransferError(`Finish or cancel transfer ${open.map((t) => t.number).join(", ")} first.`);
    const [after] = await tx.update(locations).set({ closedAt: new Date(), updatedAt: new Date() }).where(eq(locations.id, id)).returning();
    await writeAudit(tx, { userId: actor.id, entity: "location", entityId: id, action: "closed", before: loc, after });
    return after!;
  });
}

export async function reopenLocation(db: Db, actor: SessionUser, id: string) {
  requirePermission(actor, "locations:write");
  const [after] = await db.update(locations).set({ closedAt: null, updatedAt: new Date() }).where(eq(locations.id, id)).returning();
  if (!after) throw new TransferError("That place doesn't exist.");
  await writeAudit(db, { userId: actor.id, entity: "location", entityId: id, action: "reopened", after });
  return after;
}

// ---------- Transfers ----------

export const transferLineSchema = z.object({
  itemType: z.enum(["pack", "component"]),
  itemId: z.string().uuid(),
  qty: z.number().int().min(1).max(1_000_000),
});
export const transferInputSchema = z.object({
  fromLocationId: z.string().uuid(),
  toLocationId: z.string().uuid(),
  lines: z.array(transferLineSchema).min(1, "Add at least one line.").max(100),
  note: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => v || null),
});
export type TransferInput = z.input<typeof transferInputSchema>;

async function placeForTransfer(tx: Conn, id: string, side: "from" | "to") {
  const loc = await openLocation(tx, id).catch(() => {
    throw new TransferError(side === "from" ? "The sending place is closed or doesn't exist." : "The receiving place is closed or doesn't exist.");
  });
  if (isSystemType(loc.type)) throw new TransferError("Transfers go between real places, not system ones.");
  return loc;
}

async function nextTransferNumber(tx: Conn, at: Date) {
  const res = await tx.execute(sql`select count(*)::int as n from transfers where number like ${dailyNumber("TR", at, 0).slice(0, -3) + "%"}`);
  const n = Number(rowsOf<{ n: number }>(res)[0]?.n ?? 0);
  return dailyNumber("TR", at, n + 1);
}

/** Merge lines that name the same item, so a draft lists each item once. */
function mergeLines(lines: z.infer<typeof transferLineSchema>[]) {
  const out = new Map<string, z.infer<typeof transferLineSchema>>();
  for (const l of lines) {
    const key = `${l.itemType}:${l.itemId}`;
    const prev = out.get(key);
    out.set(key, prev ? { ...prev, qty: prev.qty + l.qty } : { ...l });
  }
  return [...out.values()];
}

/** Save a draft transfer. Nothing moves until it's sent. */
export async function createTransfer(db: Db, actor: SessionUser, input: TransferInput) {
  requirePermission(actor, "stock:write");
  const v = transferInputSchema.parse(input);
  if (v.fromLocationId === v.toLocationId) throw new TransferError("Pick two different places.");
  return withStockLock(db, async (tx) => {
    await placeForTransfer(tx, v.fromLocationId, "from");
    await placeForTransfer(tx, v.toLocationId, "to");
    const lines = mergeLines(v.lines);
    await checkItemsExist(tx, lines);
    const now = new Date();
    const [row] = await tx
      .insert(transfers)
      .values({
        number: await nextTransferNumber(tx, now),
        fromLocationId: v.fromLocationId,
        toLocationId: v.toLocationId,
        status: "draft",
        linesJson: lines.map((l) => ({ itemType: l.itemType, itemId: l.itemId, qty: l.qty })),
        note: v.note,
        createdBy: actor.id === "00000000-0000-0000-0000-000000000000" ? null : actor.id,
      })
      .returning();
    await writeAudit(tx, { userId: actor.id, entity: "transfer", entityId: row!.id, action: "created", after: row });
    return row!;
  });
}

async function checkItemsExist(tx: Conn, lines: { itemType: string; itemId: string }[]) {
  const packIds = lines.filter((l) => l.itemType === "pack").map((l) => l.itemId);
  const compIds = lines.filter((l) => l.itemType === "component").map((l) => l.itemId);
  const [p, c] = await Promise.all([
    packIds.length ? tx.select({ id: packs.id }).from(packs).where(inArray(packs.id, packIds)) : Promise.resolve([]),
    compIds.length ? tx.select({ id: components.id }).from(components).where(inArray(components.id, compIds)) : Promise.resolve([]),
  ]);
  if (p.length !== new Set(packIds).size || c.length !== new Set(compIds).size) throw new TransferError("One of the items doesn't exist.");
}

async function itemNames(tx: Conn, lines: { itemType: string; itemId: string }[]) {
  const packIds = lines.filter((l) => l.itemType === "pack").map((l) => l.itemId);
  const compIds = lines.filter((l) => l.itemType !== "pack").map((l) => l.itemId);
  const [p, c] = await Promise.all([
    packIds.length ? tx.select({ id: packs.id, name: packs.nameEn }).from(packs).where(inArray(packs.id, packIds)) : Promise.resolve([]),
    compIds.length ? tx.select({ id: components.id, name: components.nameEn }).from(components).where(inArray(components.id, compIds)) : Promise.resolve([]),
  ]);
  return new Map([...p, ...c].map((r) => [r.id, r.name]));
}

async function loadTransfer(tx: Conn, id: string, lock = false) {
  const q = tx.select().from(transfers).where(eq(transfers.id, id)).limit(1);
  const [row] = lock ? await q.for("update") : await q;
  if (!row) throw new TransferError("That transfer doesn't exist.");
  return row;
}

/**
 * Send a draft: the stock leaves the sending place, oldest batch first, and waits in transit.
 * The lines are saved split by batch so the receiving side knows which batch it got.
 */
export async function dispatchTransfer(db: Db, actor: SessionUser, id: string) {
  requirePermission(actor, "stock:write");
  return withStockLock(db, async (tx) => {
    const t = await loadTransfer(tx, id, true);
    if (t.status !== "draft") throw new TransferError(`Transfer ${t.number} was already ${t.status === "cancelled" ? "cancelled" : "sent"}.`);
    await placeForTransfer(tx, t.fromLocationId, "from");
    await placeForTransfer(tx, t.toLocationId, "to");
    const sys = await systemLocations(tx);
    const names = await itemNames(tx, t.linesJson);
    const split: TransferLine[] = [];
    const short: string[] = [];
    for (const l of t.linesJson) {
      try {
        const parts = await allocateFifo(tx, { itemType: l.itemType as ItemType, itemId: l.itemId, locationId: t.fromLocationId, qty: l.qty, label: names.get(l.itemId) ?? "that item" });
        for (const part of parts) split.push({ itemType: l.itemType, itemId: l.itemId, batchId: part.batchId, qty: part.qty });
      } catch (e) {
        if (e instanceof Error && e.name === "StockError") short.push(e.message.replace(" on hand there", "").replace(/\.$/, ""));
        else throw e;
      }
    }
    if (short.length) throw new TransferError(`Not enough stock at the sending place: ${short.join("; ")}.`);
    const moves: Movement[] = split.map((l) => ({
      itemType: l.itemType as ItemType,
      itemId: l.itemId,
      batchId: l.batchId ?? null,
      from: t.fromLocationId,
      to: sys.transit,
      qty: l.qty,
      reason: "transfer_out",
      refType: "transfer",
      refId: t.id,
      userId: actor.id,
    }));
    await recordMovements(tx, moves);
    const [after] = await tx
      .update(transfers)
      .set({ status: "sent", sentAt: new Date(), linesJson: split, updatedAt: new Date() })
      .where(eq(transfers.id, id))
      .returning();
    await writeAudit(tx, { userId: actor.id, entity: "transfer", entityId: id, action: "sent", before: t, after });
    return after!;
  });
}

export const receiptSchema = z.object({
  lines: z.array(z.object({ receivedQty: z.number().int().min(0), damagedQty: z.number().int().min(0).default(0) })),
  note: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => v || null),
});
export type ReceiptInput = z.input<typeof receiptSchema>;

/** Staff at the receiving place (from the Android app) or the stock team can take a delivery in. */
function canReceive(actor: SessionUser, toLocationId: string) {
  if (can(actor.role, "stock:write")) return true;
  return can(actor.role, "counter:sell") && actor.locationIds.includes(toLocationId);
}

/**
 * Take a sent transfer in. What arrived goes to the receiving place; broken units and
 * units that never arrived go to write-off, and a note is needed for either.
 */
export async function receiveTransfer(db: Db, actor: SessionUser, id: string, input: ReceiptInput) {
  const v = receiptSchema.parse(input);
  return withStockLock(db, async (tx) => {
    const t = await loadTransfer(tx, id, true);
    if (!canReceive(actor, t.toLocationId)) throw new AuthError("Your login isn't allowed to do that.");
    if (t.status !== "sent") throw new TransferError(`Transfer ${t.number} isn't waiting to be received.`);
    if (v.lines.length !== t.linesJson.length) throw new TransferError("Enter what arrived for every line.");
    const sys = await systemLocations(tx);
    const moves: Movement[] = [];
    let missing = 0;
    const lines: TransferLine[] = t.linesJson.map((l, i) => {
      const r = v.lines[i]!;
      if (r.receivedQty + r.damagedQty > l.qty) throw new TransferError(`Line ${i + 1}: more units entered than were sent (${l.qty}).`);
      const shortQty = l.qty - r.receivedQty - r.damagedQty;
      missing += shortQty + r.damagedQty;
      const base = { itemType: l.itemType as ItemType, itemId: l.itemId, batchId: l.batchId ?? null, from: sys.transit, refType: "transfer", refId: t.id, userId: actor.id };
      if (r.receivedQty) moves.push({ ...base, to: t.toLocationId, qty: r.receivedQty, reason: "transfer_in" });
      if (r.damagedQty) moves.push({ ...base, to: sys.writeOff, qty: r.damagedQty, reason: "transfer_damaged" });
      if (shortQty) moves.push({ ...base, to: sys.writeOff, qty: shortQty, reason: "transfer_short" });
      return { ...l, receivedQty: r.receivedQty, damagedQty: r.damagedQty };
    });
    if (missing > 0 && !v.note) throw new TransferError("Some units are broken or missing; add a note saying what happened.");
    await recordMovements(tx, moves);
    const [after] = await tx
      .update(transfers)
      .set({
        status: "received",
        receivedAt: new Date(),
        receivedBy: actor.id === "00000000-0000-0000-0000-000000000000" ? null : actor.id,
        linesJson: lines,
        note: v.note ? [t.note, `On receipt: ${v.note}`].filter(Boolean).join("\n") : t.note,
        updatedAt: new Date(),
      })
      .where(eq(transfers.id, id))
      .returning();
    await writeAudit(tx, { userId: actor.id, entity: "transfer", entityId: id, action: "received", before: t, after });
    return after!;
  });
}

/** Cancel a draft, or call back a sent transfer: its stock goes back to the sending place. */
export async function cancelTransfer(db: Db, actor: SessionUser, id: string) {
  requirePermission(actor, "stock:write");
  return withStockLock(db, async (tx) => {
    const t = await loadTransfer(tx, id, true);
    if (t.status === "received") throw new TransferError(`Transfer ${t.number} was already received; send a new transfer back instead.`);
    if (t.status === "cancelled") return t;
    if (t.status === "sent") {
      const sys = await systemLocations(tx);
      await recordMovements(
        tx,
        t.linesJson.map((l) => ({
          itemType: l.itemType as ItemType,
          itemId: l.itemId,
          batchId: l.batchId ?? null,
          from: sys.transit,
          to: t.fromLocationId,
          qty: l.qty,
          reason: "transfer_returned",
          refType: "transfer",
          refId: t.id,
          userId: actor.id,
        })),
      );
    }
    const [after] = await tx.update(transfers).set({ status: "cancelled", updatedAt: new Date() }).where(eq(transfers.id, id)).returning();
    await writeAudit(tx, { userId: actor.id, entity: "transfer", entityId: id, action: "cancelled", before: t, after });
    return after!;
  });
}

export async function listTransfers(db: Conn, f: { status?: string; locationId?: string; limit?: number } = {}) {
  const where = [];
  if (f.status) where.push(eq(transfers.status, f.status as (typeof transfers.status.enumValues)[number]));
  if (f.locationId) where.push(sql`(${transfers.fromLocationId} = ${f.locationId} or ${transfers.toLocationId} = ${f.locationId})`);
  const rows = await db
    .select()
    .from(transfers)
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(transfers.createdAt))
    .limit(f.limit ?? 200);
  const locs = new Map((await db.select({ id: locations.id, name: locations.name }).from(locations)).map((l) => [l.id, l.name]));
  return rows.map((t) => ({
    id: t.id,
    number: t.number,
    status: t.status,
    from: locs.get(t.fromLocationId) ?? "?",
    to: locs.get(t.toLocationId) ?? "?",
    units: t.linesJson.reduce((s, l) => s + l.qty, 0),
    shortfall: t.status === "received" ? t.linesJson.reduce((s, l) => s + (l.qty - (l.receivedQty ?? l.qty)), 0) : null,
    createdAt: t.createdAt,
    sentAt: t.sentAt,
    receivedAt: t.receivedAt,
  }));
}

export async function transferDetail(db: Conn, id: string) {
  const t = await loadTransfer(db, id);
  const names = await itemNames(db, t.linesJson);
  const batchIds = t.linesJson.map((l) => l.batchId).filter((b): b is string => !!b);
  const codes = new Map(
    batchIds.length ? (await db.select({ id: batches.id, code: batches.code }).from(batches).where(inArray(batches.id, batchIds))).map((b) => [b.id, b.code]) : [],
  );
  const locs = await db.select({ id: locations.id, name: locations.name }).from(locations).where(inArray(locations.id, [t.fromLocationId, t.toLocationId]));
  const people = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.id, [t.createdBy, t.receivedBy].filter((x): x is string => !!x).concat(["00000000-0000-0000-0000-000000000000"])));
  const name = (uid: string | null) => people.find((p) => p.id === uid)?.name ?? null;
  return {
    ...t,
    fromName: locs.find((l) => l.id === t.fromLocationId)?.name ?? "?",
    toName: locs.find((l) => l.id === t.toLocationId)?.name ?? "?",
    createdByName: name(t.createdBy),
    receivedByName: name(t.receivedBy),
    lines: t.linesJson.map((l) => ({
      ...l,
      name: names.get(l.itemId) ?? "?",
      batchCode: l.batchId ? (codes.get(l.batchId) ?? null) : null,
    })),
  };
}

/** Items that can go on a transfer from a place: what it holds now, packs first. */
export async function transferableItems(db: Conn, fromLocationId: string) {
  const levels = (await stockLevels(db, { locationIds: [fromLocationId] })).filter((l) => l.itemType !== "bottle");
  const totals = new Map<string, { itemType: ItemType; itemId: string; qty: number }>();
  for (const l of levels) {
    const key = `${l.itemType}:${l.itemId}`;
    const prev = totals.get(key);
    totals.set(key, { itemType: l.itemType, itemId: l.itemId, qty: (prev?.qty ?? 0) + l.qty });
  }
  const list = [...totals.values()].filter((t) => t.qty > 0);
  const names = await itemNames(db, list);
  return list
    .map((t) => ({ ...t, name: names.get(t.itemId) ?? "?" }))
    .sort((a, b) => (a.itemType === b.itemType ? a.name.localeCompare(b.name) : a.itemType === "pack" ? -1 : 1));
}


/** Names for a stock cell's heading: the place and the item. Null if either doesn't exist. */
export async function describeCell(db: Conn, q: { itemType: ItemType; itemId: string; locationId: string }) {
  const [loc] = await db.select({ name: locations.name }).from(locations).where(eq(locations.id, q.locationId)).limit(1);
  const names = await itemNames(db, [{ itemType: q.itemType, itemId: q.itemId }]);
  const item = names.get(q.itemId);
  return loc && item ? { locationName: loc.name, itemName: item } : null;
}
