import { PackCard } from "@/components/shop/pack-card";
import { shopStrings } from "@/lib/shop";
import { catalogue } from "@/lib/shop-data";

export const dynamic = "force-dynamic";

const USES = { puja: ["KUMBH-PRASAD-100", "MANGAL-GRAH-PRASAD-100", "MANGAL-SHANTI-250", "MANGAL-TAMRA-KIT", "AMRIT-SNAN-DAY-250"], gift: ["TIRTH-KALASH-250", "MANGAL-TAMRA-KIT", "NRI-PUJA-BOX"], corporate: ["CORP-DIWALI-BOX"] } as const;

export default async function ShopPage({ searchParams }: { searchParams: Promise<{ use?: string; max?: string }> }) {
  const { lang, t } = await shopStrings();
  const sp = await searchParams;
  const max = sp.max ? Number(sp.max) * 100 : null;
  const use = sp.use && sp.use in USES ? (sp.use as keyof typeof USES) : null;
  const packs = (await catalogue()).filter((p) => (!use || (USES[use] as readonly string[]).includes(p.sku)) && (!max || (p.price !== null && p.price * p.minQty <= max)));
  return (
    <>
      <h1>{t.packsTitle}</h1>
      <form className="filters">
        <select name="use" defaultValue={use ?? ""} aria-label="Use">
          <option value="">All</option>
          <option value="puja">Puja</option>
          <option value="gift">Gift</option>
          <option value="corporate">Corporate</option>
        </select>
        <select name="max" defaultValue={sp.max ?? ""} aria-label="Price">
          <option value="">Any price</option>
          <option value="200">Up to ₹200</option>
          <option value="500">Up to ₹500</option>
          <option value="1000">Up to ₹1,000</option>
        </select>
        <button className="btn small">OK</button>
      </form>
      <ul className="pack-grid">
        {packs.map((p) => (
          <PackCard key={p.id} p={p} lang={lang} t={t} />
        ))}
      </ul>
    </>
  );
}
