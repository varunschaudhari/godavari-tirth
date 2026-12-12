import { boolean, index, integer, jsonb, numeric, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { baseColumns, money, softDelete, ts } from "./common";
import { componentKindEnum, currencyEnum, priceChannelEnum } from "./enums";

/** Packing materials and empty containers: bottles, caps, labels, prasad, boxes. */
export const components = pgTable(
  "components",
  {
    ...baseColumns,
    sku: text("sku").notNull(),
    nameMr: text("name_mr").notNull(),
    nameHi: text("name_hi").notNull(),
    nameEn: text("name_en").notNull(),
    kind: componentKindEnum("kind").notNull(),
    /** For bottles: volume in ml, used to match a batch's filled bottles. */
    volumeMl: integer("volume_ml"),
    unit: text("unit").notNull().default("pcs"),
    reorderPoint: integer("reorder_point").notNull().default(0),
    active: boolean("active").notNull().default(true),
    ...softDelete,
  },
  (t) => [uniqueIndex("components_sku_uq").on(t.sku)],
);

/** A sellable pack (combo). */
export const packs = pgTable(
  "packs",
  {
    ...baseColumns,
    sku: text("sku").notNull(),
    nameMr: text("name_mr").notNull(),
    nameHi: text("name_hi").notNull(),
    nameEn: text("name_en").notNull(),
    descriptionEn: text("description_en"),
    hsn: text("hsn"),
    /** GST rate in percent, to confirm with the CA. */
    gstRate: numeric("gst_rate", { precision: 5, scale: 2 }),
    weightG: integer("weight_g"),
    customsDescription: text("customs_description"),
    hsCode: text("hs_code"),
    /** Smallest quantity sold online (Kumbh Prasad sells online in packs only). */
    minOnlineQty: integer("min_online_qty").notNull().default(1),
    isPreorder: boolean("is_preorder").notNull().default(false),
    quoteOnly: boolean("quote_only").notNull().default(false),
    /** Where it sells: { india_shop, abroad_shop, counter, stall, amazon, flipkart, meesho, family_in_india_only } */
    sellsOn: jsonb("sells_on").$type<PackSellsOn>().notNull(),
    imagePath: text("image_path"),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    ...softDelete,
  },
  (t) => [uniqueIndex("packs_sku_uq").on(t.sku)],
);

export type PackSellsOn = {
  indiaShop: boolean;
  abroadShop: boolean;
  counter: boolean;
  stall: boolean;
  amazon: boolean;
  flipkart: boolean;
  meesho: boolean;
  /** NRI box on the India shop only as "Send to family in India". */
  indiaShopFamilyOnly?: boolean;
};

/** Bill of materials. */
export const packComponents = pgTable(
  "pack_components",
  {
    ...baseColumns,
    packId: uuid("pack_id")
      .notNull()
      .references(() => packs.id),
    componentId: uuid("component_id")
      .notNull()
      .references(() => components.id),
    qty: numeric("qty", { precision: 10, scale: 3 }).notNull(),
  },
  (t) => [uniqueIndex("pack_components_uq").on(t.packId, t.componentId)],
);

/** Prices per pack, channel and currency, effective from valid_from. Latest row wins. */
export const packPrices = pgTable(
  "pack_prices",
  {
    ...baseColumns,
    packId: uuid("pack_id")
      .notNull()
      .references(() => packs.id),
    channel: priceChannelEnum("channel").notNull(),
    currency: currencyEnum("currency").notNull(),
    /** For prices that differ by destination (NRI box): ISO country code. Null means any. */
    country: text("country"),
    price: money("price").notNull(),
    validFrom: ts("valid_from").notNull().defaultNow(),
    createdBy: uuid("created_by"),
  },
  (t) => [index("pack_prices_lookup_idx").on(t.packId, t.channel, t.currency, t.validFrom)],
);

export const channelListings = pgTable(
  "channel_listings",
  {
    ...baseColumns,
    packId: uuid("pack_id")
      .notNull()
      .references(() => packs.id),
    channel: text("channel").notNull(),
    externalId: text("external_id"),
    buffer: integer("buffer").notNull().default(0),
    lastPushedQty: integer("last_pushed_qty"),
    lastPushedAt: ts("last_pushed_at"),
    paused: boolean("paused").notNull().default(false),
  },
  (t) => [uniqueIndex("channel_listings_uq").on(t.packId, t.channel)],
);
