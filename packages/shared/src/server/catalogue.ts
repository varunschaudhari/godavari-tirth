import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { COMPONENT_KINDS } from "../constants";
import type { Db } from "../db";
import { components, packComponents, packPrices, packs } from "../db/schema";
import { writeAudit } from "./audit";
import type { SessionUser } from "./auth";
import { requirePermission } from "./guard";
import { rowsOf } from "./home";
import { onHand, recordMovements, StockError, systemLocations, withStockLock } from "./stock";

const optionalText = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((v) => (v ? v : null));

export const sellsOnSchema = z.object({
  indiaShop: z.boolean(),
  abroadShop: z.boolean(),
  counter: z.boolean(),
  stall: z.boolean(),
  amazon: z.boolean(),
  flipkart: z.boolean(),
  meesho: z.boolean(),
  indiaShopFamilyOnly: z.boolean().optional(),
});

export const packInputSchema = z.object({
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{3,40}$/, "SKU: 3 to 40 capital letters, numbers or dashes"),
  nameEn: z.string().trim().min(2).max(120),
  nameMr: z.string().trim().min(1).max(120),
  nameHi: z.string().trim().min(1).max(120),
  descriptionEn: optionalText,
  hsn: z
    .string()
    .trim()
    .regex(/^(\d{4}|\d{6}|\d{8})?$/, "HSN is 4, 6 or 8 digits")
    .optional()
    .transform((v) => v || null),
  gstRate: z
    .number()
    .min(0)
    .max(28)
    .nullish()
    .transform((v) => (v === null || v === undefined ? null : String(v))),
  weightG: z.number().int().min(1).max(50_000).nullish(),
  customsDescription: optionalText,
  hsCode: optionalText,
  minOnlineQty: z.number().int().min(1).max(100),
  isPreorder: z.boolean(),
  quoteOnly: z.boolean(),
  sellsOn: sellsOnSchema,
  imagePath: optionalText,
  sortOrder: z.number().int().min(0).max(999),
  active: z.boolean(),
});
export type PackInput = z.input<typeof packInputSchema>;

export class CatalogueError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CatalogueError";
  }
}

/** Add a pack (id null) or save changes to one. Prices change only through approvals. */
export async function savePack(db: Db, actor: SessionUser, id: string | null, input: PackInput) {
  requirePermission(actor, "catalogue:write");
  const v = packInputSchema.parse(input);
  const dupe = await db
    .select({ id: packs.id })
    .from(packs)
    .where(id ? and(eq(packs.sku, v.sku), ne(packs.id, id)) : eq(packs.sku, v.sku))
    .limit(1);
  if (dupe.length) throw new CatalogueError(`Another pack already uses SKU ${v.sku}.`);
  if (!id) {
    const [row] = await db.insert(packs).values(v).returning();
    if (!row) throw new Error("Pack not created");
    await writeAudit(db, { userId: actor.id, entity: "pack", entityId: row.id, action: "created", after: row });
    return row;
  }
  const [before] = await db.select().from(packs).where(eq(packs.id, id)).limit(1);
  if (!before) throw new CatalogueError("That pack doesn't exist.");
  const [row] = await db
    .update(packs)
    .set({ ...v, updatedAt: new Date() })
    .where(eq(packs.id, id))
    .returning();
  await writeAudit(db, { userId: actor.id, entity: "pack", entityId: id, action: "updated", before, after: row });
  return row!;
}

export const bomLineSchema = z.object({ componentId: z.string().uuid(), qty: z.number().positive().max(1000) });

