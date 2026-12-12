import { batchLookup } from "@gt/shared/server";
import { db } from "@/lib/db";
import { shopStrings } from "@/lib/shop";

export const dynamic = "force-dynamic";

export default async function BatchPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { t } = await shopStrings();
  const { code } = await searchParams;
  const b = code ? await batchLookup(db(), code.slice(0, 20)) : null;
  return (
    <section className="narrow">
      <h1>{t.batchTitle}</h1>
      <p className="muted">{t.batchHelp}</p>
      <form className="card stack">
        <label>
          {t.batchCode}
          <input name="code" defaultValue={code ?? ""} required maxLength={20} placeholder="GT-261212-A" />
        </label>
        <button className="btn primary">{t.find}</button>
      </form>
      {code && !b && <p className="msg error">{t.batchNotFound}</p>}
      {b && (
        <dl className="card facts">
          <dt>{t.batchCode}</dt>
          <dd>{b.code}</dd>
          <dt>{t.batchFilled}</dt>
          <dd>{b.filledOn}</dd>
          {b.collections.map((c, i) => (
            <div key={i} className="contents">
              <dt>{t.batchCollected}</dt>
              <dd>
                {new Date(c.date).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" })}, {c.place}
                {c.bathDay ? ` (Amrit Snan ${c.bathDay})` : ""}
              </dd>
            </div>
          ))}
          <dt>{t.batchQc}</dt>
          <dd>{b.qcStatus === "passed" ? `✓ ${t.batchPassed}` : b.qcStatus === "hold" ? t.batchHold : t.batchFailed}</dd>
          {b.labReportUrl && (
            <>
              <dt>{t.batchLab}</dt>
              <dd>
                <a href={b.labReportUrl} target="_blank" rel="noreferrer">
                  PDF
                </a>
              </dd>
            </>
          )}
        </dl>
      )}
    </section>
  );
}
