import { shopStrings } from "@/lib/shop";
import { TrackForm } from "./track-form";

export default async function TrackPage({ searchParams }: { searchParams: Promise<{ number?: string }> }) {
  const { lang, t } = await shopStrings();
  const { number } = await searchParams;
  return (
    <section className="narrow">
      <h1>{t.trackTitle}</h1>
      <p className="muted">{t.trackHelp}</p>
      <TrackForm lang={lang} t={t} number={number?.slice(0, 30) ?? ""} />
    </section>
  );
}
