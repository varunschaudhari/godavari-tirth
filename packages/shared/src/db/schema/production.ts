import { index, integer, jsonb, numeric, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { baseColumns, softDelete, ts } from "./common";
import { bathDayEnum, locationTypeEnum, qcStatusEnum, stockItemTypeEnum, transferStatusEnum } from "./enums";

export const locations = pgTable(
  "locations",
  {
    ...baseColumns,
    code: text("code").notNull(),
    type: locationTypeEnum("type").notNull(),
    name: text("name").notNull(),
    nameMr: text("name_mr"),
    address: text("address"),
    partnerId: uuid("partner_id"),
    closedAt: ts("closed_at"),
    ...softDelete,
  },
  (t) => [uniqueIndex("locations_code_uq").on(t.code)],
);

export const collections = pgTable(
  "collections",
  {
    ...baseColumns,
    /** Made on the phone so a collection synced twice is stored once. */
    clientUuid: uuid("client_uuid"),
    collectedAt: ts("collected_at").notNull(),
    place: text("place").notNull(),
    crewLeadId: uuid("crew_lead_id"),
    cans: integer("cans").notNull(),
    litres: numeric("litres", { precision: 10, scale: 2 }).notNull(),
    waterNote: text("water_note"),
    videoUrl: text("video_url"),
    bathDay: bathDayEnum("bath_day"),
    status: text("status").notNull().default("logged"),
    checkedBy: uuid("checked_by"),
    problemNote: text("problem_note"),
    ...softDelete,
  },
  (t) => [uniqueIndex("collections_client_uuid_uq").on(t.clientUuid)],
);

export const batches = pgTable(
  "batches",
  {
    ...baseColumns,
    /** GT-YYMMDD-A */
    code: text("code").notNull(),
    filledOn: text("filled_on").notNull(),
    /** { [componentId of the empty bottle]: count } */
    bottlesBySizeJson: jsonb("bottles_by_size_json").$type<Record<string, number>>().notNull(),
    qcStatus: qcStatusEnum("qc_status").notNull().default("hold"),
    qcDecidedAt: ts("qc_decided_at"),
    qcDecidedBy: uuid("qc_decided_by"),
    labReportUrl: text("lab_report_url"),
    retainSamples: integer("retain_samples").notNull().default(0),
    bathDay: bathDayEnum("bath_day"),
    note: text("note"),
    createdBy: uuid("created_by"),
    ...softDelete,
  },
  (t) => [uniqueIndex("batches_code_uq").on(t.code)],
);

export const batchCollections = pgTable(
  "batch_collections",
  {
    ...baseColumns,
    batchId: uuid("batch_id")
      .notNull()
      .references(() => batches.id),
    collectionId: uuid("collection_id")
      .notNull()
      .references(() => collections.id),
    litres: numeric("litres", { precision: 10, scale: 2 }).notNull(),
  },
  (t) => [uniqueIndex("batch_collections_uq").on(t.batchId, t.collectionId)],
);

export const qcChecks = pgTable(
  "qc_checks",
  {
    ...baseColumns,
    batchId: uuid("batch_id")
      .notNull()
      .references(() => batches.id),
    check: text("check").notNull(),
    result: text("result").notNull(),
    note: text("note"),
    checkedBy: uuid("checked_by"),
  },
  (t) => [index("qc_checks_batch_idx").on(t.batchId)],
);

export const packingRuns = pgTable("packing_runs", {
  ...baseColumns,
  packId: uuid("pack_id").notNull(),
  batchId: uuid("batch_id").notNull(),
  locationId: uuid("location_id").notNull(),
  qty: integer("qty").notNull(),
  packedBy: uuid("packed_by"),
});

/**
 * Every change to stock is a movement. Stock on hand at a place is the sum of its movements.
 * item_type "bottle" means filled bottles from a batch; item_id is then the empty-bottle component.
 */
export const stockMovements = pgTable(
  "stock_movements",
  {
    ...baseColumns,
    itemType: stockItemTypeEnum("item_type").notNull(),
    itemId: uuid("item_id").notNull(),
    batchId: uuid("batch_id"),
    fromLocationId: uuid("from_location_id"),
    toLocationId: uuid("to_location_id"),
    qty: integer("qty").notNull(),
    reason: text("reason").notNull(),
    refType: text("ref_type"),
    refId: uuid("ref_id"),
    userId: uuid("user_id"),
    at: ts("at").notNull().defaultNow(),
  },
  (t) => [
    index("stock_mov_from_idx").on(t.fromLocationId, t.itemType, t.itemId),
    index("stock_mov_to_idx").on(t.toLocationId, t.itemType, t.itemId),
    index("stock_mov_ref_idx").on(t.refType, t.refId),
  ],
);

export type TransferLine = { itemType: "pack" | "component" | "bottle"; itemId: string; batchId?: string | null; qty: number; receivedQty?: number; damagedQty?: number };

export const transfers = pgTable(
  "transfers",
  {
    ...baseColumns,
    number: text("number").notNull(),
    fromLocationId: uuid("from_location_id").notNull(),
    toLocationId: uuid("to_location_id").notNull(),
    status: transferStatusEnum("status").notNull().default("draft"),
    sentAt: ts("sent_at"),
    receivedAt: ts("received_at"),
    receivedBy: uuid("received_by"),
    linesJson: jsonb("lines_json").$type<TransferLine[]>().notNull(),
    note: text("note"),
    createdBy: uuid("created_by"),
  },
  (t) => [uniqueIndex("transfers_number_uq").on(t.number)],
);

export const stockCounts = pgTable("stock_counts", {
  ...baseColumns,
  locationId: uuid("location_id").notNull(),
  countedBy: uuid("counted_by"),
  linesJson: jsonb("lines_json").$type<{ itemType: string; itemId: string; expected: number; counted: number }[]>().notNull(),
  approvedBy: uuid("approved_by"),
  approvedAt: ts("approved_at"),
});
