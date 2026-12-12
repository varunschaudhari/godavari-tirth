import { and, eq, gt, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Role } from "../constants";
import { ROLES } from "../constants";
import { can, LOCATION_SCOPED_ROLES, WEB_ROLES } from "../auth/permissions";
import type { Db } from "../db";
import { sessions, users } from "../db/schema";
import { writeAudit } from "./audit";
import { generatePassword, generatePin, hashSecret, newToken, passwordProblem, sha256, verifySecret } from "./password";

export const SESSION_DAYS = 7;
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

export type SessionUser = {
  id: string;
  name: string;
  role: Role;
  email: string | null;
  phone: string | null;
  locationIds: string[];
  partnerId: string | null;
  shareholderKey: string | null;
  mustChangePassword: boolean;
};

const toSessionUser = (u: typeof users.$inferSelect): SessionUser => ({
  id: u.id,
  name: u.name,
  role: u.role,
  email: u.email,
  phone: u.phone,
  locationIds: u.locationIds,
  partnerId: u.partnerId,
  shareholderKey: u.shareholderKey,
  mustChangePassword: u.mustChangePassword,
});

/** Phone numbers are stored as +91XXXXXXXXXX; a bare 10-digit Indian number gets +91. */
export function normalisePhone(input: string): string {
  const digits = input.replace(/[^\d+]/g, "");
  if (/^\d{10}$/.test(digits)) return `+91${digits}`;
  if (/^91\d{10}$/.test(digits)) return `+${digits}`;
  return digits.startsWith("+") ? digits : `+${digits}`;
}

export function normaliseEmail(input: string): string {
  return input.trim().toLowerCase();
}

function identifierWhere(identifier: string) {
  const id = identifier.trim();
  return id.includes("@") ? eq(users.email, normaliseEmail(id)) : eq(users.phone, normalisePhone(id));
}

export type LoginResult =
  | { ok: true; token: string; expiresAt: Date; user: SessionUser }
  | { ok: false; reason: "invalid" | "locked" | "inactive" | "wrong_app"; lockedUntil?: Date };

export async function login(
  db: Db,
  input: { identifier: string; password: string; userAgent?: string | null; ip?: string | null; app?: "web" | "android" },
  now = new Date(),
): Promise<LoginResult> {
  const [user] = await db.select().from(users).where(and(identifierWhere(input.identifier), isNull(users.deletedAt))).limit(1);
  if (!user) {
    // Spend about the same time as a real check so a wrong identifier isn't faster.
    await verifySecret(input.password, "scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=");
    return { ok: false, reason: "invalid" };
  }
  if (user.lockedUntil && user.lockedUntil > now) return { ok: false, reason: "locked", lockedUntil: user.lockedUntil };
  const valid = await verifySecret(input.password, user.passwordHash);
  if (!valid) {
    const failed = user.failedLogins + 1;
    const lockedUntil = failed >= MAX_FAILED_LOGINS ? new Date(now.getTime() + LOCK_MINUTES * 60_000) : null;
    await db
      .update(users)
      .set({ failedLogins: lockedUntil ? 0 : failed, lockedUntil })
      .where(eq(users.id, user.id));
    if (lockedUntil) {
      await writeAudit(db, { userId: user.id, entity: "user", entityId: user.id, action: "locked_after_failed_logins" });
      return { ok: false, reason: "locked", lockedUntil };
    }
    return { ok: false, reason: "invalid" };
  }
  if (!user.active) return { ok: false, reason: "inactive" };
  if ((input.app ?? "web") === "web" && !WEB_ROLES.includes(user.role)) return { ok: false, reason: "wrong_app" };

  const { token, hash } = newToken();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 86_400_000);
  await db.insert(sessions).values({
    userId: user.id,
    tokenHash: hash,
    expiresAt,
    userAgent: input.userAgent?.slice(0, 300) ?? null,
    ip: input.ip ?? null,
  });
  await db.update(users).set({ failedLogins: 0, lockedUntil: null, lastLoginAt: now }).where(eq(users.id, user.id));
  return { ok: true, token, expiresAt, user: toSessionUser(user) };
}

export async function getSessionUser(db: Db, token: string | undefined | null, now = new Date()): Promise<SessionUser | null> {
  if (!token) return null;
  const rows = await db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.tokenHash, sha256(token)),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, now),
        eq(users.active, true),
        isNull(users.deletedAt),
      ),
    )
    .limit(1);
  const row = rows[0];
  return row ? toSessionUser(row.user) : null;
}

export async function logout(db: Db, token: string) {
  await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.tokenHash, sha256(token)));
}

async function revokeAllSessions(db: Db, userId: string, exceptTokenHash?: string) {
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(sessions.userId, userId),
        isNull(sessions.revokedAt),
        exceptTokenHash ? sql`${sessions.tokenHash} <> ${exceptTokenHash}` : undefined,
      ),
    );
}

