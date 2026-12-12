import { index, jsonb, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { baseColumns, money, ts } from "./common";

export const counterSessions = pgTable(
  "counter_sessions",
  {
    ...baseColumns,
    /** Made on the phone so an open or close synced twice is stored once. */
    clientUuid: uuid("client_uuid").notNull(),
    locationId: uuid("location_id").notNull(),
    userId: uuid("user_id").notNull(),
    deviceId: uuid("device_id"),
    openedAt: ts("opened_at").notNull(),
    closedAt: ts("closed_at"),
    openingCash: money("opening_cash").notNull().default(0),
    openingStockJson: jsonb("opening_stock_json"),
    cashCounted: money("cash_counted"),
    upiTotal: money("upi_total"),
    closingStockJson: jsonb("closing_stock_json"),
    variance: money("variance"),
    photoUrl: text("photo_url"),
    reviewStatus: text("review_status").notNull().default("open"),
    reviewedBy: uuid("reviewed_by"),
    reviewNote: text("review_note"),
  },
  (t) => [uniqueIndex("counter_sessions_client_uq").on(t.clientUuid), index("counter_sessions_loc_idx").on(t.locationId, t.openedAt)],
);

export type CounterSaleLine = { packId: string; qty: number; unitPrice: number; batchId?: string | null };

export const counterSales = pgTable(
  "counter_sales",
  {
    ...baseColumns,
    /** UUID made on the phone; a sale synced twice is stored once. */
    clientUuid: uuid("client_uuid").notNull(),
    sessionId: uuid("session_id"),
    locationId: uuid("location_id").notNull(),
    userId: uuid("user_id").notNull(),
    deviceId: uuid("device_id"),
    linesJson: jsonb("lines_json").$type<CounterSaleLine[]>().notNull(),
    paymentType: text("payment_type").notNull(),
    total: money("total").notNull(),
    buyerPhone: text("buyer_phone"),
    soldAt: ts("sold_at").notNull(),
    syncedAt: ts("synced_at").notNull().defaultNow(),
    orderId: uuid("order_id"),
  },
  (t) => [uniqueIndex("counter_sales_client_uq").on(t.clientUuid), index("counter_sales_loc_idx").on(t.locationId, t.soldAt)],
);

export const stallRounds = pgTable("stall_rounds", {
  ...baseColumns,
  clientUuid: uuid("client_uuid").notNull().unique(),
  locationId: uuid("location_id").notNull(),
  supervisorId: uuid("supervisor_id").notNull(),
  at: ts("at").notNull(),
  stockJson: jsonb("stock_json").notNull(),
  cash: money("cash").notNull(),
});
