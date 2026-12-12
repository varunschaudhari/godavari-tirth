import * as SQLite from "expo-sqlite";
import type { SyncEvent } from "@gt/shared/contracts";
import type { QueuedEvent } from "./logic/queue";
import type { LocalSale } from "./logic/day";

/**
 * Everything the counter needs to keep working without network lives here:
 * settings and the last catalogue (kv), events waiting to go to the server (queue),
 * this phone's sales (sales) and the staff who have signed in on it (staff).
 */
const db = SQLite.openDatabaseSync("counter.db");

db.execSync(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS queue (
    client_uuid TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued',
    error TEXT
  );
  CREATE TABLE IF NOT EXISTS sales (
    client_uuid TEXT PRIMARY KEY NOT NULL,
    session_uuid TEXT,
    sold_at TEXT NOT NULL,
    payment_type TEXT NOT NULL,
    total INTEGER NOT NULL,
    lines TEXT NOT NULL,
    buyer_phone TEXT,
    user_id TEXT NOT NULL,
    synced INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS sales_session ON sales (session_uuid);
  CREATE TABLE IF NOT EXISTS staff (
    user_id TEXT PRIMARY KEY NOT NULL,
    phone TEXT NOT NULL UNIQUE,
    salt TEXT NOT NULL,
    pin_hash TEXT NOT NULL,
    user_json TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
`);

export function kvGet<T>(key: string): T | null {
  const row = db.getFirstSync<{ value: string }>("SELECT value FROM kv WHERE key = ?", [key]);
  return row ? (JSON.parse(row.value) as T) : null;
}

export function kvSet(key: string, value: unknown) {
  if (value === null || value === undefined) db.runSync("DELETE FROM kv WHERE key = ?", [key]);
  else db.runSync("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [key, JSON.stringify(value)]);
}

export function enqueue(userId: string, event: SyncEvent & { clientUuid: string }) {
  db.runSync("INSERT OR IGNORE INTO queue (client_uuid, user_id, kind, body, created_at) VALUES (?, ?, ?, ?, ?)", [
    // A close reuses the day's id, so give its queue row its own key.
    event.kind === "close" ? `close:${event.clientUuid}` : event.clientUuid,
    userId,
    event.kind,
    JSON.stringify(event),
    new Date().toISOString(),
  ]);
}

type QueueRow = { client_uuid: string; user_id: string; kind: string; body: string; created_at: string; status: string; error: string | null };

export function listQueue(): QueuedEvent[] {
  return db.getAllSync<QueueRow>("SELECT * FROM queue ORDER BY created_at").map((r) => ({
    clientUuid: r.client_uuid,
    userId: r.user_id,
    kind: r.kind as QueuedEvent["kind"],
    body: JSON.parse(r.body) as SyncEvent,
    createdAt: r.created_at,
    status: r.status === "error" ? "error" : "queued",
    error: r.error,
  }));
}

/** The server answers by the event's own id; a close's queue row is keyed "close:<day id>". */
export function finishQueued(done: { clientUuid: string; kind: string }[], failed: { clientUuid: string; kind: string; message: string }[]) {
  const key = (e: { clientUuid: string; kind: string }) => (e.kind === "close" ? `close:${e.clientUuid}` : e.clientUuid);
  db.withTransactionSync(() => {
    for (const d of done) {
      db.runSync("DELETE FROM queue WHERE client_uuid = ?", [key(d)]);
      if (d.kind === "sale") db.runSync("UPDATE sales SET synced = 1 WHERE client_uuid = ?", [d.clientUuid]);
    }
    for (const f of failed) db.runSync("UPDATE queue SET status = 'error', error = ? WHERE client_uuid = ?", [f.message, key(f)]);
  });
}

/** Put refused events back in line, after the owner fixed the cause (a "Retry" on the sync screen). */
export function retryFailed() {
  db.runSync("UPDATE queue SET status = 'queued', error = NULL WHERE status = 'error'");
}

export function saveSale(sale: LocalSale & { buyerPhone: string | null; userId: string; lines: { packId: string; qty: number; unitPrice: number }[] }) {
  db.runSync(
    "INSERT OR IGNORE INTO sales (client_uuid, session_uuid, sold_at, payment_type, total, lines, buyer_phone, user_id, synced) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)",
    [sale.clientUuid, sale.sessionUuid, sale.soldAt, sale.paymentType, sale.total, JSON.stringify(sale.lines), sale.buyerPhone, sale.userId],
  );
}

type SaleRow = { client_uuid: string; session_uuid: string | null; sold_at: string; payment_type: string; total: number; lines: string; synced: number };
export type StoredSale = LocalSale & { lines: { packId: string; qty: number; unitPrice: number }[] };

export function listSales(sessionUuid: string | null): StoredSale[] {
  const rows = sessionUuid
    ? db.getAllSync<SaleRow>("SELECT * FROM sales WHERE session_uuid = ? ORDER BY sold_at DESC", [sessionUuid])
    : db.getAllSync<SaleRow>("SELECT * FROM sales WHERE synced = 0 ORDER BY sold_at DESC");
  return rows.map((r) => ({
    clientUuid: r.client_uuid,
    sessionUuid: r.session_uuid,
    soldAt: r.sold_at,
    paymentType: r.payment_type === "upi" ? "upi" : "cash",
    total: r.total,
    lines: JSON.parse(r.lines) as StoredSale["lines"],
    synced: r.synced === 1,
  }));
}

/** Sales the server hasn't confirmed yet, from any day: they still come off the stock the phone shows. */
export function unsyncedSales(): StoredSale[] {
  return listSales(null);
}

/** Keep the phone small: synced sales older than 14 days go. */
export function pruneOldSales() {
  const cutoff = new Date(Date.now() - 14 * 86_400_000).toISOString();
  db.runSync("DELETE FROM sales WHERE synced = 1 AND sold_at < ?", [cutoff]);
}

export type StaffRow = { userId: string; phone: string; salt: string; pinHash: string; user: unknown; expiresAt: string };

export function getStaffByPhone(phone: string): StaffRow | null {
  const r = db.getFirstSync<{ user_id: string; phone: string; salt: string; pin_hash: string; user_json: string; expires_at: string }>("SELECT * FROM staff WHERE phone = ?", [phone]);
  return r ? { userId: r.user_id, phone: r.phone, salt: r.salt, pinHash: r.pin_hash, user: JSON.parse(r.user_json), expiresAt: r.expires_at } : null;
}

export function getStaff(userId: string): StaffRow | null {
  const r = db.getFirstSync<{ phone: string }>("SELECT phone FROM staff WHERE user_id = ?", [userId]);
  return r ? getStaffByPhone(r.phone) : null;
}

export function saveStaff(s: StaffRow) {
  db.runSync("DELETE FROM staff WHERE phone = ? AND user_id <> ?", [s.phone, s.userId]);
  db.runSync(
    "INSERT INTO staff (user_id, phone, salt, pin_hash, user_json, expires_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET phone = excluded.phone, salt = excluded.salt, pin_hash = excluded.pin_hash, user_json = excluded.user_json, expires_at = excluded.expires_at",
    [s.userId, s.phone, s.salt, s.pinHash, JSON.stringify(s.user), s.expiresAt],
  );
}

export function removeStaff(userId: string) {
  db.runSync("DELETE FROM staff WHERE user_id = ?", [userId]);
}

/** A revoked phone forgets everything except events still waiting to be sent. */
export function wipeForRevokedDevice() {
  db.execSync("DELETE FROM staff; DELETE FROM kv WHERE key <> 'config';");
}
