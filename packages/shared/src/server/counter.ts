import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { ANDROID_ROLES, can, LOCATION_SCOPED_ROLES } from "../auth/permissions";
import { istDate } from "../codes";
import { SYSTEM_LOCATION_TYPES } from "../constants";
import {
  type BootstrapResponse,
  closeEvent,
  collectionEvent,
  type DeviceLocation,
  type DeviceLoginResponse,
  type DeviceUser,
  deviceLoginRequest,
  type DeviceLoginRequest,
  openEvent,
  receiveRequest,
  type ReceiveRequest,
  saleEvent,
  saleTotal,
  type SyncResponse,
  type SyncResult,
  syncRequest,
  type SyncRequest,
} from "../contracts/device";
import type { Db } from "../db";
import { counterSales, counterSessions, devices, locations, packs, sessions, settings, transfers, users } from "../db/schema";
import { defaultSetting, parseSetting, type SettingKey, type SettingValue } from "../settings";
import { writeAudit } from "./audit";
import { AuthError, getSessionUser, normalisePhone, type SessionUser, LOCK_MINUTES, MAX_FAILED_LOGINS } from "./auth";
import { currentPrices } from "./catalogue";
import { requirePermission } from "./guard";
import { istDayStart, rowsOf } from "./home";
import { receiveTransfer, transferDetail } from "./inventory";
import { newToken, verifySecret } from "./password";
import { recordCollection } from "./production";
import { type Conn, type Movement, recordMovements, stockLevels, systemLocations, withStockLock } from "./stock";

export class CounterError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CounterError";
  }
}

/** Phones stay signed in for 30 days so the counter keeps working through a long network outage. */
export const DEVICE_SESSION_DAYS = 30;

// ---------- Settings ----------

export async function getSetting<K extends SettingKey>(db: Conn, key: K): Promise<SettingValue<K>> {
  const [row] = await db.select().from(settings).where(eq(settings.key, key)).limit(1);
  if (!row) return defaultSetting(key);
  try {
    return parseSetting(key, row.valueJson);
  } catch {
    return defaultSetting(key);
  }
}

/** Change a setting that needs no second owner. */
export async function setSetting<K extends SettingKey>(db: Db, actor: SessionUser, key: K, value: unknown) {
  requirePermission(actor, "settings:write");
  const parsed = parseSetting(key, value);
  const before = await getSetting(db, key);
  await db
    .insert(settings)
    .values({ key, valueJson: parsed, updatedBy: actor.id, updatedAt: new Date() })
    .onConflictDoUpdate({ target: settings.key, set: { valueJson: parsed, updatedBy: actor.id, updatedAt: new Date() } });
  await writeAudit(db, { userId: actor.id, entity: "setting", entityId: null, action: `changed ${key}`, before, after: parsed });
  return parsed;
}

// ---------- Phone sign-in ----------

const deviceUser = (u: { id: string; name: string; role: SessionUser["role"]; language?: string }): DeviceUser => ({
  id: u.id,
  name: u.name,
  role: u.role,
  language: u.language ?? "mr",
  canSell: can(u.role, "counter:sell"),
  canLogCollections: can(u.role, "collection:log"),
});

const deviceLocation = (l: typeof locations.$inferSelect): DeviceLocation => ({ id: l.id, code: l.code, name: l.name, nameMr: l.nameMr, type: l.type });

const fail = (reason: Extract<DeviceLoginResponse, { ok: false }>["reason"], message: string): DeviceLoginResponse => ({ ok: false, reason, message });

/**
 * Staff sign in on a phone with their phone number and 4-digit PIN.
 * The first sign-in registers the phone to the staff member's place; an owner can switch a lost phone off.
 */
