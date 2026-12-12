import type { Metadata } from "next";
import Link from "next/link";
import { can, ROLE_LABELS } from "@gt/shared";
import { listLocations, PLACE_TYPES } from "@gt/shared/server";
import { db } from "@/lib/db";
import { LOCATION_TYPE_LABELS } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { LocationForm } from "./location-forms";

export const metadata: Metadata = { title: "Locations · Godavari Tirth admin" };

export default async function LocationsPage() {
  const user = await requireUser("stock:read");
  const places = await listLocations(db(), { includeClosed: true });
  const canEdit = can(user.role, "locations:write");
  return (
    <>
      <h1>Locations</h1>
      {canEdit && (
        <section className="card">
          <h2>Add a place</h2>
          <LocationForm types={[...PLACE_TYPES]} />
        </section>
      )}
      <section className="card">
        <table className="data">
          <thead>
            <tr>
              <th>Place</th>
              <th>Kind</th>
              <th>Staff</th>
              <th className="num">Phones</th>
              <th className="num">Packs held</th>
              <th className="num">Materials and bottles</th>
            </tr>
          </thead>
          <tbody>
            {places.map((l) => (
              <tr key={l.id} className={l.closedAt ? "inactive" : ""}>
                <td>
                  <Link href={`/admin/locations/${l.id}`}>{l.name}</Link> <span className="muted small">{l.code}</span>
                  {l.closedAt && <span className="status closed"> Closed</span>}
                </td>
                <td>{LOCATION_TYPE_LABELS[l.type]}</td>
                <td className="small">
                  {l.staff.length ? l.staff.map((s) => `${s.name} (${ROLE_LABELS[s.role].en})`).join(", ") : <span className="muted">None</span>}
                </td>
                <td className="num">{l.devices}</td>
                <td className="num">{l.packUnits}</td>
                <td className="num">{l.otherUnits}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">
          QC hold, write-off and in transit are system places and aren&apos;t listed. Staff are given places on{" "}
          <Link href="/admin/users">Users and devices</Link>; phones appear here once they&apos;re set up in the Android app.
        </p>
      </section>
    </>
  );
}
