import type { Metadata } from "next";
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { can, istDate } from "@gt/shared";
import { schema } from "@gt/shared/db";
import { listBatches, listCollections, materialsOverview } from "@gt/shared/server";
import { db } from "@/lib/db";
import { dateTime } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { NewBatchForm } from "./batch-forms";

export const metadata: Metadata = { title: "Batches · Godavari Tirth admin" };

const QC: Record<string, string> = { hold: "QC hold", passed: "Passed", failed: "Failed" };

export default async function BatchesPage() {
  const user = await requireUser("production:read");
  const canEdit = can(user.role, "production:write");
  const [rows, available, bottleRows, materials] = await Promise.all([
    listBatches(db()),
    canEdit ? listCollections(db(), { onlyAvailable: true }) : Promise.resolve([]),
    db().select().from(schema.components).where(eq(schema.components.kind, "bottle")).orderBy(asc(schema.components.volumeMl)),
    canEdit ? materialsOverview(db()) : Promise.resolve([]),
  ]);
  return (
    <>
      <h1>Batches</h1>
      <section className="card">
        <table className="data">
          <thead>
            <tr>
              <th>Batch</th>
              <th>Filled on</th>
              <th>QC</th>
              <th className="num">Bottles filled</th>
              <th className="num">In QC hold</th>
              <th className="num">Ready to pack</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.id}>
                <td>
                  <Link href={`/admin/batches/${b.id}`}>{b.code}</Link>
                  {b.bathDay && <span className="badge">Amrit Snan {b.bathDay}</span>}
                </td>
                <td>{b.filledOn}</td>
                <td>
                  <span className={`status ${b.qcStatus}`}>{QC[b.qcStatus]}</span>
                </td>
                <td className="num">{b.bottlesFilled.toLocaleString("en-IN")}</td>
                <td className="num">{b.bottlesInQc ? b.bottlesInQc.toLocaleString("en-IN") : "—"}</td>
                <td className="num">{b.bottlesReady ? b.bottlesReady.toLocaleString("en-IN") : "—"}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="muted">
                  No batches yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
      {canEdit && (
        <section className="card">
          <h2>Make a batch</h2>
          <p className="muted small">The empty bottles leave Nashik stock and the batch starts on QC hold. Its code is made from the fill date.</p>
          <NewBatchForm
            today={istDate(new Date())}
            collections={available.map((c) => ({ id: c.id, label: `${dateTime.format(c.collectedAt)}, ${c.place}`, leftLitres: c.leftLitres, bathDay: c.bathDay }))}
            bottles={bottleRows.map((b) => ({
              id: b.id,
              label: b.nameEn,
              volumeMl: b.volumeMl ?? 0,
              empty: materials.find((m) => m.id === b.id)?.onHand ?? 0,
            }))}
          />
        </section>
      )}
    </>
  );
}