/** Replace a pack's bill of materials. A pack that holds water needs exactly one bottle line. */
export async function setPackBom(db: Db, actor: SessionUser, packId: string, lines: z.input<typeof bomLineSchema>[]) {
  requirePermission(actor, "catalogue:write");
  const parsed = z.array(bomLineSchema).parse(lines);
  const ids = new Set(parsed.map((l) => l.componentId));
  if (ids.size !== parsed.length) throw new CatalogueError("Each packing material can appear only once.");
  const comps = parsed.length
    ? await db
        .select({ id: components.id, kind: components.kind })
        .from(components)
        .where(sql`${components.id} in (${sql.join([...ids].map((i) => sql`${i}::uuid`), sql`, `)})`)
    : [];
  if (comps.length !== ids.size) throw new CatalogueError("One of the packing materials doesn't exist.");
  const bottles = parsed.filter((l) => comps.find((c) => c.id === l.componentId)?.kind === "bottle");
  if (bottles.length > 1) throw new CatalogueError("A pack can hold bottles of one size only, so it needs one bottle line.");
  if (bottles[0] && !Number.isInteger(bottles[0].qty)) throw new CatalogueError("Bottles must be a whole number.");
  const before = await db.select().from(packComponents).where(eq(packComponents.packId, packId));
  await db.transaction(async (tx) => {
    await tx.delete(packComponents).where(eq(packComponents.packId, packId));
    if (parsed.length) {
      await tx.insert(packComponents).values(parsed.map((l) => ({ packId, componentId: l.componentId, qty: String(l.qty) })));
    }
    await writeAudit(tx, { userId: actor.id, entity: "pack", entityId: packId, action: "bom_changed", before, after: parsed });
  });
}

export async function packBom(db: Db, packId: string) {
  return db
    .select({
      componentId: packComponents.componentId,
      qty: packComponents.qty,
      sku: components.sku,
      nameEn: components.nameEn,
      nameMr: components.nameMr,
      nameHi: components.nameHi,
      kind: components.kind,
      volumeMl: components.volumeMl,
    })
    .from(packComponents)
    .innerJoin(components, eq(components.id, packComponents.componentId))
    .where(eq(packComponents.packId, packId))
    .orderBy(asc(components.kind), asc(components.sku));
}

export type CurrentPrice = {
  packId: string;
  channel: string;
  currency: string;
  country: string | null;
  price: number;
  validFrom: Date;
};

/** The price in force now for every pack, channel, currency and country (latest row wins). */
export async function currentPrices(db: Db, packId?: string, now = new Date()): Promise<CurrentPrice[]> {
  const res = await db.execute(sql`
    select distinct on (pack_id, channel, currency, coalesce(country, ''))
      pack_id, channel, currency, country, price, valid_from
    from ${packPrices}
    where valid_from <= ${now.toISOString()}::timestamptz ${packId ? sql`and pack_id = ${packId}::uuid` : sql``}
    order by pack_id, channel, currency, coalesce(country, ''), valid_from desc, created_at desc`);
  return rowsOf<{ pack_id: string; channel: string; currency: string; country: string | null; price: number | string; valid_from: string | Date }>(
    res,
  ).map((r) => ({
    packId: r.pack_id,
    channel: r.channel,
    currency: r.currency,
    country: r.country,
    price: Number(r.price),
    validFrom: new Date(r.valid_from),
  }));
}

/** Packs for the catalogue list, with the base India price. */
export async function listPacks(db: Db) {
  const [rows, prices] = await Promise.all([
    db.select().from(packs).where(isNull(packs.deletedAt)).orderBy(asc(packs.sortOrder), asc(packs.nameEn)),
    currentPrices(db),
  ]);
  return rows.map((p) => ({
    ...p,
    basePrice: prices.find((x) => x.packId === p.id && x.channel === "base" && x.currency === "INR" && !x.country)?.price ?? null,
  }));
}

// ---------- Packing materials ----------

export const componentInputSchema = z.object({
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{3,40}$/, "SKU: 3 to 40 capital letters, numbers or dashes"),
  nameEn: z.string().trim().min(2).max(120),
  nameMr: z.string().trim().min(1).max(120),
  nameHi: z.string().trim().min(1).max(120),
  kind: z.enum(COMPONENT_KINDS),
  volumeMl: z.number().int().min(1).max(5000).nullish(),
  unit: z.string().trim().min(1).max(20).default("pcs"),
  reorderPoint: z.number().int().min(0).max(1_000_000),
  active: z.boolean().default(true),
});
export type ComponentInput = z.input<typeof componentInputSchema>;

