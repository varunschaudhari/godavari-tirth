import { shopStrings } from "@/lib/shop";
import { CartView } from "./cart-view";

export default async function CartPage() {
  const { lang, t } = await shopStrings();
  return <CartView lang={lang} t={t} />;
}
