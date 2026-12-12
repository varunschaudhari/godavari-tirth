import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BATH_DAY_PLACES, can, QC_CHECK_LABELS, QC_CHECKS, type BathDay, type QcCheck } from "@gt/shared";
import { batchDetail } from "@gt/shared/server";
import { db } from "@/lib/db";
import { dateTime } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { DecideForm, LabReportForm, QcCheckForm } from "../batch-forms";

export const metadata: Metadata = { title: "Batch · Godavari Tirth admin" };

const QC: Record<string, string> = { hold: "QC hold", passed: "Passed", failed: "Failed" };

export default async function BatchPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("production:read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const d = await batchDetail(db(), id).catch(() => null);
  if (!d) notFound();
  const { batch } = d;
  const canEdit = can(user.role, "production:write");
  const latest = Object.fromEntries(d.latest);
  return (
    <>
      <p className="crumbs">
        <Link href="/admin/batches">Batches</Link>
      </p>
      <div className="page-head">
        <h1>
          {batch.code} <span className={`status ${batch.qcStatus}`}>{QC[batch.qcStatus]}</span>
        </h1>
        <Link className="btn" href={`/admin/batches/${id}/labels`}>
          Print batch labels
        </Link>
      </div>
      <section className="card">
        <div className="facts">
          <div>
            <span className="muted small">Filled on</span> {batch.filledOn}
          </div>
          {batch.bathDay && (
            <div>
              <span className="muted small">Amrit Snan</span> {batch.bathDay}, {BATH_DAY_PLACES[batch.bathDay as BathDay]}
            </div>
          )}
          <div>
            <span className="muted small">Retain samples</span> {batch.retainSamples}
          </div>
          {batch.note && <div className="pre">{batch.note}</div>}
        </div>
        <table className="data">
          <thead>
            <tr>
              <th>Bottles</th>
              <th className="num">Filled</th>
              <th className="num">In QC hold</th>
              <th className="num">Ready to pack</th>
            </tr>
          </thead>
          <tbody>
            {d.bottles.map((b) => (
              <tr key={b.componentId}>
                <td>{b.name}</td>
                <td className="num">{b.filled}</td>
                <td className="num">{b.inQc}</td>
                <td className="num">{b.ready}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3>Water from</h3>
        <ul className="plain-list">
          {d.collections.map((c) => (
            <li key={c.id}>
              {dateTime.format(c.collectedAt)}, {c.place}: {c.litres} L
            </li>
          ))}
        </ul>
      </section>
      <section className="card">
        <h2>QC checks</h2>
        <ul className="check-list">
          {QC_CHECKS.map((c) => (
            <li key={c} className={latest[c] === "pass" ? "ok" : latest[c] === "fail" ? "error" : "muted"}>
              {QC_CHECK_LABELS[c]}: {latest[c] ?? "not done"}
            </li>
          ))}
        </ul>
        {canEdit && batch.qcStatus === "hold" && <QcCheckForm batchId={id} latest={latest} />}
        {d.checks.length > 0 && (
          <table className="data">
            <tbody>
              {d.checks.map((c) => (
                <tr key={c.id}>
                  <td className="small">{dateTime.format(c.at)}</td>
                  <td>{QC_CHECK_LABELS[c.check as QcCheck] ?? c.check}</td>
                  <td>{c.result}</td>
                  <td className="small muted">
                    {c.by}
                    {c.note ? `: ${c.note}` : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <h3>Lab report</h3>
        {batch.labReportUrl && /^https:\/\//.test(batch.labReportUrl) ? (
          <p>
            <a href={batch.labReportUrl} target="_blank" rel="noreferrer noopener">
              Open lab report
            </a>
          </p>
        ) : (
          !canEdit && <p className="muted">None yet.</p>
        )}
        {canEdit && <LabReportForm batchId={id} url={batch.labReportUrl} />}
        {canEdit && batch.qcStatus === "hold" && (
          <>
            <h3>Decision</h3>
            <DecideForm batchId={id} />
          </>
        )}
      </section>
      <section className="card">
        <h2>Packing runs from this batch</h2>
        {d.runs.length === 0 ? (
          <p className="muted">None yet.</p>
        ) : (
          <table className="data">
            <tbody>
              {d.runs.map((r) => (
                <tr key={r.id}>
                  <td>{dateTime.format(r.at)}</td>
                  <td>{r.pack}</td>
                  <td className="num">{r.qty}</td>
                  <td className="muted small">{r.by}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
