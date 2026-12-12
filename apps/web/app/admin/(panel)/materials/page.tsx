import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@gt/shared";
import { materialsOverview, systemLocations } from "@gt/shared/server";
import { db } from "@/lib/db";
import { COMPONENT_KIND_LABELS } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { MaterialForm, MaterialRowActions } from "./material-forms";

export const metadata: Metadata = { title: "Packing materials · Godavari Tirth admin" };

export default async function MaterialsPage() {
  const user = await requireUser("materials:read");
  const [rows, sys] = await Promise.all([materialsOverview(db()), systemLocations(db())]);
  const canEdit = can(user.role, "materials:write");
  const low = rows.filter((r) => r.active && r.belowReorder).length;
  return (
    <>
      <h1>Packing materials</h1>
      <p className="muted">
        Stock at the Nashik packing unit. Use per week comes from the last four weeks of filling and packing.{" "}
        {low > 0 && <strong className="warn">{low} below their reorder point.</strong>}
      </p>
      <section className="card">
        <table className="data">
          <thead>
            <tr>
              <th>Material</th>
              <th>Kind</th>
              <th className="num">On hand</th>
              <th className="num">Use per week</th>
              <th className="num">Reorder at</th>
              {canEdit && <th />}
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id} className={m.active ? "" : "inactive"}>
                <td>
                  {m.nameEn} <span className="mr muted small">{m.nameMr}</span>
                  <div className="muted small">{m.sku}</div>
                </td>
                <td>
                  {COMPONENT_KIND_LABELS[m.kind]}
                  {m.volumeMl ? ` ${m.volumeMl} ml` : ""}
                </td>
                <td className={`num ${m.belowReorder && m.active ? "warn" : ""}`}>
                  <Link href={`/admin/stock/movements?type=component&item=${m.id}&loc=${sys.unit}`}>{m.onHand.toLocaleString("en-IN")}</Link>
                </td>
                <td className="num">{m.usePerWeek ? m.usePerWeek.toLocaleString("en-IN") : "—"}</td>
                <td className="num">{m.reorderPoint.toLocaleString("en-IN")}</td>
                {canEdit && (
                  <td className="actions-cell">
                    <MaterialRowActions m={m} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {canEdit && (
        <section className="card">
          <h2>Add a packing material</h2>
          <MaterialForm />
        </section>
      )}
    </>
  );
}
