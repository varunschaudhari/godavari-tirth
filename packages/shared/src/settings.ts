import { z } from "zod";

/**
 * Business settings. The spec left ten questions open; Varun agreed on 12 Dec 2026 to build with the
 * spec's defaults. Each default below is a setting an owner can change in Settings, not a code change.
 */
export const SETTING_DEFINITIONS = {
  payment_mode: {
    schema: z.enum(["test", "live"]),
    default: "test" as const,
    label: "Payment mode (live only after the firm is registered; a second owner confirms)",
    needsSecondOwner: true,
  },
  kumbh_prasad_online_pack_size: {
    schema: z.number().int().min(1).max(100),
    default: 5,
    label: "Open question 1: online pack size for the ₹19 Kumbh Prasad",
    needsSecondOwner: false,
  },
  profit_share: {
    schema: z.object({
      mandir: z.number().min(0).max(100),
      anand: z.number().min(0).max(100),
      ashaparth: z.number().min(0).max(100),
      /** Open question 3: Ashish shown under Ashaparth's share. */
      ashaparthMembers: z.array(z.string()),
    }),
    default: { mandir: 25, anand: 25, ashaparth: 50, ashaparthMembers: ["Varun", "Ashish"] },
    label: "Profit share (open question 3: Ashish under Ashaparth's 50%)",
    needsSecondOwner: true,
  },
  amazon_fulfilment: {
    schema: z.enum(["easy_ship", "self_ship_speed_post"]),
    default: "easy_ship" as const,
    label: "Open question 4: Amazon Easy Ship or self-ship by Speed Post",
    needsSecondOwner: false,
  },
  counter_upi_mode: {
    schema: z.enum(["static_qr", "razorpay_dynamic_qr"]),
    default: "static_qr" as const,
    label: "Open question 5: counter UPI as a static QR with a tick, or Razorpay dynamic QR once live",
    needsSecondOwner: false,
  },
  abroad_pricing: {
    schema: z.enum(["fixed_per_currency", "converted_from_inr"]),
    default: "fixed_per_currency" as const,
    label: "Open question 6: abroad prices fixed per currency or converted from INR",
    needsSecondOwner: false,
  },
  certificate: {
    schema: z.object({
      design: z.enum(["a5_mr_en"]),
      showTrustEndorsement: z.boolean(),
      blessingLineMr: z.string(),
      blessingLineEn: z.string(),
    }),
    default: {
      design: "a5_mr_en" as const,
      showTrustEndorsement: false,
      blessingLineMr: "श्री गोदावरी मातेचा आशीर्वाद आपणांस लाभो.",
      blessingLineEn: "May Mother Godavari bless you and your family.",
    },
    label: "Open question 7: certificate wording and trust endorsement (off until the trust agrees)",
    needsSecondOwner: false,
  },
  partner_sales_entry: {
    schema: z.enum(["partner_reports", "count_at_settlement"]),
    default: "partner_reports" as const,
    label: "Open question 8: partners enter their own sales, or stock is counted at each settlement",
    needsSecondOwner: false,
  },
  ca_access: {
    schema: z.enum(["shareholder_view", "separate_role"]),
    default: "shareholder_view" as const,
    label: "Open question 10: CA uses the shareholder view plus Money and GST exports",
    needsSecondOwner: false,
  },
  preorder_name_cutoff_days: {
    schema: z.number().int().min(0).max(60),
    default: 7,
    label: "Days before a bath day after which certificate names can't change",
    needsSecondOwner: false,
  },
  meesho_buffer: {
    schema: z.object({ percent: z.number().min(0).max(100), maxUnits: z.number().int().min(0) }),
    default: { percent: 20, maxUnits: 200 },
    label: "Meesho stock buffer",
    needsSecondOwner: false,
  },
  day_close_variance_alert_paise: {
    schema: z.number().int().min(0),
    default: 20000,
    label: "Alert when a day close is off by more than this (paise)",
    needsSecondOwner: false,
  },
  device_sync_alert_minutes: {
    schema: z.number().int().min(10),
    default: 120,
    label: "Alert when a phone hasn't synced for this many minutes in opening hours",
    needsSecondOwner: false,
  },
  counter_bill: {
    schema: z.object({
      businessName: z.string().min(1).max(60),
      businessNameMr: z.string().min(1).max(60),
      /** UPI id of the business bank account for the static QR at counters, e.g. name@bank. Empty hides the QR. */
      upiId: z.union([z.literal(""), z.string().regex(/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/, "UPI id looks like name@bank")]),
      upiPayeeName: z.string().max(60),
      footerMr: z.string().max(120),
      footerEn: z.string().max(120),
    }),
    default: {
      businessName: "Godavari Tirth",
      businessNameMr: "गोदावरी तीर्थ",
      upiId: "",
      upiPayeeName: "",
      footerMr: "श्री गोदावरी मातेचा आशीर्वाद. पुन्हा या!",
      footerEn: "Thank you. Please visit again.",
    },
    label: "Counter bill heading, footer and the UPI id for the counter QR",
    needsSecondOwner: false,
  },
  india_shipping: {
    schema: z.object({ flatPaise: z.number().int().min(0), freeFromPaise: z.number().int().min(0) }),
    default: { flatPaise: 6000, freeFromPaise: 49900 },
    label: "India shop delivery charge (paise) and the order total from which delivery is free (Assumption: ₹60, free from ₹499)",
    needsSecondOwner: false,
  },
  shop_order_updates_default: {
    schema: z.object({ whatsapp: z.boolean(), email: z.boolean() }),
    default: { whatsapp: true, email: false },
    label: "Which delivery-update boxes start ticked at checkout (the buyer can change them per order)",
    needsSecondOwner: false,
  },
  influencer_link_days: {
    schema: z.number().int().min(1).max(365),
    default: 30,
    label: "Days a YouTube or influencer link keeps its coupon and source",
    needsSecondOwner: false,
  },
} as const;

export type SettingKey = keyof typeof SETTING_DEFINITIONS;
export type SettingValue<K extends SettingKey> = z.infer<(typeof SETTING_DEFINITIONS)[K]["schema"]>;

export function defaultSetting<K extends SettingKey>(key: K): SettingValue<K> {
  return SETTING_DEFINITIONS[key].default as SettingValue<K>;
}

export function parseSetting<K extends SettingKey>(key: K, value: unknown): SettingValue<K> {
  return SETTING_DEFINITIONS[key].schema.parse(value) as SettingValue<K>;
}