export async function deviceLogin(db: Db, input: DeviceLoginRequest, now = new Date()): Promise<DeviceLoginResponse> {
  const v = deviceLoginRequest.parse(input);
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.phone, normalisePhone(v.phone)), isNull(users.deletedAt)))
    .limit(1);
  if (!user) {
    await verifySecret(v.pin, "scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=");
    return fail("invalid", "Phone number or PIN is wrong.");
  }
  if (user.lockedUntil && user.lockedUntil > now) return fail("locked", "Too many wrong PINs. Try again in 15 minutes.");
  if (!(await verifySecret(v.pin, user.pinHash))) {
    const failed = user.failedLogins + 1;
    const lockedUntil = failed >= MAX_FAILED_LOGINS ? new Date(now.getTime() + LOCK_MINUTES * 60_000) : null;
    await db
      .update(users)
      .set({ failedLogins: lockedUntil ? 0 : failed, lockedUntil })
      .where(eq(users.id, user.id));
    return lockedUntil ? fail("locked", "Too many wrong PINs. Try again in 15 minutes.") : fail("invalid", "Phone number or PIN is wrong.");
  }
  if (!user.active) return fail("inactive", "This login is switched off. Ask the owner.");
  if (!ANDROID_ROLES.includes(user.role)) return fail("wrong_app", "This login is for the website admin, not the phone app.");

  const scoped = LOCATION_SCOPED_ROLES.includes(user.role);
  let device: typeof devices.$inferSelect | undefined;
  if (v.deviceId) {
    [device] = await db.select().from(devices).where(eq(devices.id, v.deviceId)).limit(1);
    if (device?.revokedAt) return fail("device_revoked", "This phone has been switched off by an owner.");
  }
  const locationId = device?.locationId ?? v.locationId ?? user.locationIds[0];
  if (!locationId) return fail("no_location", "Your login has no counter or place yet. Ask the owner to add one.");
  if (scoped && !user.locationIds.includes(locationId)) return fail("wrong_location", "This phone belongs to another place.");
  const [loc] = await db
    .select()
    .from(locations)
    .where(and(eq(locations.id, locationId), isNull(locations.closedAt), isNull(locations.deletedAt)))
    .limit(1);
  if (!loc || SYSTEM_LOCATION_TYPES.includes(loc.type)) return fail("no_location", "That place is closed.");

  if (!device) {
    [device] = await db.insert(devices).values({ userId: user.id, locationId, model: v.model ?? null, appVersion: v.appVersion ?? null }).returning();
    await writeAudit(db, { userId: user.id, entity: "device", entityId: device!.id, action: "registered", after: { locationId, model: v.model } });
  } else {
    await db.update(devices).set({ userId: user.id, model: v.model ?? device.model, appVersion: v.appVersion ?? device.appVersion }).where(eq(devices.id, device.id));
  }
  const { token, hash } = newToken();
  const expiresAt = new Date(now.getTime() + DEVICE_SESSION_DAYS * 86_400_000);
  await db.insert(sessions).values({ userId: user.id, tokenHash: hash, expiresAt, userAgent: `android ${device!.id}`.slice(0, 300) });
  await db.update(users).set({ failedLogins: 0, lockedUntil: null, lastLoginAt: now }).where(eq(users.id, user.id));
  return { ok: true, token, expiresAt: expiresAt.toISOString(), deviceId: device!.id, user: deviceUser(user), location: deviceLocation(loc) };
}

export type DeviceContext = { user: SessionUser; device: typeof devices.$inferSelect; location: typeof locations.$inferSelect; language: string };

/** Check a phone's request: a live session, a phone that isn't switched off, and a place the person may use. */
export async function deviceContext(db: Db, token: string | null | undefined, deviceId: string | null | undefined): Promise<DeviceContext> {
  const user = await getSessionUser(db, token);
  if (!user) throw new AuthError("Please sign in again.");
  if (!deviceId || !/^[0-9a-f-]{36}$/.test(deviceId)) throw new AuthError("This phone isn't registered.");
  const [device] = await db.select().from(devices).where(eq(devices.id, deviceId)).limit(1);
  if (!device) throw new AuthError("This phone isn't registered.");
  if (device.revokedAt) throw new AuthError("This phone has been switched off by an owner.");
  if (LOCATION_SCOPED_ROLES.includes(user.role) && !user.locationIds.includes(device.locationId)) throw new AuthError("This phone belongs to another place.");
  const [location] = await db.select().from(locations).where(eq(locations.id, device.locationId)).limit(1);
  if (!location) throw new AuthError("This phone's place doesn't exist.");
  const [u] = await db.select({ language: users.language }).from(users).where(eq(users.id, user.id)).limit(1);
  return { user, device, location, language: u?.language ?? "mr" };
}