export async function changePassword(
  db: Db,
  input: { userId: string; currentPassword: string; newPassword: string; keepToken?: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const [user] = await db.select().from(users).where(eq(users.id, input.userId)).limit(1);
  if (!user) return { ok: false, error: "User not found." };
  if (!(await verifySecret(input.currentPassword, user.passwordHash))) return { ok: false, error: "The current password is wrong." };
  const problem = passwordProblem(input.newPassword);
  if (problem) return { ok: false, error: problem };
  if (input.newPassword === input.currentPassword) return { ok: false, error: "Choose a password different from the current one." };
  await db
    .update(users)
    .set({ passwordHash: await hashSecret(input.newPassword), mustChangePassword: false })
    .where(eq(users.id, user.id));
  await revokeAllSessions(db, user.id, input.keepToken ? sha256(input.keepToken) : undefined);
  await writeAudit(db, { userId: user.id, entity: "user", entityId: user.id, action: "password_changed" });
  return { ok: true };
}

export const newUserSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().optional().or(z.literal("").transform(() => undefined)),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[\d\s-]{10,16}$/, "Enter a 10-digit mobile number or one with a country code")
      .optional()
      .or(z.literal("").transform(() => undefined)),
    role: z.enum(ROLES),
    locationIds: z.array(z.string().uuid()).default([]),
    partnerId: z.string().uuid().optional(),
    shareholderKey: z.enum(["mandir", "anand", "ashaparth"]).optional(),
    language: z.enum(["mr", "hi", "en"]).default("en"),
  })
  .refine((v) => v.email || v.phone, { message: "Give an email or a phone number.", path: ["email"] })
  .refine((v) => !LOCATION_SCOPED_ROLES.includes(v.role) || v.locationIds.length > 0, {
    message: "Pick at least one location for this role.",
    path: ["locationIds"],
  })
  .refine((v) => v.role !== "partner" || v.partnerId, { message: "Pick the partner for this login.", path: ["partnerId"] })
  .refine((v) => v.role !== "shareholder" || v.shareholderKey, { message: "Pick whose share this login reads.", path: ["shareholderKey"] });
export type NewUserInput = z.input<typeof newUserSchema>;

export class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthError";
  }
}

function requireOwner(actor: SessionUser) {
  if (!can(actor.role, "users:write")) throw new AuthError("Only an owner can change users.");
}

/**
 * Add a login. The app makes the first password (and a 4-digit PIN for Android roles);
 * the person must change the password at first sign-in. Returns them once, for the owner to pass on.
 */
export async function createUser(db: Db, actor: SessionUser, input: NewUserInput) {
  requireOwner(actor);
  const v = newUserSchema.parse(input);
  const firstPassword = generatePassword();
  const pin = generatePin();
  const [created] = await db
    .insert(users)
    .values({
      name: v.name,
      email: v.email ? normaliseEmail(v.email) : null,
      phone: v.phone ? normalisePhone(v.phone) : null,
      role: v.role,
      locationIds: v.locationIds,
      partnerId: v.partnerId ?? null,
      shareholderKey: v.shareholderKey ?? null,
      language: v.language,
      passwordHash: await hashSecret(firstPassword),
      pinHash: await hashSecret(pin),
      mustChangePassword: true,
    })
    .returning();
  if (!created) throw new Error("User not created");
  await writeAudit(db, { userId: actor.id, entity: "user", entityId: created.id, action: "created", after: created });
  return { user: toSessionUser(created), firstPassword, pin };
}

export async function resetPassword(db: Db, actor: SessionUser, userId: string) {
  requireOwner(actor);
  const password = generatePassword();
  const pin = generatePin();
  const [updated] = await db
    .update(users)
    .set({ passwordHash: await hashSecret(password), pinHash: await hashSecret(pin), mustChangePassword: true, failedLogins: 0, lockedUntil: null })
    .where(eq(users.id, userId))
    .returning({ id: users.id });
  if (!updated) throw new AuthError("User not found.");
  await revokeAllSessions(db, userId);
  await writeAudit(db, { userId: actor.id, entity: "user", entityId: userId, action: "password_reset" });
  return { password, pin };
}

export async function setUserActive(db: Db, actor: SessionUser, userId: string, active: boolean) {
  requireOwner(actor);
  if (userId === actor.id && !active) throw new AuthError("You can't switch off your own login.");
  if (!active) {
    const [target] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (target?.role === "owner") {
      const owners = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, "owner"), eq(users.active, true), isNull(users.deletedAt)));
      if (owners.length <= 1) throw new AuthError("At least one owner must stay active.");
    }
  }
  await db.update(users).set({ active }).where(eq(users.id, userId));
  if (!active) await revokeAllSessions(db, userId);
  await writeAudit(db, { userId: actor.id, entity: "user", entityId: userId, action: active ? "enabled" : "disabled" });
}

/** Find a user by email or phone (for scripts). */
export async function findUserByIdentifier(db: Db, identifier: string) {
  const [u] = await db.select().from(users).where(or(identifierWhere(identifier))).limit(1);
  return u ?? null;
}
