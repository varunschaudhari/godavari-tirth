import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@gt/shared";
import { batchesReadyToPack, listPackingRuns, listPacks } from "@gt/shared/server";
import { db } from "@/lib/db";
import { dateTime } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { PackingRunForm } from "./packing-form";

export const metadata: Metadata = { title: "Packing runs · Godavari Tirth admin" };

export default async function PackingPage() {
  const user = await requireUser("production:read");
  const canEdit = can(user.role, "production:write");
  const [runs, packs, ready] = await Promise.all([listPackingRuns(db()), listPacks(db()), canEdit ? batchesReadyToPack(db()) : Promise.resolve([])]);
  return (
    <>
      <h1>Packing runs</h1>
      {canEdit && (
        <section className="card">
          <h2>Record a packing run</h2>
          <p className="muted small">Filled bottles from the batch and the pack&apos;s packing materials come out of Nashik stock; the packs go in.</p>
          <PackingRunForm
            packs={packs.filter((p) => p.active).map((p) => ({ id: p.id, label: p.nameEn }))}
            batches={ready.map((b) => ({ id: b.id, label: `${b.code}${b.bathDay ? ` (Amrit Snan ${b.bathDay})` : ""}: ${b.ready} bottles ready` }))}
          />
        </section>
      )}
      <section className="card">
        <table className="data">
          <thead>
            <tr>
              <th>When</th>
              <th>Pack</th>
              <th>Batch</th>
              <th className="num">Packs</th>
              <th>By</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id}>
                <td>{dateTime.format(r.at)}</td>
                <td>{r.pack}</td>
                <td>
                  <Link href={`/admin/batches/${r.batchId}`}>{r.batchCode}</Link>
                </td>
                <td className="num">{r.qty}</td>
                <td className="muted small">{r.by}</td>
              </tr>
            ))}
            {runs.length === 0 && (
              <tr>
                <td colSpan={5} className="muted">
                  No packing runs yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </>
  );
}
