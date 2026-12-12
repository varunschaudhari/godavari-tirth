import Link from "next/link";
import { shopStrings } from "@/lib/shop";
import { OrderStatus } from "./status";

export default async function ThanksPage({ params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const { t } = await shopStrings();
  const n = number.toUpperCase().slice(0, 30);
  return (
    <section className="card stack narrow">
      <h1>{t.thanksTitle}</h1>
      <p>
        {t.orderNumber}: <strong>{n}</strong>
      </p>
      <OrderStatus number={n} names={t.statusNames} pendingText={t.thanksPending} label={t.status} />
      <Link href={`/track?number=${encodeURIComponent(n)}`}>{t.trackLink}</Link>
    </section>
  );
}
