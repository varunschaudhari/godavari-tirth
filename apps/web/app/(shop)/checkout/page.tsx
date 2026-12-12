import { getSetting } from "@gt/shared/server";
import { db } from "@/lib/db";
import { shopStrings } from "@/lib/shop";
import { CheckoutForm } from "./checkout-form";

export const dynamic = "force-dynamic";

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ coupon?: string }> }) {
  const { lang, t } = await shopStrings();
  const [updates, mode] = await Promise.all([getSetting(db(), "shop_order_updates_default"), getSetting(db(), "payment_mode")]);
  const { coupon } = await searchParams;
  return <CheckoutForm lang={lang} t={t} defaults={updates} testMode={mode === "test"} coupon={coupon?.slice(0, 40) ?? ""} />;
}
