import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { schema } from "@gt/shared/db";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Audit log · Godavari Tirth admin" };

const dt = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
const PAGE = 100;

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireUser("audit:read");
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const rows = await db()
    .select({
      id: schema.auditLog.id,
      at: schema.auditLog.at,
      entity: schema.auditLog.entity,
      entityId: schema.auditLog.entityId,
      action: schema.auditLog.action,
      who: schema.users.name,
    })
    .from(schema.auditLog)
    .leftJoin(schema.users, eq(schema.users.id, schema.auditLog.userId))
    .orderBy(desc(schema.auditLog.at))
    .limit(PAGE + 1)
    .offset((page - 1) * PAGE);
  const more = rows.length > PAGE;

  return (
    <>
      <h1>Audit log</h1>
      <p className="muted">Every change to prices, stock, users, settings and money is kept here. Passwords and PINs are never stored.</p>
      <section className="card">
        <table className="data">
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>What</th>
              <th>Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, PAGE).map((r) => (
              <tr key={r.id}>
                <td>{dt.format(r.at)}</td>
                <td>{r.who ?? "System"}</td>
                <td>
                  {r.entity}
                  {r.entityId && <span className="muted small"> {r.entityId.slice(0, 8)}</span>}
                </td>
                <td>{r.action.replaceAll("_", " ")}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={4} className="muted">
                  Nothing yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <p className="pager">
          {page > 1 && <a href={`?page=${page - 1}`}>Newer</a>}
          {more && <a href={`?page=${page + 1}`}>Older</a>}
        </p>
      </section>
    </>
  );
}
