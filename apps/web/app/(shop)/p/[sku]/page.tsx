import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatMoney } from "@gt/shared";
import { packBom } from "@gt/shared/server";
import { AddToCart } from "@/components/shop/add-to-cart";
import { db } from "@/lib/db";
import { shopStrings } from "@/lib/shop";
import { catalogue, openBathDays } from "@/lib/shop-data";
import { packName } from "@/lib/shop-i18n";

export const dynamic = "force-dynamic";

export default async function ProductPage({ params }: { params: Promise<{ sku: string }> }) {
  const { sku } = await params;
  const { lang, t } = await shopStrings();
  const p = (await catalogue()).find((x) => x.sku.toLowerCase() === sku.toLowerCase());
  if (!p || p.quoteOnly) notFound();
  const bom = await packBom(db(), p.id);
  const bathDays = openBathDays(lang);
  const wa = process.env.SHOP_WHATSAPP_NUMBER;
  return (
    <article className="product">
      <div>{p.imagePath && <Image src={p.imagePath} alt={p.nameEn} width={480} height={480} priority />}</div>
      <div className="stack">
        <h1>{packName(p, lang)}</h1>
        {p.sellsOn.indiaShopFamilyOnly && <p className="badge">{t.familyOnly}</p>}
        <p className="price big">
          {p.price === null ? t.priceOnRequest : formatMoney(p.price, "INR")} <span className="muted small">{t.inclTaxes}</span>
        </p>
        {p.minQty > 1 && (
          <p className="muted">
            {t.packsOf} {p.minQty}
          </p>
        )}
        {p.descriptionEn && <p>{p.descriptionEn}</p>}
        <p className="warn">{t.forPujaOnly}</p>
        {p.isPreorder && (
          <p className="muted small">
            {t.preorderNote} <Link href="/policies/preorder-cancellation">{t.cancelPolicyLink}</Link>
          </p>
        )}
        {p.price !== null && p.inStock && (p.isPreorder ? bathDays.length > 0 : true) ? (
          <AddToCart
            packId={p.id}
            minQty={p.minQty}
            isPreorder={p.isPreorder}
            bathDays={bathDays}
            t={{ addToCart: t.addToCart, added: t.added, qty: t.qty, bathDay: t.bathDay, certName: t.certName }}
          />
        ) : (
          <p className="badge off">{t.outOfStock}</p>
        )}
        <p className="muted small">{t.deliveryEstimate}</p>
        <section>
          <h2>{t.whatsInBox}</h2>
          <ul>
            {bom.filter((b) => !["cap", "label", "seal"].includes(b.kind)).map((b) => (
              <li key={b.componentId}>
                {Number(b.qty) > 1 ? `${Number(b.qty)} × ` : ""}
                {lang === "mr" ? b.nameMr : lang === "hi" ? b.nameHi : b.nameEn}
              </li>
            ))}
          </ul>
        </section>
        <p className="muted small">{t.sourceLine}</p>
        {wa && (
          <a className="btn" href={`https://wa.me/${wa.replace(/\D/g, "")}?text=${encodeURIComponent(p.nameEn)}`} target="_blank" rel="noreferrer">
            {t.askOnWhatsapp}
          </a>
        )}
      </div>
    </article>
  );
}
