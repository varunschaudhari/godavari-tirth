import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can } from "@gt/shared";
import { transferDetail } from "@gt/shared/server";
import { db } from "@/lib/db";
import { dateTime, TRANSFER_STATUS_LABELS } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { PrintButton } from "../../batches/[id]/labels/print-button";
import { CallBackButton, DraftActions, ReceiveForm } from "../transfer-forms";

export const metadata: Metadata = { title: "Transfer · Godavari Tirth admin" };

export default async function TransferPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser("stock:read");
  const { id } = await params;
  const { error } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = await transferDetail(db(), id).catch(() => null);
  if (!t) notFound();
  const canEdit = can(user.role, "stock:write");
  const units = t.lines.reduce((s, l) => s + l.qty, 0);
  const received = t.status === "received";
  return (
    <>
      <p className="crumbs no-print">
        <Link href="/admin/transfers">Transfers</Link>
      </p>
      <div className="page-head">
        <h1>
          Transfer {t.number} <span className={`status ${t.status}`}>{TRANSFER_STATUS_LABELS[t.status]}</span>
        </h1>
        {t.status !== "draft" && t.status !== "cancelled" && (
          <span className="no-print">
            <PrintButton />
          </span>
        )}
      </div>
      {error && (
        <p className="msg error" role="alert">
          Saved as a draft, but it couldn&apos;t be sent: {error}
        </p>
      )}
      <section className="card">
        <div className="facts">
          <div>
            <span className="muted small">From</span> {t.fromName}
          </div>
          <div>
            <span className="muted small">To</span> {t.toName}
          </div>
          <div>
            <span className="muted small">Units</span> {units}
          </div>
          <div>
            <span className="muted small">Made</span> {dateTime.format(t.createdAt)}
            {t.createdByName ? ` by ${t.createdByName}` : ""}
          </div>
          {t.sentAt && (
            <div>
              <span className="muted small">Sent</span> {dateTime.format(t.sentAt)}
            </div>
          )}
          {t.receivedAt && (
            <div>
              <span className="muted small">Received</span> {dateTime.format(t.receivedAt)}
              {t.receivedByName ? ` by ${t.receivedByName}` : ""}
            </div>
          )}
          {t.note && <div className="pre">{t.note}</div>}
        </div>
        {t.status === "sent" && canEdit ? (
          <ReceiveForm id={t.id} lines={t.lines} />
        ) : (
          <table className="data">
            <thead>
              <tr>
                <th>Item</th>
                <th>Batch</th>
                <th className="num">{t.status === "draft" ? "To send" : "Sent"}</th>
                {received && <th className="num">Arrived good</th>}
                {received && <th className="num">Broken</th>}
                {received && <th className="num">Missing</th>}
              </tr>
            </thead>
            <tbody>
              {t.lines.map((l, i) => {
                const missing = l.qty - (l.receivedQty ?? 0) - (l.damagedQty ?? 0);
                return (
                  <tr key={i}>
                    <td>{l.name}</td>
                    <td>{l.batchCode ?? <span className="muted">{t.status === "draft" ? "Picked when sent" : "None"}</span>}</td>
                    <td className="num">{l.qty}</td>
                    {received && <td className="num">{l.receivedQty}</td>}
                    {received && <td className={`num${l.damagedQty ? " minus" : ""}`}>{l.damagedQty ?? 0}</td>}
                    {received && <td className={`num${missing ? " minus" : ""}`}>{missing}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {t.status === "sent" && <p className="print-only signature-line">Received by: ____________________ Date: ____________</p>}
      </section>
      {canEdit && t.status === "draft" && <DraftActions id={t.id} />}
      {canEdit && t.status === "sent" && (
        <div className="no-print">
          <CallBackButton id={t.id} />
        </div>
      )}
    </>
  );
}
