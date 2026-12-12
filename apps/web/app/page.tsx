import Image from "next/image";
import { SEED_PACKS, formatMoney, toMinor } from "@gt/shared";

/** Placeholder home page until the shops are built; shows the eight launch packs. */
export default function ShopHome() {
  return (
    <main className="shop">
      <header className="shop-head">
        <h1>
          गोदावरी तीर्थ <span>Godavari Tirth</span>
        </h1>
        <p className="muted">Holy water of the Godavari from Kushavarta, packed in Nashik. The shop opens soon.</p>
      </header>
      <ul className="pack-grid">
        {SEED_PACKS.map((p) => {
          const base = p.prices.find((x) => x.channel === "base" && x.currency === "INR" && !x.country);
          return (
          <li key={p.sku} className="card">
            <Image src={`/packs/${p.image}`} alt={p.en} width={320} height={320} />
            <h2>{p.en}</h2>
            <p className="mr">{p.mr}</p>
            <p className="price">{p.quoteOnly || !base ? "Price on request" : formatMoney(toMinor(base.rupees), "INR")}</p>
          </li>
          );
        })}
      </ul>
    </main>
  );
}
