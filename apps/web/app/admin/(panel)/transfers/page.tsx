import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@gt/shared";
import { listTransfers } from "@gt/shared/server";
import { db } from "@/lib/db";
import { dateTime, TRANSFER_STATUS_LABELS } from "@/lib/labels";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Transfers · Godavari Tirth admin" };

const FILTERS = [
  ["", "All"],
  ["draft", "Drafts"],
  ["sent", "On the way"],
  ["received", "Received"],
  ["cancelled", "Cancelled"],
] as const;

export default async function TransfersPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const user = await requireUser("stock:read");
  const { status = "" } = await searchParams;
  const rows = await listTransfers(db(), { status: FILTERS.some(([k]) => k === status) && status ? status : undefined });
  return (
    <>
      <div className="page-head">
        <h1>Transfers</h1>
        {can(user.role, "stock:write") && (
          <Link className="btn primary" href="/admin/transfers/new">
            New transfer
          </Link>
        )}
      </div>
      <p className="row-actions">
        {FILTERS.map(([k, label]) => (
          <Link key={k} href={k ? `/admin/transfers?status=${k}` : "/admin/transfers"} className={`btn small${k === status ? " primary" : ""}`}>
            {label}
          </Link>
        ))}
      </p>
      <section className="card">
        <table className="data">
          <thead>
            <tr>
              <th>Number</th>
              <th>From</th>
              <th>To</th>
              <th className="num">Units</th>
              <th>Status</th>
              <th>Made</th>
              <th>Received</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id}>
                <td>
                  <Link href={`/admin/transfers/${t.id}`}>{t.number}</Link>
                </td>
                <td>{t.from}</td>
                <td>{t.to}</td>
                <td className="num">{t.units}</td>
                <td>
                  <span className={`status ${t.status}`}>{TRANSFER_STATUS_LABELS[t.status]}</span>
                  {t.shortfall ? <span className="status failed"> {t.shortfall} short or broken</span> : null}
                </td>
                <td className="small">{dateTime.format(t.createdAt)}</td>
                <td className="small">{t.receivedAt ? dateTime.format(t.receivedAt) : ""}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="muted">
                  No transfers here yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </>
  );
}
