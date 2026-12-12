import { index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { baseColumns, money, ts } from "./common";
import { campaignKindEnum, conversationChannelEnum, languageEnum, messageDirectionEnum } from "./enums";

export const conversations = pgTable(
  "conversations",
  {
    ...baseColumns,
    channel: conversationChannelEnum("channel").notNull(),
    customerId: uuid("customer_id"),
    externalId: text("external_id").notNull(),
    language: languageEnum("language"),
    assignedTo: uuid("assigned_to"),
    status: text("status").notNull().default("open"),
    windowExpiresAt: ts("window_expires_at"),
    openOrderId: uuid("open_order_id"),
  },
  (t) => [index("conversations_status_idx").on(t.status)],
);

export const messages = pgTable(
  "messages",
  {
    ...baseColumns,
    conversationId: uuid("conversation_id").notNull(),
    direction: messageDirectionEnum("direction").notNull(),
    type: text("type").notNull(),
    body: text("body"),
    templateName: text("template_name"),
    externalId: text("external_id"),
    status: text("status").notNull().default("queued"),
  },
  (t) => [index("messages_conversation_idx").on(t.conversationId)],
);

export const templates = pgTable("templates", {
  ...baseColumns,
  name: text("name").notNull(),
  language: languageEnum("language").notNull(),
  category: text("category").notNull(),
  body: text("body").notNull(),
  metaStatus: text("meta_status").notNull().default("draft"),
});

export const broadcasts = pgTable("broadcasts", {
  ...baseColumns,
  templateId: uuid("template_id").notNull(),
  segment: text("segment").notNull(),
  sentAt: ts("sent_at"),
  delivered: integer("delivered").notNull().default(0),
  costEstimate: money("cost_estimate"),
});

export const campaigns = pgTable("campaigns", {
  ...baseColumns,
  kind: campaignKindEnum("kind").notNull(),
  name: text("name").notNull(),
  linkSlug: text("link_slug").notNull().unique(),
  couponCode: text("coupon_code"),
  /** Commission per order in paise. */
  commission: money("commission").notNull().default(0),
});

export const coupons = pgTable("coupons", {
  ...baseColumns,
  code: text("code").notNull().unique(),
  /** Percent off (1-100) when discountPercent is set, else flat discount in paise. */
  discountPercent: integer("discount_percent"),
  discountFlat: money("discount_flat"),
  campaignId: uuid("campaign_id"),
  validTo: ts("valid_to"),
});