// ---------- Bootstrap ----------

async function packStockAt(db: Conn, locationId: string) {
  const levels = await stockLevels(db, { itemType: "pack", locationIds: [locationId] });
  const out = new Map<string, number>();
  for (const l of levels) out.set(l.itemId, (out.get(l.itemId) ?? 0) + l.qty);
  return out;
}

/** The counter's day that is open now, if any. */
async function openSessionAt(db: Conn, locationId: string) {
  const [s] = await db
    .select()
    .from(counterSessions)
    .where(and(eq(counterSessions.locationId, locationId), isNull(counterSessions.closedAt)))
    .orderBy(desc(counterSessions.openedAt))
    .limit(1);
  return s ?? null;
}

/** Everything the phone keeps offline: the place's packs with today's counter price, its stock, the open day and incoming transfers. */
export async function deviceBootstrap(db: Db, ctx: DeviceContext, now = new Date()): Promise<BootstrapResponse> {
  const channel = ctx.location.type === "stall" ? "stall" : "counter";
  const [packRows, prices, stock, open, incoming, bill] = await Promise.all([
    db.select().from(packs).where(and(eq(packs.active, true), isNull(packs.deletedAt))),
    currentPrices(db, undefined, now),
    packStockAt(db, ctx.location.id),
    db
      .select()
      .from(counterSessions)
      .where(and(eq(counterSessions.locationId, ctx.location.id), isNull(counterSessions.closedAt)))
      .orderBy(desc(counterSessions.openedAt))
      .limit(1),
    db
      .select({ id: transfers.id })
      .from(transfers)
      .where(and(eq(transfers.toLocationId, ctx.location.id), eq(transfers.status, "sent"))),
    getSetting(db, "counter_bill"),
  ]);
  const priceOf = (packId: string) =>
    prices.find((p) => p.packId === packId && p.channel === channel && p.currency === "INR" && !p.country)?.price ??
    prices.find((p) => p.packId === packId && p.channel === "base" && p.currency === "INR" && !p.country)?.price ??
    null;
  const sellable = packRows
    .filter((p) => (channel === "stall" ? p.sellsOn.stall : p.sellsOn.counter) || (stock.get(p.id) ?? 0) > 0)
    .flatMap((p) => {
      const price = priceOf(p.id);
      return price === null ? [] : [{ id: p.id, sku: p.sku, nameMr: p.nameMr, nameHi: p.nameHi, nameEn: p.nameEn, price, stock: stock.get(p.id) ?? 0, sort: p.sortOrder }];
    })
    .sort((a, b) => a.sort - b.sort)
    .map(({ sort: _sort, ...p }) => p);
  const details = await Promise.all(incoming.map((t) => transferDetail(db, t.id)));
  return {
    serverTime: now.toISOString(),
    user: deviceUser({ ...ctx.user, language: ctx.language }),
    location: deviceLocation(ctx.location),
    packs: sellable,
    openSession: open[0] ? { clientUuid: open[0].clientUuid, openedAt: open[0].openedAt.toISOString(), openingCash: open[0].openingCash } : null,
    incoming: details.map((d) => ({
      id: d.id,
      number: d.number,
      fromName: d.fromName,
      sentAt: d.sentAt ? d.sentAt.toISOString() : null,
      lines: d.lines.map((l) => ({ name: l.name, batchCode: l.batchCode, qty: l.qty })),
    })),
    bill,
  };
}

// ---------- Sync ----------

async function handleOpen(db: Db, ctx: DeviceContext, raw: unknown): Promise<SyncResult> {
  const e = openEvent.parse(raw);
  requirePermission(ctx.user, "counter:sell");
  const [existing] = await db.select({ id: counterSessions.id }).from(counterSessions).where(eq(counterSessions.clientUuid, e.clientUuid)).limit(1);
  if (existing) return { clientUuid: e.clientUuid, kind: "open", status: "duplicate" };
  // One day per counter: a second phone that opened while offline joins the day already open there.
  const already = await openSessionAt(db, ctx.location.id);
  if (already) return { clientUuid: e.clientUuid, kind: "open", status: "duplicate", message: "The counter's day was already open; this phone joined it." };
  const stock = await packStockAt(db, ctx.location.id);
  await db.insert(counterSessions).values({
    clientUuid: e.clientUuid,
    locationId: ctx.location.id,
    userId: ctx.user.id,
    deviceId: ctx.device.id,
    openedAt: e.openedAt,
    openingCash: e.openingCash,
    openingStockJson: e.openingStock.map((c) => ({ ...c, expected: stock.get(c.packId) ?? 0 })),
  });
  return { clientUuid: e.clientUuid, kind: "open", status: "ok" };
}

