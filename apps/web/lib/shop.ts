import "server-only";
import { cookies, headers } from "next/headers";
import { getSetting, providerFor, DevOtpSender, type OtpSender, type PaymentProvider } from "@gt/shared/server";
import { db } from "./db";
import { isShopLang, LANG_COOKIE, SHOP_STRINGS, type ShopLang } from "./shop-i18n";

export const REF_COOKIE = "gt_ref";

export async function shopLang(): Promise<ShopLang> {
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return isShopLang(v) ? v : "mr";
}

export async function shopStrings() {
  const lang = await shopLang();
  return { lang, t: SHOP_STRINGS[lang] };
}

/** The site's own address, for links in payment pages and messages. Set SHOP_IN_BASE_URL on the server. */
export async function siteUrl(): Promise<string> {
  if (process.env.SHOP_IN_BASE_URL) return process.env.SHOP_IN_BASE_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** The payment provider for the mode set in Settings (test until the firm is registered). */
export async function paymentProvider(): Promise<PaymentProvider> {
  const mode = await getSetting(db(), "payment_mode");
  return providerFor(mode, process.env, await siteUrl());
}

declare global {
  var __gtOtpSender: OtpSender | undefined;
}

/**
 * Sends checkout codes. WhatsApp sending comes with the inbox once Meta approves the number; until then the
 * dev sender keeps the code in memory and OTP_SHOW_CODE=1 (never in production) shows it on the page.
 */
export function otpSender(): OtpSender {
  globalThis.__gtOtpSender ??= new DevOtpSender();
  return globalThis.__gtOtpSender;
}

export function showDevOtp(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.OTP_SHOW_CODE === "1";
}
