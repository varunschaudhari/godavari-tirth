import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "../db";
import { locations, stockMovements } from "../db/schema";
import { rowsOf } from "./home";

export type ItemType = "pack" | "component" | "bottle";
/** A database or a transaction: anything that can run queries. */
export type Conn = Pick<Db, "select" | "insert" | "update" | "delete" | "execute">;

export class StockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StockError";
  }
}

export const SYSTEM_CODES = {
  unit: "NSK-UNIT",
  qcHold: "QC-HOLD",
  writeOff: "WRITE-OFF",
  transit: "IN-TRANSIT",
} as const;

/** The ids of the system locations (Nashik unit, QC hold, write-off, in transit). */
export async function systemLocations(db: Conn): Promise<Record<keyof typeof SYSTEM_CODES, string>> {
  const rows = await db
    .select({ id: locations.id, code: locations.code })
    .from(locations)
    .where(inArray(locations.code, Object.values(SYSTEM_CODES)));
  const byCode = new Map(rows.map((r) => [r.code, r.id]));
  const out = {} as Record<keyof typeof SYSTEM_CODES, string>;
  for (const [key, code] of Object.entries(SYSTEM_CODES) as [keyof typeof SYSTEM_CODES, string][]) {
    const id = byCode.get(code);
    if (!id) throw new StockError(`System location ${code} is missing; run the seed.`);
    out[key] = id;
  }
  return out;
}

export async function openLocation(db: Conn, id: string) {
  const [loc] = await db
    .select()
    .from(locations)
    .where(and(eq(locations.id, id), isNull(locations.closedAt), isNull(locations.deletedAt)))
    .limit(1);
  if (!loc) throw new StockError("That location is closed or doesn't exist.");
  return loc;
}

/**
 * Stock-changing work runs in one transaction that holds a lock, so two people
 * can't both take the last unit.
 */
export async function withStockLock<T>(db: Db, fn: (tx: Conn) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(4711)`);
    return fn(tx as unknown as Conn);
  });
}

export type LevelRow = { itemType: ItemType; itemId: string; batchId: string | null; locationId: string; qty: number };

/** Stock on hand from the stock_levels view, filtered. Rows with zero are left out. */
export async function stockLevels(
  db: Conn,
  f: { itemType?: ItemType; itemIds?: string[]; locationIds?: string[]; batchId?: string | null } = {},
): Promise<LevelRow[]> {
  const where = [sql`qty <> 0`];
  if (f.itemType) where.push(sql`item_type = ${f.itemType}`);
  if (f.itemIds?.length) where.push(sql`item_id in (${sql.join(f.itemIds.map((i) => sql`${i}::uuid`), sql`, `)})`);
  if (f.locationIds?.length) where.push(sql`location_id in (${sql.join(f.locationIds.map((i) => sql`${i}::uuid`), sql`, `)})`);
  if (f.batchId !== undefined) where.push(f.batchId === null ? sql`batch_id is null` : sql`batch_id = ${f.batchId}::uuid`);
  const res = await db.execute(
    sql`select item_type, item_id, batch_id, location_id, qty from stock_levels where ${sql.join(where, sql` and `)}`,
  );
  return rowsOf<{ item_type: ItemType; item_id: string; batch_id: string | null; location_id: string; qty: number }>(res).map((r) => ({
    itemType: r.item_type,
    itemId: r.item_id,
    batchId: r.batch_id,
    locationId: r.location_id,
    qty: Number(r.qty),
  }));
}

/** Units of one item at one place (all batches unless batchId is given). */
export async function onHand(
  db: Conn,
  q: { itemType: ItemType; itemId: string; locationId: string; batchId?: string | null },
): Promise<number> {
  const rows = await stockLevels(db, { itemType: q.itemType, itemIds: [q.itemId], locationIds: [q.locationId], batchId: q.batchId });
  return rows.reduce((s, r) => s + r.qty, 0);
}

export type Movement = {
  itemType: ItemType;
  itemId: string;
  batchId?: string | null;
  from?: string | null;
  to?: string | null;
  qty: number;
  reason: string;
  refType?: string;
  refId?: string;
  userId: string | null;
  at?: Date;
};

/** Record movements. Quantities are always positive; direction comes from from/to. */
export async function recordMovements(db: Conn, moves: Movement[]) {
  if (moves.length === 0) return;
  for (const m of moves) {
    if (!Number.isInteger(m.qty) || m.qty <= 0) throw new StockError("Quantities must be whole numbers above zero.");
    if (!m.from && !m.to) throw new StockError("A movement needs a from or a to location.");
  }
  await db.insert(stockMovements).values(
    moves.map((m) => ({
      itemType: m.itemType,
      itemId: m.itemId,
      batchId: m.batchId ?? null,
      fromLocationId: m.from ?? null,
      toLocationId: m.to ?? null,
      qty: m.qty,
      reason: m.reason,
      refType: m.refType ?? null,
      refId: m.refId ?? null,
      userId: m.userId === "00000000-0000-0000-0000-000000000000" ? null : m.userId,
      at: m.at ?? new Date(),
    })),
  );
}

/**
 * Take qty of an item from a place, oldest batch first, for items that carry batches.
 * Returns the batch split; throws if there isn't enough.
 */
export async function allocateFifo(
  db: Conn,
  q: { itemType: ItemType; itemId: string; locationId: string; qty: number; label: string },
): Promise<{ batchId: string | null; qty: number }[]> {
  const res = await db.execute(sql`
    select sl.batch_id, sl.qty from stock_levels sl
    left join batches b on b.id = sl.batch_id
    where sl.item_type = ${q.itemType} and sl.item_id = ${q.itemId}::uuid and sl.location_id = ${q.locationId}::uuid and sl.qty > 0
    order by b.filled_on nulls first, b.code nulls first`);
  const rows = rowsOf<{ batch_id: string | null; qty: number }>(res);
  const total = rows.reduce((s, r) => s + Number(r.qty), 0);
  if (total < q.qty) throw new StockError(`Only ${total} of ${q.label} on hand there; ${q.qty} needed.`);
  const out: { batchId: string | null; qty: number }[] = [];
  let left = q.qty;
  for (const r of rows) {
    if (left === 0) break;
    const take = Math.min(left, Number(r.qty));
    out.push({ batchId: r.batch_id, qty: take });
    left -= take;
  }
  return out;
}

/** Units that left a place for a buyer per day, over the last `days` days (for days of cover). */
export async function salesPerDay(db: Conn, days = 28): Promise<Map<string, number>> {
  const res = await db.execute(sql`
    select m.item_id, sum(m.qty)::int as qty from stock_movements m
    where m.item_type = 'pack' and m.reason = 'sale' and m.at > now() - make_interval(days => ${days})
    group by m.item_id`);
  return new Map(rowsOf<{ item_id: string; qty: number }>(res).map((r) => [r.item_id, Number(r.qty) / days]));
}