/**
 * Record a counter sale. Stock leaves the place oldest batch first. A sale made offline is real even if the
 * system shows too little stock (a transfer may not be received yet), so any shortfall is recorded without a
 * batch and shows up as a difference at the day close.
 */
async function handleSale(db: Db, ctx: DeviceContext, raw: unknown): Promise<SyncResult> {
  const e = saleEvent.parse(raw);
  requirePermission(ctx.user, "counter:sell");
  if (saleTotal(e.lines) !== e.total) throw new CounterError("The total doesn't match the lines.");
  if (e.soldAt.getTime() > Date.now() + 10 * 60_000) throw new CounterError("The sale time is in the future; check the phone's clock.");
  return withStockLock(db, async (tx) => {
    const [existing] = await tx.select({ id: counterSales.id }).from(counterSales).where(eq(counterSales.clientUuid, e.clientUuid)).limit(1);
    if (existing) return { clientUuid: e.clientUuid, kind: "sale", status: "duplicate" as const };
    const packIds = [...new Set(e.lines.map((l) => l.packId))];
    const found = await tx.select({ id: packs.id }).from(packs).where(inArray(packs.id, packIds));
    if (found.length !== packIds.length) throw new CounterError("One of the packs in this sale doesn't exist.");
    let sessionId: string | null = null;
    if (e.sessionClientUuid) {
      const [s] = await tx.select({ id: counterSessions.id }).from(counterSessions).where(eq(counterSessions.clientUuid, e.sessionClientUuid)).limit(1);
      sessionId = s?.id ?? null;
    }
    // A phone that joined the counter's day offline still has its own day id: count the sale in the open day.
    sessionId ??= (await openSessionAt(tx, ctx.location.id))?.id ?? null;
    const lines: { packId: string; qty: number; unitPrice: number; batchId: string | null }[] = [];
    const moves: Movement[] = [];
    for (const l of e.lines) {
      const res = await tx.execute(sql`
        select sl.batch_id, sl.qty from stock_levels sl left join batches b on b.id = sl.batch_id
        where sl.item_type = 'pack' and sl.item_id = ${l.packId}::uuid and sl.location_id = ${ctx.location.id}::uuid and sl.qty > 0
        order by b.filled_on nulls first, b.code nulls first`);
      let left = l.qty;
      for (const r of rowsOf<{ batch_id: string | null; qty: number }>(res)) {
        if (left === 0) break;
        const take = Math.min(left, Number(r.qty));
        lines.push({ packId: l.packId, qty: take, unitPrice: l.unitPrice, batchId: r.batch_id });
        left -= take;
      }
      if (left > 0) lines.push({ packId: l.packId, qty: left, unitPrice: l.unitPrice, batchId: null });
    }
    const [sale] = await tx
      .insert(counterSales)
      .values({
        clientUuid: e.clientUuid,
        sessionId,
        locationId: ctx.location.id,
        userId: ctx.user.id,
        deviceId: ctx.device.id,
        linesJson: lines,
        paymentType: e.paymentType,
        total: e.total,
        buyerPhone: e.buyerPhone ? normalisePhone(e.buyerPhone) : null,
        soldAt: e.soldAt,
      })
      .returning();
    for (const l of lines) {
      moves.push({ itemType: "pack", itemId: l.packId, batchId: l.batchId, from: ctx.location.id, qty: l.qty, reason: "sale", refType: "counter_sale", refId: sale!.id, userId: ctx.user.id, at: e.soldAt });
    }
    await recordMovements(tx, moves);
    return { clientUuid: e.clientUuid, kind: "sale", status: "ok" as const };
  });
}

