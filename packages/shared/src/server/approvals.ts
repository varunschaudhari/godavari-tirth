import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { CURRENCIES, PRICE_CHANNELS } from "../constants";
import type { Db } from "../db";
import { approvals, packPrices, packs, users } from "../db/schema";
import { writeAudit } from "./audit";
import { AuthError, type SessionUser } from "./auth";
import { requirePermission } from "./guard";

/** One price line: pack, channel, currency, optional destination country, amount in paise or cents. */
export const priceLineSchema = z.object({
  channel: z.enum(PRICE_CHANNELS),
  currency: z.enum(CURRENCIES),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Country must be a 2-letter code like US")
    .nullish()
    .transform((v) => v ?? null),
  price: z.number().int().min(0, "Price can't be negative").max(100_000_000),
});
export type PriceLine = z.infer<typeof priceLineSchema>;

export const pricePayloadSchema = z.object({ packId: z.string().uuid(), lines: z.array(priceLineSchema).min(1) });
export type PricePayload = z.input<typeof pricePayloadSchema>;

export class ApprovalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApprovalError";
  }
}

/** Ask the other owner to confirm a price change. Nothing changes until they approve. */
export async function requestPriceChange(db: Db, actor: SessionUser, input: PricePayload, summary: string) {
  requirePermission(actor, "catalogue:write");
  const payload = pricePayloadSchema.parse(input);
  const [pack] = await db.select({ id: packs.id }).from(packs).where(eq(packs.id, payload.packId)).limit(1);
  if (!pack) throw new ApprovalError("That pack doesn't exist.");
  const [row] = await db
    .insert(approvals)
    .values({ kind: "price", summary, requestedBy: actor.id, payloadJson: payload })
    .returning();
  if (!row) throw new Error("Approval not created");
  await writeAudit(db, { userId: actor.id, entity: "approval", entityId: row.id, action: "requested", after: row });
  return row;
}

export async function listApprovals(db: Db, status: "pending" | "decided" = "pending") {
  const rows = await db
    .select({
      id: approvals.id,
      kind: approvals.kind,
      status: approvals.status,
      summary: approvals.summary,
      requestedBy: approvals.requestedBy,
      requestedByName: users.name,
      approvedBy: approvals.approvedBy,
      decidedAt: approvals.decidedAt,
      createdAt: approvals.createdAt,
      payload: approvals.payloadJson,
    })
    .from(approvals)
    .innerJoin(users, eq(users.id, approvals.requestedBy))
    .orderBy(desc(approvals.createdAt))
    .limit(200);
  return rows.filter((r) => (status === "pending" ? r.status === "pending" : r.status !== "pending"));
}

/**
 * The other owner approves or rejects. Approving applies the change in the same transaction.
 * The person who asked can't approve their own request.
 */
export async function decideApproval(db: Db, actor: SessionUser, id: string, decision: "approve" | "reject", now = new Date()) {
  requirePermission(actor, "approvals:decide");
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(approvals)
      .where(and(eq(approvals.id, id), eq(approvals.status, "pending")))
      .for("update")
      .limit(1);
    if (!row) throw new ApprovalError("This request was already decided or withdrawn.");
    if (row.requestedBy === actor.id) throw new AuthError("The other owner has to confirm this; you can't approve your own request.");
    if (decision === "approve") {
      if (row.kind === "price") {
        const p = pricePayloadSchema.parse(row.payloadJson);
        await tx.insert(packPrices).values(
          p.lines.map((l) => ({
            packId: p.packId,
            channel: l.channel,
            currency: l.currency,
            country: l.country,
            price: l.price,
            validFrom: now,
            createdBy: row.requestedBy,
          })),
        );
      } else {
        throw new ApprovalError(`Approving ${row.kind} requests comes in a later update.`);
      }
    }
    const status = decision === "approve" ? "approved" : "rejected";
    await tx.update(approvals).set({ status, approvedBy: actor.id, decidedAt: now }).where(eq(approvals.id, id));
    await writeAudit(tx, { userId: actor.id, entity: "approval", entityId: id, action: status, before: row });
    return { status };
  });
}

/** The person who asked can withdraw a request that's still waiting. */
export async function cancelApproval(db: Db, actor: SessionUser, id: string) {
  const [row] = await db.select().from(approvals).where(eq(approvals.id, id)).limit(1);
  if (!row || row.status !== "pending") throw new ApprovalError("This request was already decided or withdrawn.");
  if (row.requestedBy !== actor.id) throw new AuthError("Only the person who asked can withdraw this request.");
  await db.update(approvals).set({ status: "cancelled", decidedAt: new Date() }).where(eq(approvals.id, id));
  await writeAudit(db, { userId: actor.id, entity: "approval", entityId: id, action: "cancelled" });
}