export async function saveComponent(db: Db, actor: SessionUser, id: string | null, input: ComponentInput) {
  requirePermission(actor, "materials:write");
  const v = componentInputSchema.parse(input);
  if (v.kind === "bottle" && !v.volumeMl) throw new CatalogueError("Give the bottle's size in ml.");
  const dupe = await db
    .select({ id: components.id })
    .from(components)
    .where(id ? and(eq(components.sku, v.sku), ne(components.id, id)) : eq(components.sku, v.sku))
    .limit(1);
  if (dupe.length) throw new CatalogueError(`Another material already uses SKU ${v.sku}.`);
  if (!id) {
    const [row] = await db.insert(components).values(v).returning();
    await writeAudit(db, { userId: actor.id, entity: "component", entityId: row!.id, action: "created", after: row });
    return row!;
  }
  const [before] = await db.select().from(components).where(eq(components.id, id)).limit(1);
  if (!before) throw new CatalogueError("That material doesn't exist.");
  const [row] = await db
    .update(components)
    .set({ ...v, updatedAt: new Date() })
    .where(eq(components.id, id))
    .returning();
  await writeAudit(db, { userId: actor.id, entity: "component", entityId: id, action: "updated", before, after: row });
  return row!;
}

/** Packing materials arrive at the Nashik unit. */
export async function receiveComponent(db: Db, actor: SessionUser, componentId: string, qty: number, note?: string) {
  requirePermission(actor, "materials:write");
  if (!Number.isInteger(qty) || qty <= 0) throw new StockError("Enter how many arrived, as a whole number.");
  await withStockLock(db, async (tx) => {
    const sys = await systemLocations(tx);
    await recordMovements(tx, [{ itemType: "component", itemId: componentId, to: sys.unit, qty, reason: "received", userId: actor.id }]);
    await writeAudit(tx, {
      userId: actor.id,
      entity: "component",
      entityId: componentId,
      action: "received",
      after: { qty, note: note ?? null },
    });
  });
}

/**
 * Correct the count at the Nashik unit. A negative change goes to write-off with the reason,
 * so lost or damaged material stays traceable.
 */
export async function adjustComponent(db: Db, actor: SessionUser, componentId: string, change: number, reason: string) {
  requirePermission(actor, "materials:write");
  if (!Number.isInteger(change) || change === 0) throw new StockError("Enter the change as a whole number, like 10 or -5.");
  const why = reason.trim();
  if (why.length < 3) throw new StockError("Say why the count changed.");
  await withStockLock(db, async (tx) => {
    const sys = await systemLocations(tx);
    if (change < 0) {
      const have = await onHand(tx, { itemType: "component", itemId: componentId, locationId: sys.unit });
      if (have + change < 0) throw new StockError(`Only ${have} on hand, so it can't go down by ${-change}.`);
      await recordMovements(tx, [
        { itemType: "component", itemId: componentId, from: sys.unit, to: sys.writeOff, qty: -change, reason: "adjust", userId: actor.id },
      ]);
    } else {
      await recordMovements(tx, [{ itemType: "component", itemId: componentId, to: sys.unit, qty: change, reason: "adjust", userId: actor.id }]);
    }
    await writeAudit(tx, {
      userId: actor.id,
      entity: "component",
      entityId: componentId,
      action: "adjusted",
      after: { change, reason: why },
    });
  });
}

/** Materials with stock at the Nashik unit, use per week (last 4 weeks of packing) and reorder flag. */
export async function materialsOverview(db: Db) {
  const sys = await systemLocations(db);
  const [rows, stock, used] = await Promise.all([
    db.select().from(components).where(isNull(components.deletedAt)).orderBy(asc(components.kind), asc(components.sku)),
    db.execute(sql`select item_id, sum(qty)::int as qty from stock_levels where item_type = 'component' and location_id = ${sys.unit}::uuid group by item_id`),
    db.execute(sql`
      select item_id, sum(qty)::int as qty from stock_movements
      where item_type in ('component', 'bottle') and reason in ('used_in_packing', 'filled') and at > now() - interval '28 days'
      group by item_id`),
  ]);
  const onHandBy = new Map(rowsOf<{ item_id: string; qty: number }>(stock).map((r) => [r.item_id, Number(r.qty)]));
  const usedBy = new Map(rowsOf<{ item_id: string; qty: number }>(used).map((r) => [r.item_id, Number(r.qty)]));
  return rows.map((c) => {
    const qty = onHandBy.get(c.id) ?? 0;
    const perWeek = Math.round(((usedBy.get(c.id) ?? 0) / 4) * 10) / 10;
    return { ...c, onHand: qty, usePerWeek: perWeek, belowReorder: qty < c.reorderPoint };
  });
}