async function sessionSales(db: Conn, sessionId: string) {
  const res = await db.execute(sql`
    select payment_type, coalesce(sum(total), 0)::bigint as total from counter_sales where session_id = ${sessionId}::uuid group by payment_type`);
  const rows = rowsOf<{ payment_type: string; total: number | string }>(res);
  const of = (t: string) => Number(rows.find((r) => r.payment_type === t)?.total ?? 0);
  return { cash: of("cash"), upi: of("upi") };
}

export type ClosingStock = { packs: { packId: string; expected: number; counted: number }[]; expectedCash: number; expectedUpi: number; upiDifference: number };

async function handleClose(db: Db, ctx: DeviceContext, raw: unknown): Promise<SyncResult> {
  const e = closeEvent.parse(raw);
  requirePermission(ctx.user, "counter:sell");
  return withStockLock(db, async (tx) => {
    const [own] = await tx.select().from(counterSessions).where(eq(counterSessions.clientUuid, e.clientUuid)).limit(1);
    const s = own ?? (await openSessionAt(tx, ctx.location.id));
    if (!s) throw new CounterError("That day was never opened on the server; sync the opening first.");
    if (s.closedAt) return { clientUuid: e.clientUuid, kind: "close", status: "duplicate" as const };
    const stock = await packStockAt(tx, s.locationId);
    const sold = await sessionSales(tx, s.id);
    const expectedCash = s.openingCash + sold.cash;
    const counted = new Map(e.closingStock.map((c) => [c.packId, c.counted]));
    const packIds = new Set([...counted.keys(), ...[...stock.entries()].filter(([, q]) => q !== 0).map(([id]) => id)]);
    const closing: ClosingStock = {
      packs: [...packIds].map((packId) => ({ packId, expected: stock.get(packId) ?? 0, counted: counted.get(packId) ?? 0 })),
      expectedCash,
      expectedUpi: sold.upi,
      upiDifference: e.upiTotal - sold.upi,
    };
    const stockOff = closing.packs.some((p) => p.counted !== p.expected);
    const variance = e.cashCounted - expectedCash;
    await tx
      .update(counterSessions)
      .set({
        closedAt: e.closedAt,
        cashCounted: e.cashCounted,
        upiTotal: e.upiTotal,
        closingStockJson: closing,
        variance,
        reviewStatus: variance === 0 && closing.upiDifference === 0 && !stockOff ? "matched" : "to_review",
        updatedAt: new Date(),
      })
      .where(eq(counterSessions.id, s.id));
    await writeAudit(tx, { userId: ctx.user.id, entity: "counter_session", entityId: s.id, action: "closed", after: { cashCounted: e.cashCounted, upiTotal: e.upiTotal, variance, closing } });
    return { clientUuid: e.clientUuid, kind: "close", status: "ok" as const };
  });
}

async function handleCollection(db: Db, ctx: DeviceContext, raw: unknown): Promise<SyncResult> {
  const e = collectionEvent.parse(raw);
  const { kind: _kind, ...input } = e;
  await recordCollection(db, ctx.user, { ...input, bathDay: (input.bathDay ?? null) as never });
  return { clientUuid: e.clientUuid, kind: "collection", status: "ok" };
}

const KNOWN = new Set(["CounterError", "AuthError", "StockError", "ProductionError", "ZodError", "TransferError"]);

/** Take a batch of events from the phone, in order. Each is stored once; one bad event doesn't stop the rest. */
export async function syncDevice(db: Db, ctx: DeviceContext, input: SyncRequest, now = new Date()): Promise<SyncResponse> {
  const req = syncRequest.parse(input);
  const results: SyncResult[] = [];
  for (const ev of req.events) {
    try {
      if (ev.kind === "open") results.push(await handleOpen(db, ctx, ev));
      else if (ev.kind === "sale") results.push(await handleSale(db, ctx, ev));
      else if (ev.kind === "close") results.push(await handleClose(db, ctx, ev));
      else results.push(await handleCollection(db, ctx, ev));
    } catch (err) {
      if (!(err instanceof Error) || !KNOWN.has(err.name)) throw err;
      results.push({ clientUuid: ev.clientUuid, kind: ev.kind, status: "error", message: err.message });
    }
  }
  const left = Math.max(0, req.queuedCount - results.filter((r) => r.status !== "error").length);
  await db
    .update(devices)
    .set({ lastSyncAt: now, queuedCount: left, appVersion: req.appVersion ?? ctx.device.appVersion })
    .where(eq(devices.id, ctx.device.id));
  const stock = await packStockAt(db, ctx.location.id);
  return { results, stock: [...stock.entries()].map(([packId, qty]) => ({ packId, qty })), serverTime: now.toISOString() };
}

