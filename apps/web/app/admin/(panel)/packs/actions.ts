"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { formatMoney, type Currency } from "@gt/shared";
import { requestPriceChange, savePack, setPackBom } from "@gt/shared/server";
import { attempt, bool, FormError, num, toMinorInput, type ActionState } from "@/lib/action";
import { db } from "@/lib/db";
import { PRICE_CHANNEL_LABELS } from "@/lib/labels";
import { requireUser } from "@/lib/session";

function packFromForm(fd: FormData) {
  return {
    sku: String(fd.get("sku") ?? ""),
    nameEn: String(fd.get("nameEn") ?? ""),
    nameMr: String(fd.get("nameMr") ?? ""),
    nameHi: String(fd.get("nameHi") ?? ""),
    descriptionEn: String(fd.get("descriptionEn") ?? ""),
    hsn: String(fd.get("hsn") ?? ""),
    gstRate: num(fd.get("gstRate")),
    weightG: num(fd.get("weightG")),
    customsDescription: String(fd.get("customsDescription") ?? ""),
    hsCode: String(fd.get("hsCode") ?? ""),
    minOnlineQty: num(fd.get("minOnlineQty")) ?? 1,
    isPreorder: bool(fd.get("isPreorder")),
    quoteOnly: bool(fd.get("quoteOnly")),
    sellsOn: {
      indiaShop: bool(fd.get("sellsOn.indiaShop")),
      abroadShop: bool(fd.get("sellsOn.abroadShop")),
      counter: bool(fd.get("sellsOn.counter")),
      stall: bool(fd.get("sellsOn.stall")),
      amazon: bool(fd.get("sellsOn.amazon")),
      flipkart: bool(fd.get("sellsOn.flipkart")),
      meesho: bool(fd.get("sellsOn.meesho")),
      indiaShopFamilyOnly: bool(fd.get("sellsOn.indiaShopFamilyOnly")),
    },
    imagePath: String(fd.get("imagePath") ?? ""),
    sortOrder: num(fd.get("sortOrder")) ?? 0,
    active: bool(fd.get("active")),
  };
}

export async function savePackAction(id: string | null, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("catalogue:write");
  let newId: string | null = null;
  const res = await attempt(async () => {
    const row = await savePack(db(), actor, id, packFromForm(fd));
    newId = row.id;
    return "Pack saved.";
  });
  revalidatePath("/admin/packs");
  if (!id && newId && res?.ok) redirect(`/admin/packs/${newId}`);
  return res;
}

const bomJson = z.array(z.object({ componentId: z.string(), qty: z.coerce.number() }));

export async function saveBomAction(packId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("catalogue:write");
  const res = await attempt(async () => {
    const lines = bomJson.parse(JSON.parse(String(fd.get("lines") ?? "[]"))).filter((l) => l.componentId);
    await setPackBom(db(), actor, packId, lines);
    return "Packing materials saved.";
  });
  revalidatePath(`/admin/packs/${packId}`);
  return res;
}

const priceRows = z.array(
  z.object({ channel: z.string(), currency: z.string(), country: z.string().nullable(), newPrice: z.string(), oldPrice: z.number().nullable() }),
);

export async function requestPricesAction(packId: string, packName: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("catalogue:write");
  const res = await attempt(async () => {
    const rows = priceRows.parse(JSON.parse(String(fd.get("rows") ?? "[]")));
    const lines = rows
      .filter((r) => r.newPrice.trim() !== "")
      .map((r) => ({ ...r, price: toMinorInput(r.newPrice) }))
      .filter((r) => r.price !== r.oldPrice);
    if (lines.length === 0) return "No price changed.";
    if (lines.some((l) => l.price === null || Number.isNaN(l.price))) throw new FormError("Prices must be numbers, like 19 or 24.99.");
    const summary =
      `${packName}: ` +
      lines
        .map((l) => {
          const where = `${PRICE_CHANNEL_LABELS[l.channel] ?? l.channel}${l.country ? ` (${l.country})` : ""}`;
          const from = l.oldPrice === null ? "new" : formatMoney(l.oldPrice, l.currency as Currency);
          return `${where} ${from} to ${formatMoney(l.price!, l.currency as Currency)}`;
        })
        .join("; ");
    await requestPriceChange(
      db(),
      actor,
      { packId, lines: lines.map((l) => ({ channel: l.channel as never, currency: l.currency as never, country: l.country, price: l.price! })) },
      summary,
    );
    return "Sent to the other owner to confirm. The price changes once they approve.";
  });
  revalidatePath(`/admin/packs/${packId}`);
  revalidatePath("/admin/approvals");
  return res;
}
