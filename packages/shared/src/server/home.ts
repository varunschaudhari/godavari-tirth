import { and, asc, eq, gte, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import type { OrderSource } from "../constants";
import type { Db } from "../db";
import { counterSales, devices, locations, orderItems, orders, packs, partners, partnerSettlements, batches } from "../db/schema";
import { istDate } from "../codes";

/** Start of an IST calendar day as a UTC Date. */
export function istDayStart(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00+05:30`);
}

export type HomeNumbers = {
  yesterday: { date: string; bySource: { source: OrderSource; amount: number; units: number; orders: number }[]; total: number };
  nashikStock: { packId: string; sku: string; name: string; qty: number }[];
  unshipped: { count: number; oldestAt: Date | null };
  partnerDues: { total: number; top: { partnerId: string; name: string; due: number }[] };
  alerts: { qcHolds: number; devicesNotSynced: number };
};

const SOLD_STATUSES = ["paid", "packed", "shipped", "in_transit", "out_for_delivery", "delivered"] as const;

/** The four numbers on admin Home, as the spec asks, plus the alert counts that exist so far. */
export async function homeNumbers(db: Db, now = new Date()): Promise<HomeNumbers> {
  const today = istDate(now);
  const start = istDayStart(istDate(new Date(istDayStart(today).getTime() - 1)));
  const end = istDayStart(today);
  const yesterdayDate = istDate(start);

  // Online and manual orders placed yesterday (test orders left out).
  const orderWhere = and(
    gte(orders.placedAt, start),
    lt(orders.placedAt, end),
    eq(orders.isTest, false),
    inArray(orders.status, [...SOLD_STATUSES]),
    eq(orders.currency, "INR"),
    isNull(orders.deletedAt),
  );
  const orderRows = await db
    .select({ source: orders.source, amount: sql<number>`coalesce(sum(${orders.total}), 0)::bigint`, n: sql<number>`count(*)::int` })
    .from(orders)
    .where(orderWhere)
    .groupBy(orders.source);
  const unitRows = await db
    .select({ source: orders.source, units: sql<number>`coalesce(sum(${orderItems.qty}), 0)::int` })
    .from(orders)
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .where(orderWhere)
    .groupBy(orders.source);
  const unitsBySource = new Map(unitRows.map((r) => [r.source, Number(r.units)]));

  // Counter and stall sales from the Android app.
  const counterRows = await db
    .select({
      type: locations.type,
      amount: sql<number>`coalesce(sum(${counterSales.total}), 0)::bigint`,
      n: sql<number>`count(*)::int`,
      units: sql<number>`coalesce(sum((select sum((l->>'qty')::int) from jsonb_array_elements(${counterSales.linesJson}) l)), 0)::int`,
    })
    .from(counterSales)
    .innerJoin(locations, eq(locations.id, counterSales.locationId))
    .where(and(gte(counterSales.soldAt, start), lt(counterSales.soldAt, end)))
    .groupBy(locations.type);

  const map = new Map<OrderSource, { amount: number; units: number; orders: number }>();
  const add = (source: OrderSource, amount: number, units: number, n: number) => {
    const cur = map.get(source) ?? { amount: 0, units: 0, orders: 0 };
    map.set(source, { amount: cur.amount + Number(amount), units: cur.units + Number(units), orders: cur.orders + Number(n) });
  };
  for (const r of orderRows) add(r.source, r.amount, unitsBySource.get(r.source) ?? 0, r.n);
  for (const r of counterRows) add(r.type === "stall" ? "stall" : "counter", r.amount, r.units, r.n);
  const bySource = [...map.entries()].map(([source, v]) => ({ source, ...v })).sort((a, b) => b.amount - a.amount);

  // Pack stock at the Nashik unit and godown.
  const packRows = await db
    .select({ packId: packs.id, sku: packs.sku, name: packs.nameEn })
    .from(packs)
    .where(and(eq(packs.active, true), isNull(packs.deletedAt)))
    .orderBy(asc(packs.sortOrder));
  const stockRows = await db.execute<{ item_id: string; qty: number }>(sql`
    select sl.item_id, sum(sl.qty)::int as qty
    from stock_levels sl join locations l on l.id = sl.location_id
    where sl.item_type = 'pack' and l.code in ('NSK-UNIT', 'NSK-GODOWN')
    group by sl.item_id`);
  const stockByPack = new Map(rowsOf<{ item_id: string; qty: number }>(stockRows).map((r) => [r.item_id, Number(r.qty)]));
  const nashikStock = packRows.map((p) => ({ ...p, qty: stockByPack.get(p.packId) ?? 0 }));

  const [unshipped] = await db
    .select({ count: sql<number>`count(*)::int`, oldestAt: sql<Date | null>`min(${orders.placedAt})` })
    .from(orders)
    .where(
      and(
        inArray(orders.status, ["paid", "packed"]),
        eq(orders.isTest, false),
        isNull(orders.deletedAt),
        ne(orders.source, "counter"),
        ne(orders.source, "stall"),
      ),
    );

  const dues = await db
    .select({ partnerId: partners.id, name: partners.name, due: sql<number>`coalesce(sum(${partnerSettlements.amountDue}), 0)::bigint` })
    .from(partnerSettlements)
    .innerJoin(partners, eq(partners.id, partnerSettlements.partnerId))
    .where(isNull(partnerSettlements.paidOn))
    .groupBy(partners.id, partners.name)
    .orderBy(sql`3 desc`);

  const [qc] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(batches)
    .where(and(eq(batches.qcStatus, "hold"), lt(batches.createdAt, new Date(now.getTime() - 24 * 3600_000)), isNull(batches.deletedAt)));
  const [dev] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(devices)
    .where(and(isNull(devices.revokedAt), lt(devices.lastSyncAt, new Date(now.getTime() - 2 * 3600_000))));

  return {
    yesterday: { date: yesterdayDate, bySource, total: bySource.reduce((s, r) => s + r.amount, 0) },
    nashikStock,
    unshipped: { count: Number(unshipped?.count ?? 0), oldestAt: unshipped?.oldestAt ? new Date(unshipped.oldestAt) : null },
    partnerDues: {
      total: dues.reduce((s, d) => s + Number(d.due), 0),
      top: dues.slice(0, 5).map((d) => ({ ...d, due: Number(d.due) })),
    },
    alerts: { qcHolds: Number(qc?.n ?? 0), devicesNotSynced: Number(dev?.n ?? 0) },
  };
}

/** db.execute returns an array with postgres-js and { rows } with PGlite. */
export function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  return ((result as { rows?: T[] }).rows ?? []) as T[];
}
