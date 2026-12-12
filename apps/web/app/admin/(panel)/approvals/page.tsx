import type { Metadata } from "next";
import { listApprovals } from "@gt/shared/server";
import { db } from "@/lib/db";
import { dateTime } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { cancelAction, decideAction } from "./actions";

export const metadata: Metadata = { title: "Approvals · Godavari Tirth admin" };

const STATUS: Record<string, string> = { approved: "Approved", rejected: "Turned down", cancelled: "Withdrawn", pending: "Waiting" };

export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const me = await requireUser("approvals:decide");
  const { error } = await searchParams;
  const [pending, decided] = await Promise.all([listApprovals(db(), "pending"), listApprovals(db(), "decided")]);
  return (
    <>
      <h1>Approvals</h1>
      <p className="muted">Price changes need the other owner to confirm. You can't approve a change you asked for.</p>
      {error && (
        <p className="msg error" role="alert">
          {error}
        </p>
      )}
      <section className="card">
        <h2>Waiting</h2>
        {pending.length === 0 && <p className="muted">Nothing is waiting.</p>}
        <ul className="approval-list">
          {pending.map((a) => (
            <li key={a.id}>
              <div>
                <strong>{a.summary}</strong>
                <div className="muted small">
                  Asked by {a.requestedByName}, {dateTime.format(a.createdAt)}
                </div>
              </div>
              <div className="actions">
                {a.requestedBy === me.id ? (
                  <form action={cancelAction}>
                    <input type="hidden" name="id" value={a.id} />
                    <button className="btn small" type="submit">
                      Withdraw
                    </button>
                  </form>
                ) : (
                  <form action={decideAction} className="inline">
                    <input type="hidden" name="id" value={a.id} />
                    <button className="btn small primary" type="submit" name="decision" value="approve">
                      Approve
                    </button>
                    <button className="btn small" type="submit" name="decision" value="reject">
                      Turn down
                    </button>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section className="card">
        <h2>Decided</h2>
        <table className="data">
          <tbody>
            {decided.slice(0, 50).map((a) => (
              <tr key={a.id}>
                <td>{a.summary}</td>
                <td>{STATUS[a.status]}</td>
                <td className="small muted">{a.decidedAt ? dateTime.format(a.decidedAt) : ""}</td>
              </tr>
            ))}
            {decided.length === 0 && (
              <tr>
                <td className="muted">None yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </>
  );
}