/** Take a transfer in from the phone. */
export async function deviceReceiveTransfer(db: Db, ctx: DeviceContext, transferId: string, input: ReceiveRequest) {
  const v = receiveRequest.parse(input);
  const [t] = await db.select({ toLocationId: transfers.toLocationId }).from(transfers).where(eq(transfers.id, transferId)).limit(1);
  if (!t || t.toLocationId !== ctx.location.id) throw new CounterError("That transfer isn't for this place.");
  return receiveTransfer(db, ctx.user, transferId, { lines: v.lines, note: v.note });
}

// ---------- Admin: live counters and day closes ----------

/** Today's sales, staff on shift and phones for each counter and stall. */
export async function liveCounters(db: Db, now = new Date()) {
  const dayStart = istDayStart(istDate(now));
  const [locs, sales, open, devs, staff] = await Promise.all([
    db
      .select()
      .from(locations)
      .where(and(inArray(locations.type, ["counter", "stall"]), isNull(locations.closedAt), isNull(locations.deletedAt))),
    db.select().from(counterSales).where(gte(counterSales.soldAt, dayStart)),
    db.select().from(counterSessions).where(isNull(counterSessions.closedAt)),
    db.select().from(devices).orderBy(desc(devices.lastSyncAt)),
    db.select({ id: users.id, name: users.name }).from(users),
  ]);
  const nameOf = (id: string | null) => staff.find((u) => u.id === id)?.name ?? null;
  return locs
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((l) => {
      const mine = sales.filter((s) => s.locationId === l.id);
      return {
        id: l.id,
        code: l.code,
        name: l.name,
        type: l.type,
        cash: mine.filter((s) => s.paymentType === "cash").reduce((s, r) => s + r.total, 0),
        upi: mine.filter((s) => s.paymentType === "upi").reduce((s, r) => s + r.total, 0),
        bills: mine.length,
        units: mine.reduce((s, r) => s + r.linesJson.reduce((x, line) => x + line.qty, 0), 0),
        onShift: open.filter((s) => s.locationId === l.id).map((s) => ({ name: nameOf(s.userId), openedAt: s.openedAt })),
        devices: devs
          .filter((d) => d.locationId === l.id)
          .map((d) => ({ id: d.id, model: d.model, user: nameOf(d.userId), lastSyncAt: d.lastSyncAt, queued: d.queuedCount, appVersion: d.appVersion, revoked: !!d.revokedAt })),
      };
    });
}

export async function listDayCloses(db: Db, f: { status?: "to_review" | "all"; limit?: number } = {}) {
  const rows = await db
    .select()
    .from(counterSessions)
    .where(f.status === "to_review" ? eq(counterSessions.reviewStatus, "to_review") : undefined)
    .orderBy(desc(counterSessions.openedAt))
    .limit(f.limit ?? 100);
  const locs = new Map((await db.select({ id: locations.id, name: locations.name }).from(locations)).map((l) => [l.id, l.name]));
  const people = new Map((await db.select({ id: users.id, name: users.name }).from(users)).map((u) => [u.id, u.name]));
  return rows.map((s) => ({
    id: s.id,
    place: locs.get(s.locationId) ?? "?",
    by: people.get(s.userId) ?? "?",
    openedAt: s.openedAt,
    closedAt: s.closedAt,
    openingCash: s.openingCash,
    cashCounted: s.cashCounted,
    upiTotal: s.upiTotal,
    variance: s.variance,
    closing: s.closingStockJson as ClosingStock | null,
    reviewStatus: s.reviewStatus,
    reviewNote: s.reviewNote,
  }));
}

