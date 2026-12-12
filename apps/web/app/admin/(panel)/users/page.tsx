import type { Metadata } from "next";
import { asc, isNull, notInArray } from "drizzle-orm";
import { ROLE_LABELS } from "@gt/shared";
import { schema } from "@gt/shared/db";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { setActiveAction } from "./actions";
import { NewUserForm, ResetButton } from "./user-forms";

export const metadata: Metadata = { title: "Users · Godavari Tirth admin" };

const dt = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

export default async function UsersPage() {
  const me = await requireUser("users:read");
  const [users, locations, partners] = await Promise.all([
    db().select().from(schema.users).where(isNull(schema.users.deletedAt)).orderBy(asc(schema.users.role), asc(schema.users.name)),
    db()
      .select({ id: schema.locations.id, name: schema.locations.name })
      .from(schema.locations)
      .where(notInArray(schema.locations.type, ["qc_hold", "write_off", "buyer"]))
      .orderBy(asc(schema.locations.name)),
    db().select({ id: schema.partners.id, name: schema.partners.name }).from(schema.partners).orderBy(asc(schema.partners.name)),
  ]);
  const locName = new Map(locations.map((l) => [l.id, l.name]));

  return (
    <>
      <h1>Users and devices</h1>
      <section className="card">
        <h2>Logins</h2>
        <table className="data">
          <thead>
            <tr>
              <th>Name</th>
              <th>Role</th>
              <th>Login</th>
              <th>Locations</th>
              <th>Last sign-in</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className={u.active ? "" : "inactive"}>
                <td>
                  {u.name}
                  {u.mustChangePassword && <span className="badge">first sign-in pending</span>}
                  {!u.active && <span className="badge off">switched off</span>}
                </td>
                <td>{ROLE_LABELS[u.role].en}</td>
                <td>{u.email ?? u.phone}</td>
                <td>{u.locationIds.map((id) => locName.get(id) ?? "?").join(", ") || "All"}</td>
                <td>{u.lastLoginAt ? dt.format(u.lastLoginAt) : "Never"}</td>
                <td className="actions">
                  <ResetButton userId={u.id} name={u.name} />
                  {u.id !== me.id && (
                    <form action={setActiveAction} className="inline">
                      <input type="hidden" name="userId" value={u.id} />
                      <input type="hidden" name="active" value={u.active ? "0" : "1"} />
                      <button className="btn small" type="submit">
                        {u.active ? "Switch off" : "Switch on"}
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="card">
        <h2>Add a login</h2>
        <p className="muted small">
          The app makes the first password and a 4-digit PIN for the Android app. Counter staff, stall staff and the crew lead sign in on
          Android only.
        </p>
        <NewUserForm locations={locations} partners={partners} />
      </section>
    </>
  );
}
