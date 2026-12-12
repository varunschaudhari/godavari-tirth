import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq, isNull } from "drizzle-orm";
import { can, CURRENCIES, formatMoney, PRICE_CHANNELS, type Currency } from "@gt/shared";
import { schema } from "@gt/shared/db";
import { currentPrices, listApprovals, packBom } from "@gt/shared/server";
import { db } from "@/lib/db";
import { COMPONENT_KIND_LABELS, PRICE_CHANNEL_LABELS } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { BomEditor, PackForm, PriceEditor } from "../pack-forms";

export const metadata: Metadata = { title: "Pack · Godavari Tirth admin" };

export default async function PackPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("catalogue:read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [pack] = await db().select().from(schema.packs).where(eq(schema.packs.id, id)).limit(1);
  if (!pack) notFound();
  const [bom, prices, comps, pendingAll] = await Promise.all([
    packBom(db(), id),
    currentPrices(db(), id),
    db()
      .select({ id: schema.components.id, sku: schema.components.sku, nameEn: schema.components.nameEn, kind: schema.components.kind })
      .from(schema.components)
      .where(isNull(schema.components.deletedAt))
      .orderBy(asc(schema.components.kind), asc(schema.components.sku)),
    listApprovals(db(), "pending"),
  ]);
  const canEdit = can(user.role, "catalogue:write");
  const pending = pendingAll.filter((a) => a.kind === "price" && (a.payload as { packId?: string }).packId === id).length;
  const channelOrder = (c: string) => (PRICE_CHANNELS as readonly string[]).indexOf(c);
  const priceRows = prices
    .sort((a, b) => channelOrder(a.channel) - channelOrder(b.channel) || a.currency.localeCompare(b.currency) || (a.country ?? "").localeCompare(b.country ?? ""))
    .map((p) => ({
      channel: p.channel,
      currency: p.currency,
      country: p.country,
      oldPrice: p.price,
      label: `${PRICE_CHANNEL_LABELS[p.channel] ?? p.channel}${p.country ? ` (${p.country})` : ""}`,
      shown: formatMoney(p.price, p.currency as Currency),
    }));

  return (
    <>
      <p className="crumbs">
        <Link href="/admin/packs">Packs</Link>
      </p>
      <h1>
        {pack.nameEn} <span className="mr muted">{pack.nameMr}</span>
      </h1>
      <section className="card">
        <h2>Details</h2>
        <PackForm id={id} values={pack} canEdit={canEdit} />
      </section>
      <section className="card">
        <h2>Prices</h2>
        <p className="muted small">
          A channel with no price of its own sells at the base price. Price changes go to the other owner and apply once they approve.
        </p>
        <PriceEditor
          packId={id}
          packName={pack.nameEn}
          rows={priceRows}
          channels={PRICE_CHANNELS.map((c) => ({ value: c, label: PRICE_CHANNEL_LABELS[c] ?? c }))}
          currencies={CURRENCIES}
          canEdit={canEdit}
          pending={pending}
        />
      </section>
      <section className="card">
        <h2>Packing materials per pack</h2>
        <p className="muted small">Packing runs use these to take materials out of stock. One bottle line at most; its bottles come from the batch.</p>
        <BomEditor
          packId={id}
          canEdit={canEdit}
          lines={bom.map((b) => ({ componentId: b.componentId, qty: Number(b.qty) }))}
          components={comps.map((c) => ({ id: c.id, kind: c.kind, label: `${COMPONENT_KIND_LABELS[c.kind]}: ${c.nameEn} (${c.sku})` }))}
        />
      </section>
    </>
  );
}
