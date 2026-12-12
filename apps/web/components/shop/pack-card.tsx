import Image from "next/image";
import Link from "next/link";
import { formatMoney } from "@gt/shared";
import { packName, type ShopLang, type ShopStrings } from "@/lib/shop-i18n";

type Pack = { sku: string; nameEn: string; nameMr: string; nameHi: string; imagePath: string | null; price: number | null; quoteOnly: boolean; inStock: boolean; minQty: number };

export function PackCard({ p, lang, t }: { p: Pack; lang: ShopLang; t: ShopStrings }) {
  const href = p.quoteOnly ? "/corporate" : `/p/${p.sku.toLowerCase()}`;
  return (
    <li className="card pack-card">
      <Link href={href}>
        {p.imagePath && <Image src={p.imagePath} alt={p.nameEn} width={320} height={320} />}
        <h2>{packName(p, lang)}</h2>
        {lang !== "en" && <p className="muted small">{p.nameEn}</p>}
        <p className="price">
          {p.quoteOnly || p.price === null ? t.priceOnRequest : formatMoney(p.price * p.minQty, "INR")}
          {p.minQty > 1 && <span className="muted small"> · {p.minQty}</span>}
        </p>
        {!p.inStock && <p className="badge off">{t.outOfStock}</p>}
      </Link>
    </li>
  );
}
