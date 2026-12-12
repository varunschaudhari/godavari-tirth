import { boolean, index, integer, jsonb, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { baseColumns, money, softDelete, ts } from "./common";
import {
  bathDayEnum,
  carrierEnum,
  currencyEnum,
  languageEnum,
  marketEnum,
  orderSourceEnum,
  orderStatusEnum,
  paymentModeEnum,
  returnKindEnum,
} from "./enums";

export const customers = pgTable(
  "customers",
  {
    ...baseColumns,
    phone: text("phone").notNull(),
    name: text("name"),
    email: text("email"),
    country: text("country").notNull().default("IN"),
    language: languageEnum("language").notNull().default("mr"),
    source: orderSourceEnum("source"),
    whatsappOptIn: boolean("whatsapp_opt_in").notNull().default(false),
    emailOptIn: boolean("email_opt_in").notNull().default(false),
    ...softDelete,
  },
  (t) => [uniqueIndex("customers_phone_uq").on(t.phone)],
);

export const addresses = pgTable("addresses", {
  ...baseColumns,
  customerId: uuid("customer_id")
    .notNull()
    .references(() => customers.id),
  name: text("name"),
  country: text("country").notNull(),
  pinOrPostcode: text("pin_or_postcode").notNull(),
  lines: text("lines").notNull(),
  city: text("city").notNull(),
  state: text("state"),
  phone: text("phone"),
});

export const orders = pgTable(
  "orders",
  {
    ...baseColumns,
    number: text("number").notNull(),
    customerId: uuid("customer_id").references(() => customers.id),
    addressId: uuid("address_id"),
    source: orderSourceEnum("source").notNull(),
    market: marketEnum("market").notNull().default("in"),
    locationId: uuid("location_id"),
    status: orderStatusEnum("status").notNull().default("draft"),
    currency: currencyEnum("currency").notNull().default("INR"),
    subtotal: money("subtotal").notNull().default(0),
    tax: money("tax").notNull().default(0),
    shipping: money("shipping").notNull().default(0),
    discount: money("discount").notNull().default(0),
    total: money("total").notNull().default(0),
    couponId: uuid("coupon_id"),
    campaignId: uuid("campaign_id"),
    partnerId: uuid("partner_id"),
    notifyWhatsapp: boolean("notify_whatsapp").notNull().default(false),
    notifyEmail: boolean("notify_email").notNull().default(false),
    externalOrderId: text("external_order_id"),
    isTest: boolean("is_test").notNull().default(false),
    /** "Send to family in India" orders from the abroad shop. */
    familyInIndia: boolean("family_in_india").notNull().default(false),
    placedAt: ts("placed_at"),
    createdBy: uuid("created_by"),
    ...softDelete,
  },
  (t) => [
    uniqueIndex("orders_number_uq").on(t.number),
    uniqueIndex("orders_external_uq").on(t.source, t.externalOrderId),
    index("orders_status_idx").on(t.status),
    index("orders_placed_idx").on(t.placedAt),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    ...baseColumns,
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    packId: uuid("pack_id").notNull(),
    qty: integer("qty").notNull(),
    unitPrice: money("unit_price").notNull(),
    batchId: uuid("batch_id"),
  },
  (t) => [index("order_items_order_idx").on(t.orderId)],
);

/** The buyer timeline. */
export const orderEvents = pgTable(
  "order_events",
  {
    ...baseColumns,
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    kind: text("kind").notNull(),
    at: ts("at").notNull().defaultNow(),
    dataJson: jsonb("data_json"),
    userId: uuid("user_id"),
  },
  (t) => [index("order_events_order_idx").on(t.orderId, t.at)],
);

export const preorders = pgTable(
  "preorders",
  {
    ...baseColumns,
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    bathDay: bathDayEnum("bath_day").notNull(),
    certificateName: text("certificate_name").notNull(),
    batchId: uuid("batch_id"),
    certificateUrl: text("certificate_url"),
    videoSentAt: ts("video_sent_at"),
  },
  (t) => [index("preorders_day_idx").on(t.bathDay)],
);

export const payments = pgTable(
  "payments",
  {
    ...baseColumns,
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    provider: text("provider").notNull(),
    mode: paymentModeEnum("mode").notNull(),
    method: text("method"),
    amount: money("amount").notNull(),
    currency: currencyEnum("currency").notNull(),
    status: text("status").notNull(),
    providerRef: text("provider_ref"),
    /** The provider's payment id once paid (the order id is provider_ref). */
    providerPaymentId: text("provider_payment_id"),
    /** Payment links (chat and manual orders): the short URL sent to the buyer. */
    linkUrl: text("link_url"),
    paidAt: ts("paid_at"),
    rawJson: jsonb("raw_json"),
  },
  (t) => [uniqueIndex("payments_provider_ref_uq").on(t.provider, t.providerRef)],
);

export const refunds = pgTable("refunds", {
  ...baseColumns,
  paymentId: uuid("payment_id")
    .notNull()
    .references(() => payments.id),
  amount: money("amount").notNull(),
  reason: text("reason").notNull(),
  approvedBy: uuid("approved_by"),
  providerRef: text("provider_ref"),
  status: text("status").notNull().default("pending"),
});

export const shipments = pgTable(
  "shipments",
  {
    ...baseColumns,
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    carrier: carrierEnum("carrier").notNull(),
    trackingNo: text("tracking_no"),
    labelUrl: text("label_url"),
    customsJson: jsonb("customs_json"),
    status: text("status").notNull().default("created"),
  },
  (t) => [index("shipments_order_idx").on(t.orderId), index("shipments_tracking_idx").on(t.trackingNo)],
);

export const shipmentEvents = pgTable("shipment_events", {
  ...baseColumns,
  shipmentId: uuid("shipment_id")
    .notNull()
    .references(() => shipments.id),
  status: text("status").notNull(),
  place: text("place"),
  at: ts("at").notNull(),
});

export const returns = pgTable("returns", {
  ...baseColumns,
  orderId: uuid("order_id")
    .notNull()
    .references(() => orders.id),
  kind: returnKindEnum("kind").notNull(),
  photos: text("photos").array().notNull().default([]),
  note: text("note"),
  outcome: text("outcome"),
  decidedBy: uuid("decided_by"),
});

/** One-time codes for buyer checkout and order tracking. Only hashes are stored. */
export const otpCodes = pgTable(
  "otp_codes",
  {
    ...baseColumns,
    phone: text("phone").notNull(),
    purpose: text("purpose").notNull().default("checkout"),
    codeHash: text("code_hash").notNull(),
    expiresAt: ts("expires_at").notNull(),
    attempts: integer("attempts").notNull().default(0),
    /** Set when the code is right: the hash of a short-lived token the checkout presents. */
    tokenHash: text("token_hash"),
    verifiedAt: ts("verified_at"),
    usedAt: ts("used_at"),
  },
  (t) => [index("otp_codes_phone_idx").on(t.phone, t.createdAt), index("otp_codes_token_idx").on(t.tokenHash)],
);
