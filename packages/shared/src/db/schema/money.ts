import { boolean, index, integer, jsonb, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { baseColumns, money, ts } from "./common";
import { currencyEnum, partnerTypeEnum } from "./enums";

export const partners = pgTable("partners", {
  ...baseColumns,
  type: partnerTypeEnum("type").notNull(),
  name: text("name").notNull(),
  contact: text("contact"),
  termsJson: jsonb("terms_json"),
  commissionPerUnit: money("commission_per_unit").notNull().default(0),
  creditLimit: money("credit_limit").notNull().default(0),
  active: boolean("active").notNull().default(true),
});

export const partnerSettlements = pgTable("partner_settlements", {
  ...baseColumns,
  partnerId: uuid("partner_id").notNull(),
  period: text("period").notNull(),
  unitsSold: integer("units_sold").notNull(),
  amountDue: money("amount_due").notNull(),
  paidOn: text("paid_on"),
  utr: text("utr"),
});

export const quotes = pgTable("quotes", {
  ...baseColumns,
  partnerId: uuid("partner_id"),
  customerId: uuid("customer_id"),
  linesJson: jsonb("lines_json").notNull(),
  status: text("status").notNull().default("draft"),
  pdfUrl: text("pdf_url"),
});

export const expenses = pgTable("expenses", {
  ...baseColumns,
  category: text("category").notNull(),
  amount: money("amount").notNull(),
  currency: currencyEnum("currency").notNull().default("INR"),
  paidOn: text("paid_on").notNull(),
  paidBy: text("paid_by"),
  receiptUrl: text("receipt_url"),
  note: text("note"),
});

export const profitPeriods = pgTable("profit_periods", {
  ...baseColumns,
  period: text("period").notNull().unique(),
  grossGain: money("gross_gain").notNull(),
  mandirShare: money("mandir_share").notNull(),
  anandShare: money("anand_share").notNull(),
  ashaparthShare: money("ashaparth_share").notNull(),
  closedBy: uuid("closed_by"),
  closedAt: ts("closed_at"),
});

export const payouts = pgTable("payouts", {
  ...baseColumns,
  profitPeriodId: uuid("profit_period_id").notNull(),
  payee: text("payee").notNull(),
  amount: money("amount").notNull(),
  paidOn: text("paid_on").notNull(),
  utr: text("utr"),
});

export const integrationJobs = pgTable("integration_jobs", {
  ...baseColumns,
  channel: text("channel").notNull(),
  kind: text("kind").notNull(),
  status: text("status").notNull().default("queued"),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  runAt: ts("run_at").notNull().defaultNow(),
  /** What the job needs to run (message text, order id). No secrets. */
  payloadJson: jsonb("payload_json"),
  /** For idempotent jobs: one job per (channel, kind, dedupe_key). */
  dedupeKey: text("dedupe_key"),
  doneAt: ts("done_at"),
}, (t) => [uniqueIndex("integration_jobs_dedupe_uq").on(t.channel, t.kind, t.dedupeKey), index("integration_jobs_due_idx").on(t.status, t.runAt)]);
