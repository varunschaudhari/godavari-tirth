import "server-only";
import { cache } from "react";
import { istDate } from "@gt/shared";
import { BATH_DAYS } from "@gt/shared/constants";
import { shopCatalogue, availableToSell } from "@gt/shared/server";
import { db } from "./db";
import { BATH_DAY_LABELS, type ShopLang } from "./shop-i18n";

export const catalogue = cache(async () => {
  const packs = await shopCatalogue(db());
  const avail = await availableToSell(db(), packs.filter((p) => !p.isPreorder).map((p) => p.id));
  return packs.map((p) => ({ ...p, inStock: p.isPreorder || (avail.get(p.id) ?? 0) >= p.minQty }));
});

export function openBathDays(lang: ShopLang, now = new Date()) {
  const today = istDate(now);
  return BATH_DAYS.filter((d) => d > today).map((d) => ({ value: d, label: BATH_DAY_LABELS[d]![lang] }));
}

export function daysTo(isoDate: string, now = new Date()) {
  return Math.max(0, Math.ceil((new Date(`${isoDate}T00:00:00+05:30`).getTime() - now.getTime()) / 86_400_000));
}
