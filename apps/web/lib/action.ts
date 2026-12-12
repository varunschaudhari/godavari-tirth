import "server-only";
import { z } from "zod";

/** A problem with what was typed in a form. */
export class FormError extends Error {
  override name = "FormError";
}

export type ActionState = { error?: string; ok?: string } | undefined;

const KNOWN = new Set(["FormError", "AuthError", "StockError", "CatalogueError", "ApprovalError", "ProductionError", "TransferError", "CounterError", "OrderError", "PaymentError", "OtpError"]);

/** Turn the errors our own code throws into a message for the form; anything else is a real bug and is rethrown. */
export function toMessage(e: unknown): string {
  if (e instanceof z.ZodError) {
    return e.issues.map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message)).join(" ");
  }
  if (e instanceof Error && KNOWN.has(e.name)) return e.message;
  throw e;
}

export async function attempt(fn: () => Promise<string | void>): Promise<ActionState> {
  try {
    const ok = await fn();
    return { ok: ok || "Saved." };
  } catch (e) {
    // Next.js redirects are thrown; let them through.
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_")) throw e;
    return { error: toMessage(e) };
  }
}

export const num = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : Number(s);
};
export const bool = (v: FormDataEntryValue | null) => v === "on" || v === "true" || v === "1";
/** Rupees (or dollars) typed in a form, to paise (or cents). */
export const toMinorInput = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim().replace(/,/g, "");
  if (s === "") return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return Number.NaN;
  return Math.round(n * 100);
};
