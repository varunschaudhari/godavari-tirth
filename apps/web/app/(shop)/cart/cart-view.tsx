"use client";

import Link from "next/link";
import { useState } from "react";
import { formatMoney } from "@gt/shared/money";
import { cart, useCart } from "@/components/shop/cart";
import { useQuote } from "@/components/shop/use-quote";
import { BATH_DAY_LABELS, packName, type ShopLang, type ShopStrings } from "@/lib/shop-i18n";

export function CartView({ lang, t }: { lang: ShopLang; t: ShopStrings }) {
  const items = useCart();
  const [coupon, setCoupon] = useState("");
  const [applied, setApplied] = useState("");
  const { quote, error } = useQuote(items, applied);
  if (items.length === 0) {
    return (
      <section className="card">
        <h1>{t.cartTitle}</h1>
        <p>{t.cartEmpty}</p>
        <Link href="/shop" className="btn primary">
          {t.continueShopping}
        </Link>
      </section>
    );
  }
  return (
    <section className="card cart">
      <h1>{t.cartTitle}</h1>
      <ul className="cart-lines">
        {items.map((it, i) => {
          const line = quote?.lines.find((l) => l.packId === it.packId && l.bathDay === it.bathDay && l.certificateName === it.certificateName);
          return (
            <li key={i}>
              <div>
                <strong>{line ? packName(line, lang) : "…"}</strong>
                {it.bathDay && (
                  <p className="muted small">
                    {BATH_DAY_LABELS[it.bathDay]?.[lang]} · {it.certificateName}
                  </p>
                )}
              </div>
              <span className="qty">
                <button className="btn small" onClick={() => cart.setQty(i, it.qty - 1)} aria-label="-">
                  −
                </button>
                <output>{it.qty}</output>
                <button className="btn small" onClick={() => cart.setQty(i, it.qty + 1)} aria-label="+">
                  +
                </button>
              </span>
              <span>{line ? formatMoney(line.lineTotal, "INR") : ""}</span>
              <button className="btn link small" onClick={() => cart.setQty(i, 0)}>
                {t.remove}
              </button>
            </li>
          );
        })}
      </ul>
      <form
        className="coupon"
        onSubmit={(e) => {
          e.preventDefault();
          setApplied(coupon.trim());
        }}
      >
        <input value={coupon} onChange={(e) => setCoupon(e.target.value)} placeholder={t.coupon} aria-label={t.coupon} maxLength={40} />
        <button className="btn small">{t.apply}</button>
      </form>
      {error && <p className="msg error">{error}</p>}
      {quote && <Totals quote={quote} t={t} />}
      {quote?.problems.map((p) => (
        <p key={p} className="msg error">
          {p}
        </p>
      ))}
      <div className="row-actions">
        <Link href="/shop">{t.continueShopping}</Link>
        <Link href={`/checkout${applied ? `?coupon=${encodeURIComponent(applied)}` : ""}`} className={`btn primary${!quote || quote.problems.length ? " disabled" : ""}`} aria-disabled={!quote || quote.problems.length > 0}>
          {t.checkout}
        </Link>
      </div>
    </section>
  );
}

export function Totals({ quote, t }: { quote: { subtotal: number; discount: number; shipping: number; total: number }; t: ShopStrings }) {
  return (
    <dl className="totals">
      <dt>{t.subtotal}</dt>
      <dd>{formatMoney(quote.subtotal, "INR")}</dd>
      {quote.discount > 0 && (
        <>
          <dt>{t.discount}</dt>
          <dd>−{formatMoney(quote.discount, "INR")}</dd>
        </>
      )}
      <dt>{t.delivery}</dt>
      <dd>{quote.shipping === 0 ? t.free : formatMoney(quote.shipping, "INR")}</dd>
      <dt className="strong">{t.total}</dt>
      <dd className="strong">{formatMoney(quote.total, "INR")}</dd>
    </dl>
  );
}
