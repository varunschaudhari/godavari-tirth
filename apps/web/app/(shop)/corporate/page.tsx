import { shopStrings } from "@/lib/shop";
import { QuoteForm } from "./quote-form";

export default async function CorporatePage() {
  const { t } = await shopStrings();
  return (
    <section className="narrow">
      <h1>{t.corporateTitle}</h1>
      <p>
        A Diwali box with sealed Godavari Tirth jal from Nashik, for your staff and clients. The minimum order is 25 boxes, and we can print your logo on the box.
      </p>
      <p className="muted small">If you want your logo printed, we'll ask for the logo file when we send the quote.</p>
      <QuoteForm />
    </section>
  );
}