export async function dayCloseDetail(db: Db, id: string) {
  const [s] = await db.select().from(counterSessions).where(eq(counterSessions.id, id)).limit(1);
  if (!s) throw new CounterError("That day doesn't exist.");
  const [loc] = await db.select().from(locations).where(eq(locations.id, s.locationId)).limit(1);
  const people = new Map((await db.select({ id: users.id, name: users.name }).from(users)).map((u) => [u.id, u.name]));
  const packNames = new Map((await db.select({ id: packs.id, name: packs.nameEn }).from(packs)).map((p) => [p.id, p.name]));
  const sales = await db.select().from(counterSales).where(eq(counterSales.sessionId, s.id)).orderBy(desc(counterSales.soldAt));
  const closing = s.closingStockJson as ClosingStock | null;
  return {
    ...s,
    place: loc?.name ?? "?",
    by: people.get(s.userId) ?? "?",
    reviewedByName: s.reviewedBy ? (people.get(s.reviewedBy) ?? null) : null,
    closing: closing ? { ...closing, packs: closing.packs.map((p) => ({ ...p, name: packNames.get(p.packId) ?? "?" })) } : null,
    opening: ((s.openingStockJson as { packId: string; counted: number; expected: number }[] | null) ?? []).map((p) => ({ ...p, name: packNames.get(p.packId) ?? "?" })),
    sales: sales.map((x) => ({
      id: x.id,
      soldAt: x.soldAt,
      by: people.get(x.userId) ?? "?",
      paymentType: x.paymentType,
      total: x.total,
      lines: x.linesJson.map((l) => ({ ...l, name: packNames.get(l.packId) ?? "?" })),
    })),
  };
}

/**
 * An owner reviews a day close. Approving puts the counted stock on the books: units short go to write-off,
 * units over come back into stock, each with the note.
 */
export async function reviewDayClose(db: Db, actor: SessionUser, id: string, decision: "approve" | "query", note?: string) {
  requirePermission(actor, "stock:write_off");
  const why = note?.trim() ?? "";
  if (decision === "query" && !why) throw new CounterError("Say what needs checking.");
  return withStockLock(db, async (tx) => {
    const [s] = await tx.select().from(counterSessions).where(eq(counterSessions.id, id)).for("update").limit(1);
    if (!s) throw new CounterError("That day doesn't exist.");
    if (!s.closedAt) throw new CounterError("This day isn't closed yet.");
    if (s.reviewStatus === "approved") throw new CounterError("This day is already approved.");
    if (decision === "approve") {
      const closing = s.closingStockJson as ClosingStock | null;
      const sys = await systemLocations(tx);
      const moves: Movement[] = [];
      for (const p of closing?.packs ?? []) {
        // Expected was worked out at the close, after that day's sales had synced.
        const diff = p.counted - p.expected;
        if (diff < 0) moves.push({ itemType: "pack", itemId: p.packId, from: s.locationId, to: sys.writeOff, qty: -diff, reason: "count_short", refType: "counter_session", refId: s.id, userId: actor.id });
        if (diff > 0) moves.push({ itemType: "pack", itemId: p.packId, to: s.locationId, qty: diff, reason: "count_over", refType: "counter_session", refId: s.id, userId: actor.id });
      }
      await recordMovements(tx, moves);
    }
    const [after] = await tx
      .update(counterSessions)
      .set({ reviewStatus: decision === "approve" ? "approved" : "queried", reviewedBy: actor.id, reviewNote: why || null, updatedAt: new Date() })
      .where(eq(counterSessions.id, id))
      .returning();
    await writeAudit(tx, { userId: actor.id, entity: "counter_session", entityId: id, action: decision === "approve" ? "approved" : "queried", before: s, after });
    return after!;
  });
}

/** Switch a lost or replaced phone off. Its sign-ins stop working at once. */
export async function revokeDevice(db: Db, actor: SessionUser, deviceId: string) {
  requirePermission(actor, "users:write");
  const [after] = await db.update(devices).set({ revokedAt: new Date() }).where(eq(devices.id, deviceId)).returning();
  if (!after) throw new CounterError("That phone doesn't exist.");
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.userAgent, `android ${deviceId}`), isNull(sessions.revokedAt)));
  await writeAudit(db, { userId: actor.id, entity: "device", entityId: deviceId, action: "revoked", after });
  return after;
}
