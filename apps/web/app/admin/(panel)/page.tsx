import type { Metadata } from "next";
import { formatMoney } from "@gt/shared";
import { homeNumbers } from "@gt/shared/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Home · Godavari Tirth admin" };

const SOURCE_LABELS: Record<string, string> = {
  website: "Website",
  counter: "Counters",
  stall: "Ghat stalls",
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  youtube_influencer: "YouTube and influencers",
  amazon: "Amazon",
  flipkart: "Flipkart",
  meesho: "Meesho",
  wholesale: "Wholesale",
  partner: "Partners",
  corporate: "Corporate",
};

const dateFmt = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });

export default async function HomePage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const user = await requireUser("home:read");
  const { denied } = await searchParams;
  const h = await homeNumbers(db());
  const yDate = dateFmt.format(new Date(`${h.yesterday.date}T12:00:00+05:30`));

  return (
    <>
      <h1>Namaskar, {user.name.split(" ")[0]}</h1>
      {denied && <p className="msg error">Your login can't open that page.</p>}
      <section className="tiles">
        <div className="tile">
          <div className="tile-label">Sales on {yDate}</div>
          <div className="tile-value">{formatMoney(h.yesterday.total)}</div>
          {h.yesterday.bySource.length === 0 ? (
            <p className="muted small">No sales yesterday.</p>
          ) : (
            <table className="mini">
              <tbody>
                {h.yesterday.bySource.map((r) => (
                  <tr key={r.source}>
                    <td>{SOURCE_LABELS[r.source] ?? r.source}</td>
                    <td className="num">{r.units} units</td>
                    <td className="num">{formatMoney(r.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="tile">
          <div className="tile-label">Stock at Nashik</div>
          <div className="tile-value">{h.nashikStock.reduce((s, p) => s + p.qty, 0).toLocaleString("en-IN")} packs</div>
          <table className="mini">
            <tbody>
              {h.nashikStock.map((p) => (
                <tr key={p.packId}>
                  <td>{p.name}</td>
                  <td className={`num ${p.qty <= 0 ? "warn" : ""}`}>{p.qty.toLocaleString("en-IN")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="tile">
          <div className="tile-label">Orders not yet shipped</div>
          <div className="tile-value">{h.unshipped.count}</div>
          <p className="muted small">
            {h.unshipped.oldestAt ? `Oldest placed ${dateFmt.format(h.unshipped.oldestAt)}` : "Nothing waiting."}
          </p>
        </div>
        <div className="tile">
          <div className="tile-label">Money owed by partners</div>
          <div className="tile-value">{formatMoney(h.partnerDues.total)}</div>
          {h.partnerDues.top.length > 0 && (
            <table className="mini">
              <tbody>
                {h.partnerDues.top.map((p) => (
                  <tr key={p.partnerId}>
                    <td>{p.name}</td>
                    <td className="num">{formatMoney(p.due)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
      <section className="card">
        <h2>Alerts</h2>
        <ul className="alerts">
          <li className={h.alerts.qcHolds ? "warn" : ""}>Batches on QC hold for over 24 hours: {h.alerts.qcHolds}</li>
          <li className={h.alerts.devicesNotSynced ? "warn" : ""}>Android phones not synced for 2 hours: {h.alerts.devicesNotSynced}</li>
        </ul>
        <p className="muted small">Low stock, channel sync and inbox alerts arrive with those screens.</p>
      </section>
    </>
  );
}
