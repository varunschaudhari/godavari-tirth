import { bigint, timestamp, uuid } from "drizzle-orm/pg-core";

/** id, created_at, updated_at on every table. */
export const baseColumns = {
  id: uuid("id").primaryKey().defaultRandom(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** Rows that matter are soft-deleted, never removed. */
export const softDelete = {
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
};

/** Money in the smallest unit (paise or cents). Always paired with a currency column. */
export const money = (name: string) => bigint(name, { mode: "number" });

export const ts = (name: string) => timestamp(name, { withTimezone: true });
