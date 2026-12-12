import Link from "next/link";
import { BATH_DAYS } from "@gt/shared/constants";
import { PackCard } from "@/components/shop/pack-card";
import { shopStrings } from "@/lib/shop";
import { catalogue, daysTo } from "@/lib/shop-data";

export const dynamic = "force-dynamic";

export default async function ShopHome() {
  const { lang, t } = await shopStrings();
  const packs = await catalogue();
  const days = daysTo(BATH_DAYS[0]);
  const preorder = packs.find((p) => p.isPreorder);
  return (
    <>
      <section className="hero">
        <h1>{t.heroTitle}</h1>
        <p>{t.heroBody}</p>
        <p className="muted small">{t.forPujaOnly}</p>
        <Link href="/shop" className="btn primary">
          {t.shopNow}
        </Link>
      </section>
      {days > 0 && (
        <section className="card countdown">
          <h2>{t.countdownTitle}</h2>
          <p>
            <strong className="big">{days}</strong> {t.countdownDays}
          </p>
          {preorder && (
            <Link href={`/p/${preorder.sku.toLowerCase()}`} className="btn">
              {t.preorderCta}
            </Link>
          )}
        </section>
      )}
      <h2>{t.packsTitle}</h2>
      <ul className="pack-grid">
        {packs.map((p) => (
          <PackCard key={p.id} p={p} lang={lang} t={t} />
        ))}
      </ul>
    </>
  );
}
