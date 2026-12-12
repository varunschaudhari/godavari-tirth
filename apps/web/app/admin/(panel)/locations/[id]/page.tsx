import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can, ROLE_LABELS } from "@gt/shared";
import { listLocations, listTransfers, PLACE_TYPES } from "@gt/shared/server";
import { db } from "@/lib/db";
import { dateTime, LOCATION_TYPE_LABELS, TRANSFER_STATUS_LABELS } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { CloseForm, LocationForm } from "../location-forms";

export const metadata: Metadata = { title: "Location · Godavari Tirth admin" };

export default async function LocationPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("stock:read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const l = (await listLocations(db(), { includeClosed: true })).find((x) => x.id === id);
  if (!l) notFound();
  const transfers = await listTransfers(db(), { locationId: id, limit: 20 });
  const canEdit = can(user.role, "locations:write");
  return (
    <>
      <p className="crumbs">
        <Link href="/admin/locations">Locations</Link>
      </p>
      <h1>
        {l.name} {l.closedAt && <span className="status closed">Closed</span>}
      </h1>
      <section className="card">
        <div className="facts">
          <div>
            <span className="muted small">Code</span> {l.code}
          </div>
          <div>
            <span className="muted small">Kind</span> {LOCATION_TYPE_LABELS[l.type]}
          </div>
          {l.nameMr && <div lang="mr">{l.nameMr}</div>}
          {l.address && <div>{l.address}</div>}
          <div>
            <span className="muted small">Packs held</span> {l.packUnits}
          </div>
          <div>
            <span className="muted small">Materials and bottles</span> {l.otherUnits}
          </div>
          <div>
            <span className="muted small">Phones</span> {l.devices}
          </div>
        </div>
        <h3>Staff</h3>
        {l.staff.length ? (
          <ul className="plain-list">
            {l.staff.map((s) => (
              <li key={s.id}>
                {s.name}, {ROLE_LABELS[s.role].en}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Nobody is given this place yet.</p>
        )}
        <p className="small">
          <Link href="/admin/users">Give staff this place on Users and devices</Link>
        </p>
        {canEdit && (
          <>
            <h3>Change details</h3>
            <LocationForm types={[...PLACE_TYPES]} loc={l} />
            <CloseForm id={l.id} closed={!!l.closedAt} />
          </>
        )}
      </section>
      <section className="card">
        <div className="page-head">
          <h2>Recent transfers</h2>
          {can(user.role, "stock:write") && !l.closedAt && (
            <Link className="btn small" href={`/admin/transfers/new?to=${l.id}`}>
              Send stock here
            </Link>
          )}
        </div>
        <table className="data">
          <tbody>
            {transfers.map((t) => (
              <tr key={t.id}>
                <td>
                  <Link href={`/admin/transfers/${t.id}`}>{t.number}</Link>
                </td>
                <td>
                  {t.from} to {t.to}
                </td>
                <td className="num">{t.units}</td>
                <td>
                  <span className={`status ${t.status}`}>{TRANSFER_STATUS_LABELS[t.status]}</span>
                </td>
                <td className="small">{dateTime.format(t.createdAt)}</td>
              </tr>
            ))}
            {transfers.length === 0 && (
              <tr>
                <td className="muted">No transfers yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </>
  );
}
