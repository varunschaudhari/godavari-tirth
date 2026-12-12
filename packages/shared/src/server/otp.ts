import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { randomInt } from "node:crypto";
import { otpCodes } from "../db/schema";
import { normalisePhone } from "./auth";
import { rowsOf } from "./home";
import { newToken, sha256 } from "./password";
import type { Conn } from "./stock";

/**
 * Buyers check out by phone with a one-time code (spec: no buyer accounts in v1).
 * Codes go by WhatsApp, with SMS as the fallback, through an OtpSender. Only hashes are stored.
 */
export interface OtpSender {
  readonly name: string;
  send(phone: string, code: string): Promise<void>;
}

export class OtpError extends Error {
  override name = "OtpError";
}

export const OTP_MINUTES = 10;
export const OTP_TOKEN_MINUTES = 30;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_PER_WINDOW = 3;

const codeHash = (phone: string, code: string) => sha256(`otp:${phone}:${code}`);

/** Sends a new code. At most three codes per number every 10 minutes. */
export async function requestOtp(db: Conn, sender: OtpSender, rawPhone: string, now = new Date()) {
  const phone = normalisePhone(rawPhone);
  if (!/^\+\d{10,15}$/.test(phone)) throw new OtpError("That mobile number looks wrong.");
  const since = new Date(now.getTime() - OTP_MINUTES * 60_000);
  const res = await db.execute(sql`select count(*)::int as n from otp_codes where phone = ${phone} and created_at > ${since.toISOString()}::timestamptz`);
  if (Number(rowsOf<{ n: number }>(res)[0]?.n ?? 0) >= OTP_MAX_PER_WINDOW) throw new OtpError("Too many codes asked for this number. Try again in 10 minutes.");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.insert(otpCodes).values({ phone, codeHash: codeHash(phone, code), expiresAt: new Date(now.getTime() + OTP_MINUTES * 60_000), createdAt: now });
  await sender.send(phone, code);
  return { phone };
}

/** Checks the newest code for the number. Right code: a token the checkout presents within 30 minutes. */
export async function verifyOtp(db: Conn, rawPhone: string, code: string, now = new Date()) {
  const phone = normalisePhone(rawPhone);
  const [row] = await db
    .select()
    .from(otpCodes)
    .where(and(eq(otpCodes.phone, phone), isNull(otpCodes.verifiedAt), gt(otpCodes.expiresAt, now)))
    .orderBy(desc(otpCodes.createdAt))
    .limit(1);
  if (!row) throw new OtpError("That code has expired. Ask for a new one.");
  if (row.attempts >= OTP_MAX_ATTEMPTS) throw new OtpError("Too many wrong tries. Ask for a new code.");
  if (row.codeHash !== codeHash(phone, code.trim())) {
    await db.update(otpCodes).set({ attempts: row.attempts + 1 }).where(eq(otpCodes.id, row.id));
    throw new OtpError("That code isn't right.");
  }
  const { token, hash } = newToken();
  await db.update(otpCodes).set({ verifiedAt: now, tokenHash: hash }).where(eq(otpCodes.id, row.id));
  return { phone, token };
}

/** Uses a verified token for one order. Throws if it isn't for this number, is used, or is too old. */
export async function consumeOtpToken(db: Conn, rawPhone: string, token: string, now = new Date()) {
  const phone = normalisePhone(rawPhone);
  const [row] = await db.select().from(otpCodes).where(eq(otpCodes.tokenHash, sha256(token))).limit(1);
  if (!row || row.phone !== phone || !row.verifiedAt) throw new OtpError("Please confirm your mobile number again.");
  if (row.usedAt) throw new OtpError("Please confirm your mobile number again.");
  if (now.getTime() - row.verifiedAt.getTime() > OTP_TOKEN_MINUTES * 60_000) throw new OtpError("Your number was confirmed too long ago. Confirm it again.");
  await db.update(otpCodes).set({ usedAt: now }).where(eq(otpCodes.id, row.id));
}

/** For development and the VPS before WhatsApp is approved: keeps the last code per number in memory and logs that one was sent. */
export class DevOtpSender implements OtpSender {
  readonly name = "dev";
  readonly sent = new Map<string, string>();
  async send(phone: string, code: string) {
    this.sent.set(phone, code);
    console.info(`[otp] code for ${phone.slice(0, 5)}***** is ready (dev sender)`);
  }
}
