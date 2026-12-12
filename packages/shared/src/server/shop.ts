import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db";
import { batchCollections, batches, collections, customers, quotes } from "../db/schema";
import { BATCH_CODE_RE } from "../codes";
import { normalisePhone } from "./auth";

/** Batch lookup on the shop: what a buyer may see about the code on their bottle. Nothing internal. */
export async function batchLookup(db: Db, rawCode: string) {
  const code = rawCode.trim().toUpperCase();
  if (!BATCH_CODE_RE.test(code)) return null;
  const [b] = await db.select().from(batches).where(and(eq(batches.code, code), isNull(batches.deletedAt))).limit(1);
  if (!b) return null;
  const cols = await db
    .select({ at: collections.collectedAt, place: collections.place, bathDay: collections.bathDay })
    .from(batchCollections)
    .innerJoin(collections, eq(collections.id, batchCollections.collectionId))
    .where(eq(batchCollections.batchId, b.id));
  return {
    code: b.code,
    filledOn: b.filledOn,
    qcStatus: b.qcStatus,
    bathDay: b.bathDay,
    labReportUrl: b.qcStatus === "passed" ? b.labReportUrl : null,
    collections: cols.map((c) => ({ date: c.at, place: c.place, bathDay: c.bathDay })),
  };
}

export const corporateQuoteSchema = z.object({
  company: z.string().trim().min(2, "Write the company name.").max(120),
  name: z.string().trim().min(2, "Write your name.").max(80),
  phone: z.string().trim().min(10, "Write a mobile number."),
  email: z.union([z.literal(""), z.string().trim().email("Email looks wrong.")]).optional(),
  boxes: z.number().int().min(25, "The minimum order is 25 boxes.").max(100_000),
  wantsLogo: z.boolean().default(false),
  neededBy: z.string().trim().max(40).optional(),
  note: z.string().trim().max(1000).optional(),
});
export type CorporateQuoteInput = z.input<typeof corporateQuoteSchema>;

/** The corporate gifting form. Stored as a quote request for the team to price and answer. */
export async function requestCorporateQuote(db: Db, raw: CorporateQuoteInput) {
  const input = corporateQuoteSchema.parse(raw);
  const phone = normalisePhone(input.phone);
  return db.transaction(async (tx) => {
    let [c] = await tx.select().from(customers).where(eq(customers.phone, phone)).limit(1);
    if (!c) {
      [c] = await tx
        .insert(customers)
        .values({ phone, name: input.name, email: input.email || null, source: "corporate", language: "en" })
        .returning();
    }
    const [q] = await tx
      .insert(quotes)
      .values({
        customerId: c!.id,
        status: "requested",
        linesJson: { company: input.company, contactName: input.name, email: input.email || null, boxes: input.boxes, wantsLogo: input.wantsLogo, neededBy: input.neededBy ?? null, note: input.note ?? null },
      })
      .returning();
    return q!;
  });
}
