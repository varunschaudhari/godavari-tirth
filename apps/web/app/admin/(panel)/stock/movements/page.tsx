import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cellBatches, cellMovements, describeCell } from "@gt/shared/server";
import { db } from "@/lib/db";
import { dateTime, MOVEMENT_REASON_LABELS } from "@/lib/labels";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Stock movements · Godavari Tirth admin" };

const UUID = /^[0-9a-f-]{36}$/;

export default async function MovementsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireUser("stock:read");
  const sp = await searchParams;
  const type = sp.type === "component" ? "component" : sp.type === "pack" ? "pack" : null;
  if (!type || !UUID.test(sp.item ?? "") || !UUID.test(sp.loc ?? "")) notFound();
  const q = { itemType: type, itemId: sp.item!, locationId: sp.loc! } as const;
  const names = await describeCell(db(), q);
  if (!names) notFound();
  const [moves, split] = await Promise.all([cellMovements(db(), q), cellBatches(db(), q)]);
  const total = split.reduce((s, b) => s + b.qty, 0);
  return (
    <>
      <p className="crumbs">
        <Link href={type === "pack" ? "/admin/stock" : "/admin/materials"}>{type === "pack" ? "Stock" : "Packing materials"}</Link>
      </p>
      <h1>
        {names.itemName} at {names.locationName}
      </h1>
      <section className="card">
        <h2>
          On hand: <span className="strong">{total}</span>
        </h2>
        {split.some((b) => b.code) && (
          <table className="data">
            <thead>
              <tr>
                <th>Batch (oldest first, sent first)</th>
                <th className="num">Units</th>
              </tr>
            </thead>
            <tbody>
              {split.map((b) => (
                <tr key={b.batchId ?? "none"}>
                  <td>{b.batchId ? <Link href={`/admin/batches/${b.batchId}`}>{b.code}</Link> : <span className="muted">No batch</span>}</td>
                  <td className="num">{b.qty}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="card">
        <h2>Movements</h2>
        <table className="data">
          <thead>
            <tr>
              <th>When</th>
              <th>What happened</th>
              <th>From or to</th>
              <th>Batch</th>
              <th className="num">Change</th>
              <th>By</th>
            </tr>
          </thead>
          <tbody>
            {moves.map((m) => (
              <tr key={m.id}>
                <td>{dateTime.format(m.at)}</td>
                <td>
                  {m.refType === "transfer" && m.refId ? (
                    <Link href={`/admin/transfers/${m.refId}`}>{MOVEMENT_REASON_LABELS[m.reason] ?? m.reason}</Link>
                  ) : m.refType === "batch" && m.refId ? (
                    <Link href={`/admin/batches/${m.refId}`}>{MOVEMENT_REASON_LABELS[m.reason] ?? m.reason}</Link>
                  ) : (
                    (MOVEMENT_REASON_LABELS[m.reason] ?? m.reason)
                  )}
                </td>
                <td className="muted">{m.other ?? "Outside stock"}</td>
                <td>{m.batchCode ?? <span className="muted">None</span>}</td>
                <td className={`num ${m.change > 0 ? "plus" : "minus"}`}>{m.change > 0 ? `+${m.change}` : m.change}</td>
                <td className="muted small">{m.by ?? "System"}</td>
              </tr>
            ))}
            {moves.length === 0 && (
              <tr>
                <td colSpan={6} className="muted">
                  Nothing has moved in or out yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {moves.length === 200 && <p className="muted small">Showing the latest 200.</p>}
      </section>
    </>
  );
}
