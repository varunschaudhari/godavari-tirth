import { z } from "zod";

/**
 * The Android app's API: shapes shared by the Next.js routes and the Expo app.
 * Money is in paise. Every event made on the phone carries a clientUuid, so sending it twice stores it once.
 */

export const deviceLoginRequest = z.object({
  phone: z.string().trim().min(10).max(16),
  pin: z.string().regex(/^\d{4}$/, "PIN is 4 digits"),
  /** Sent after the first sign-in on this phone. */
  deviceId: z.string().uuid().optional(),
  /** Only for logins that work at several places (an ops manager). */
  locationId: z.string().uuid().optional(),
  model: z.string().max(80).optional(),
  appVersion: z.string().max(20).optional(),
});
export type DeviceLoginRequest = z.input<typeof deviceLoginRequest>;

export type DeviceUser = { id: string; name: string; role: string; language: string; canSell: boolean; canLogCollections: boolean };
export type DeviceLocation = { id: string; code: string; name: string; nameMr: string | null; type: string };

export type DeviceLoginResponse =
  | { ok: true; token: string; expiresAt: string; deviceId: string; user: DeviceUser; location: DeviceLocation }
  | { ok: false; reason: "invalid" | "locked" | "inactive" | "wrong_app" | "no_location" | "device_revoked" | "wrong_location"; message: string };

export type CounterBillSettings = {
  businessName: string;
  businessNameMr: string;
  upiId: string;
  upiPayeeName: string;
  footerMr: string;
  footerEn: string;
};

export type BootstrapPack = { id: string; sku: string; nameMr: string; nameHi: string; nameEn: string; price: number; stock: number };
export type IncomingTransfer = { id: string; number: string; fromName: string; sentAt: string | null; lines: { name: string; batchCode: string | null; qty: number }[] };

export type BootstrapResponse = {
  serverTime: string;
  user: DeviceUser;
  location: DeviceLocation;
  packs: BootstrapPack[];
  openSession: { clientUuid: string; openedAt: string; openingCash: number } | null;
  incoming: IncomingTransfer[];
  bill: CounterBillSettings;
};

const stockCount = z.object({ packId: z.string().uuid(), counted: z.number().int().min(0).max(1_000_000) });
const paise = z.number().int().min(0).max(100_000_000_00);
const when = z.coerce.date();

export const openEvent = z.object({
  kind: z.literal("open"),
  clientUuid: z.string().uuid(),
  openedAt: when,
  openingCash: paise,
  openingStock: z.array(stockCount).max(200),
});

export const saleLine = z.object({ packId: z.string().uuid(), qty: z.number().int().min(1).max(10_000), unitPrice: paise });

export const saleEvent = z.object({
  kind: z.literal("sale"),
  clientUuid: z.string().uuid(),
  sessionClientUuid: z.string().uuid().nullish(),
  soldAt: when,
  lines: z.array(saleLine).min(1).max(50),
  paymentType: z.enum(["cash", "upi"]),
  total: paise,
  buyerPhone: z
    .string()
    .trim()
    .regex(/^\+?\d{10,13}$/)
    .nullish(),
});

export const closeEvent = z.object({
  kind: z.literal("close"),
  /** The day's session, as made by the open event. */
  clientUuid: z.string().uuid(),
  closedAt: when,
  cashCounted: paise,
  upiTotal: paise,
  closingStock: z.array(stockCount).max(200),
});

export const collectionEvent = z.object({
  kind: z.literal("collection"),
  clientUuid: z.string().uuid(),
  collectedAt: when,
  place: z.string().trim().min(2).max(120),
  cans: z.number().int().min(1).max(10_000),
  litres: z.number().positive().max(1_000_000),
  waterNote: z.string().trim().max(500).optional(),
  bathDay: z.string().nullish(),
});

export const syncEvent = z.discriminatedUnion("kind", [openEvent, saleEvent, closeEvent, collectionEvent]);
export type SyncEvent = z.input<typeof syncEvent>;

export const syncRequest = z.object({
  /** Events still waiting on the phone, including these. Shown on Live counters. */
  queuedCount: z.number().int().min(0).max(100_000),
  appVersion: z.string().max(20).optional(),
  events: z.array(syncEvent).max(500),
});
export type SyncRequest = z.input<typeof syncRequest>;

export type SyncResult = { clientUuid: string; kind: string; status: "ok" | "duplicate" | "error"; message?: string };
export type SyncResponse = { results: SyncResult[]; stock: { packId: string; qty: number }[]; serverTime: string };

export const receiveRequest = z.object({
  lines: z.array(z.object({ receivedQty: z.number().int().min(0), damagedQty: z.number().int().min(0).default(0) })),
  note: z.string().trim().max(500).optional(),
});
export type ReceiveRequest = z.input<typeof receiveRequest>;

/** Sum of a sale's lines, in paise. The phone and the server both use this. */
export function saleTotal(lines: { qty: number; unitPrice: number }[]): number {
  return lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
}
