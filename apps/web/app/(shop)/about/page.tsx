import Link from "next/link";
import { shopStrings } from "@/lib/shop";

const FAQ: { q: string; a: string }[] = [
  { q: "Where does the water come from?", a: "From Kushavarta, the source of the Godavari at Trimbakeshwar near Nashik, collected by our own crew. Every bottle carries a batch code you can check on this site." },
  { q: "Is it for drinking?", a: "No. Godavari Tirth jal is for puja and rituals only. It is filtered and sealed, but it is not sold as drinking water." },
  { q: "How long does it keep?", a: "Keep the bottle sealed until you need it. Once opened, keep it covered and use it for puja." },
  { q: "Do you ship abroad?", a: "Yes, through our international shop. The India shop delivers only within India." },
  { q: "What is an Amrit Snan pre-order?", a: "You choose a bath day, and we bottle water collected on that day for you, with a certificate in your name and the day's video." },
];

export default async function AboutPage() {
  const { t } = await shopStrings();
  return (
    <section className="narrow prose">
      <h1>{t.aboutTitle}</h1>
      <p className="draft-note">Draft text: the owners will replace this page with their own words before launch.</p>
      <p>
        Godavari Tirth brings water from the Godavari at Nashik to homes across India and the world, for puja, abhishek and family rituals. Our crew collects it at
        the ghats, and every batch is filtered, sealed and checked before it is sold.
      </p>
      <h2>With the temple</h2>
      <p>
        We work with the Mandir trust. A share of every sale goes to the temple under a written agreement, and the temple counter sells the same sealed packs.
      </p>
      <h2>Questions</h2>
      <dl className="faq">
        {FAQ.map((f) => (
          <div key={f.q}>
            <dt>{f.q}</dt>
            <dd>{f.a}</dd>
          </div>
        ))}
      </dl>
      <h2>{t.contact}</h2>
      <p>
        {process.env.SHOP_WHATSAPP_NUMBER ? (
          <a href={`https://wa.me/${process.env.SHOP_WHATSAPP_NUMBER.replace(/\D/g, "")}`}>WhatsApp us</a>
        ) : (
          "Our WhatsApp number will be listed here."
        )}{" "}
        · <Link href="/track">{t.navTrack}</Link> · <Link href="/policies/grievance">Grievance officer</Link>
      </p>
    </section>
  );
}
