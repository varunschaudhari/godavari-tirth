/**
 * Fixed lists shared by the database, the web app and the Android app.
 * Order matters only for display.
 */

export const ROLES = [
  "owner",
  "shareholder",
  "ops_manager",
  "packer",
  "inbox_agent",
  "counter_staff",
  "stall_supervisor",
  "crew_lead",
  "partner",
] as const;
export type Role = (typeof ROLES)[number];

export const CURRENCIES = ["INR", "USD", "GBP", "AED", "CAD"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const MARKETS = ["in", "abroad"] as const;
export type Market = (typeof MARKETS)[number];

/** The 12 order sources from the spec. */
export const ORDER_SOURCES = [
  "website",
  "counter",
  "stall",
  "whatsapp",
  "instagram",
  "youtube_influencer",
  "amazon",
  "flipkart",
  "meesho",
  "wholesale",
  "partner",
  "corporate",
] as const;
export type OrderSource = (typeof ORDER_SOURCES)[number];

/** Price lists: "base" is the MRP used when a channel has no price of its own. */
export const PRICE_CHANNELS = ["base", ...ORDER_SOURCES] as const;
export type PriceChannel = (typeof PRICE_CHANNELS)[number];

export const ORDER_STATUSES = [
  "draft",
  "paid",
  "packed",
  "shipped",
  "in_transit",
  "out_for_delivery",
  "delivered",
  "cancelled",
  "returned_to_sender",
  "breakage_claim",
  "held",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const LOCATION_TYPES = ["unit", "godown", "counter", "stall", "store", "partner", "qc_hold", "write_off", "buyer", "transit"] as const;
/** System locations that never appear in stock grids. */
export const SYSTEM_LOCATION_TYPES: readonly LocationType[] = ["qc_hold", "write_off", "buyer", "transit"];
export type LocationType = (typeof LOCATION_TYPES)[number];

export const COMPONENT_KINDS = ["bottle", "cap", "label", "seal", "prasad", "box", "pouch", "card", "puja_item", "other"] as const;
export type ComponentKind = (typeof COMPONENT_KINDS)[number];

export const QC_STATUSES = ["hold", "passed", "failed"] as const;
export type QcStatus = (typeof QC_STATUSES)[number];

export const TRANSFER_STATUSES = ["draft", "sent", "in_transit", "received", "cancelled"] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

/** Amrit Snan bath days of Simhastha Kumbh 2027. */
export const BATH_DAYS = ["2027-08-02", "2027-08-31", "2027-09-11", "2027-09-12"] as const;
export type BathDay = (typeof BATH_DAYS)[number];
export const BATH_DAY_PLACES: Record<BathDay, string> = {
  "2027-08-02": "Nashik",
  "2027-08-31": "Nashik",
  "2027-09-11": "Nashik",
  "2027-09-12": "Trimbakeshwar",
};

export const CARRIERS = ["speed_post", "shiprocket", "marketplace"] as const;
export type Carrier = (typeof CARRIERS)[number];

export const PAYMENT_MODES = ["test", "live"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const PARTNER_TYPES = ["temple", "shop", "distributor", "corporate"] as const;
export type PartnerType = (typeof PARTNER_TYPES)[number];

/** External channels that have a connection on screen 25. */
export const CHANNELS = ["amazon", "flipkart", "meesho", "razorpay", "shiprocket", "whatsapp", "instagram"] as const;
export type Channel = (typeof CHANNELS)[number];

export const LANGUAGES = ["mr", "hi", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

/** Abroad shop countries in v1 (ISO 3166-1 alpha-2) and their currency. */
export const ABROAD_COUNTRIES = { US: "USD", GB: "GBP", AE: "AED", CA: "CAD" } as const satisfies Record<string, Currency>;
export type AbroadCountry = keyof typeof ABROAD_COUNTRIES;

/** QC checks every batch needs before it can pass. */
export const QC_CHECKS = ["look_smell", "fill_level", "seal_leak", "label"] as const;
export type QcCheck = (typeof QC_CHECKS)[number];
export const QC_CHECK_LABELS: Record<QcCheck, string> = {
  look_smell: "Look and smell",
  fill_level: "Fill level",
  seal_leak: "Seal and leak",
  label: "Label",
};
