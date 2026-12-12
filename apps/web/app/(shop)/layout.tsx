import Link from "next/link";
import { CartCount } from "@/components/shop/cart-count";
import { LangSwitch } from "@/components/shop/lang-switch";
import { shopStrings } from "@/lib/shop";

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  const { lang, t } = await shopStrings();
  return (
    <div className="shop-shell" lang={lang}>
      <header className="shop-bar">
        <Link href="/" className="shop-brand">
          {t.brand}
        </Link>
        <nav className="shop-nav">
          <Link href="/shop">{t.navShop}</Link>
          <Link href="/track">{t.navTrack}</Link>
          <Link href="/batch">{t.navBatch}</Link>
          <Link href="/about">{t.navAbout}</Link>
        </nav>
        <div className="shop-tools">
          <LangSwitch current={lang} label={t.language} />
          <CartCount label={t.cart} />
        </div>
      </header>
      <main className="shop">{children}</main>
      <footer className="shop-foot">
        <p>{t.forPujaOnly}</p>
        <nav>
          <Link href="/corporate">{t.navCorporate}</Link>
          <Link href="/policies/shipping">Shipping</Link>
          <Link href="/policies/returns">Returns and refunds</Link>
          <Link href="/policies/preorder-cancellation">Pre-order cancellation</Link>
          <Link href="/policies/privacy">Privacy</Link>
          <Link href="/policies/terms">Terms</Link>
          <Link href="/policies/grievance">Grievance officer</Link>
        </nav>
        <p className="muted small">© Godavari Tirth</p>
      </footer>
    </div>
  );
}
