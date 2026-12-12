import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can, formatMoney } from "@gt/shared";
import { dayCloseDetail } from "@gt/shared/server";
import { db } from "@/lib/db";
import { dateTime, DAY_REVIEW_LABELS } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { ReviewForm } from "../counter-forms";

export const metadata: Metadata = { title: "Counter day · Godavari Tirth admin" };

export default async function DayPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("counters:read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const d = await dayCloseDetail(db(), id).catch(() => null);
  if (!d) notFound();
  const c = d.closing;
  const cashSales = d.sales.filter((s) => s.paymentType === "cash").reduce((s, x) => s + x.total, 0);
  const upiSales = d.sales.filter((s) => s.paymentType === "upi").reduce((s, x) => s + x.total, 0);
  return (
    <>
      <p className="crumbs">
        <Link href="/admin/counters">Live counters</Link>
      </p>
      <h1>
        {d.place}, {dateTime.format(d.openedAt)} <span className={`status ${d.reviewStatus}`}>{DAY_REVIEW_LABELS[d.reviewStatus] ?? d.reviewStatus}</span>
      </h1>
      <section className="card">
        <div className="facts">
          <div>
            <span className="muted small">Opened by</span> {d.by}
          </div>
          {d.closedAt && (
            <div>
              <span className="muted small">Closed</span> {dateTime.format(d.closedAt)}
            </div>
          )}
          {d.reviewedByName && (
            <div>
              <span className="muted small">Reviewed by</span> {d.reviewedByName}
            </div>
          )}
          {d.reviewNote && <div className="pre">{d.reviewNote}</div>}
        </div>
        <table className="data">
          <thead>
            <tr>
              <th>Money</th>
              <th className="num">Expected</th>
              <th className="num">Counted or entered</th>
              <th className="num">Off by</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Cash (float {formatMoney(d.openingCash)} + cash sales {formatMoney(cashSales)})</td>
              <td className="num">{formatMoney(c?.expectedCash ?? d.openingCash + cashSales)}</td>
              <td className="num">{d.cashCounted === null ? "" : formatMoney(d.cashCounted)}</td>
              <td className={`num${d.variance ? " minus" : ""}`}>{d.variance === null ? "" : formatMoney(d.variance)}</td>
            </tr>
            <tr>
              <td>UPI (check against the bank statement)</td>
              <td className="num">{formatMoney(c?.expectedUpi ?? upiSales)}</td>
              <td className="num">{d.upiTotal === null ? "" : formatMoney(d.upiTotal)}</td>
              <td className={`num${c?.upiDifference ? " minus" : ""}`}>{c ? formatMoney(c.upiDifference) : ""}</td>
            </tr>
          </tbody>
        </table>
      </section>
      {c && (
        <section className="card">
          <h2>Stock count</h2>
          <table className="data">
            <thead>
              <tr>
                <th>Pack</th>
                <th className="num">Expected</th>
                <th className="num">Counted</th>
                <th className="num">Off by</th>
              </tr>
            </thead>
            <tbody>
              {c.packs.map((p) => (
                <tr key={p.packId}>
                  <td>{p.name}</td>
                  <td className="num">{p.expected}</td>
                  <td className="num">{p.counted}</td>
                  <td className={`num${p.counted !== p.expected ? " minus" : ""}`}>{p.counted - p.expected}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {can(user.role, "stock:write_off") && (d.reviewStatus === "to_review" || d.reviewStatus === "queried") && <ReviewForm id={d.id} />}
        </section>
      )}
      <section className="card">
        <h2>Bills ({d.sales.length})</h2>
        <table className="data">
          <thead>
            <tr>
              <th>When</th>
              <th>Packs</th>
              <th>Paid by</th>
              <th className="num">Total</th>
              <th>Staff</th>
            </tr>
          </thead>
          <tbody>
            {d.sales.map((s) => (
              <tr key={s.id}>
                <td>{dateTime.format(s.soldAt)}</td>
                <td className="small">{s.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")}</td>
                <td>{s.paymentType === "upi" ? "UPI" : "Cash"}</td>
                <td className="num">{formatMoney(s.total)}</td>
                <td className="muted small">{s.by}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
