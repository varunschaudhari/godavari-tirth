import { boolean, index, integer, jsonb, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { baseColumns, softDelete, ts } from "./common";
import { approvalKindEnum, approvalStatusEnum, languageEnum, roleEnum } from "./enums";

export const users = pgTable(
  "users",
  {
    ...baseColumns,
    name: text("name").notNull(),
    phone: text("phone"),
    email: text("email"),
    role: roleEnum("role").notNull(),
    /** Location scope for staff and partners. Empty means no location (owners, shareholders see all). */
    locationIds: uuid("location_ids").array().notNull().default([]),
    /** For a partner login, the partner it belongs to. */
    partnerId: uuid("partner_id"),
    /** For a shareholder login, which share it reads (mandir, anand, ashaparth). */
    shareholderKey: text("shareholder_key"),
    language: languageEnum("language").notNull().default("en"),
    passwordHash: text("password_hash"),
    pinHash: text("pin_hash"),
    mustChangePassword: boolean("must_change_password").notNull().default(true),
    failedLogins: integer("failed_logins").notNull().default(0),
    lockedUntil: ts("locked_until"),
    lastLoginAt: ts("last_login_at"),
    active: boolean("active").notNull().default(true),
    ...softDelete,
  },
  (t) => [
    uniqueIndex("users_email_uq").on(t.email),
    uniqueIndex("users_phone_uq").on(t.phone),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    ...baseColumns,
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    /** sha256 of the cookie token; the token itself is never stored. */
    tokenHash: text("token_hash").notNull(),
    expiresAt: ts("expires_at").notNull(),
    revokedAt: ts("revoked_at"),
    userAgent: text("user_agent"),
    ip: text("ip"),
  },
  (t) => [uniqueIndex("sessions_token_uq").on(t.tokenHash), index("sessions_user_idx").on(t.userId)],
);

export const devices = pgTable(
  "devices",
  {
    ...baseColumns,
    userId: uuid("user_id").references(() => users.id),
    locationId: uuid("location_id").notNull(),
    model: text("model"),
    appVersion: text("app_version"),
    /** sha256 of the device token the Android app holds. */
    tokenHash: text("token_hash"),
    lastSyncAt: ts("last_sync_at"),
    queuedCount: integer("queued_count").notNull().default(0),
    revokedAt: ts("revoked_at"),
  },
  (t) => [index("devices_location_idx").on(t.locationId)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    ...baseColumns,
    userId: uuid("user_id").references(() => users.id),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    action: text("action").notNull(),
    beforeJson: jsonb("before_json"),
    afterJson: jsonb("after_json"),
    at: ts("at").notNull().defaultNow(),
  },
  (t) => [index("audit_entity_idx").on(t.entity, t.entityId), index("audit_at_idx").on(t.at)],
);

export const approvals = pgTable(
  "approvals",
  {
    ...baseColumns,
    kind: approvalKindEnum("kind").notNull(),
    status: approvalStatusEnum("status").notNull().default("pending"),
    summary: text("summary").notNull(),
    requestedBy: uuid("requested_by")
      .notNull()
      .references(() => users.id),
    approvedBy: uuid("approved_by").references(() => users.id),
    decidedAt: ts("decided_at"),
    payloadJson: jsonb("payload_json").notNull(),
  },
  (t) => [index("approvals_status_idx").on(t.status)],
);

/** Business settings, including the spec's open questions (see constants/settings.ts). */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  valueJson: jsonb("value_json").notNull(),
  updatedBy: uuid("updated_by").references(() => users.id),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
