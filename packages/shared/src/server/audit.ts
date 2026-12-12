import type { Db } from "../db";
import { auditLog } from "../db/schema";

type Tx = Pick<Db, "insert">;

/** Actor id used by setup scripts; stored as a null user in the audit log. */
export const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000000";

export async function writeAudit(
  db: Tx,
  entry: { userId: string | null; entity: string; entityId?: string | null; action: string; before?: unknown; after?: unknown },
) {
  await db.insert(auditLog).values({
    userId: entry.userId === SYSTEM_USER_ID ? null : entry.userId,
    entity: entry.entity,
    entityId: entry.entityId ?? null,
    action: entry.action,
    beforeJson: redact(entry.before),
    afterJson: redact(entry.after),
  });
}

const SECRET_KEYS = new Set(["passwordHash", "pinHash", "password", "pin", "tokenHash", "token"]);

/** Never put hashes or secrets in the audit log. */
export function redact(value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (Array.isArray(value)) return value.map(redact);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, SECRET_KEYS.has(k) ? "[hidden]" : redact(v)]),
    );
  }
  return value;
}
