import type { Metadata } from "next";
import { can, istDate } from "@gt/shared";
import { listCollections } from "@gt/shared/server";
import { db } from "@/lib/db";
import { dateTime } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { LogCollectionForm, ReviewButtons } from "./collection-forms";

export const metadata: Metadata = { title: "Collections · Godavari Tirth admin" };

const STATUS: Record<string, string> = { logged: "To check", accepted: "Accepted", flagged: "Problem" };

function istNowInput() {
  const d = new Date(Date.now() + 330 * 60_000);
  return `${istDate(new Date())}T${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

export default async function CollectionsPage() {
  const user = await requireUser("production:read");
  const rows = await listCollections(db());
  const canEdit = can(user.role, "production:write");
  return (
    <>
      <h1>Collections</h1>
      <p className="muted">Water collected by the crew. Once the crew lead&apos;s Android app is ready, collections arrive here by themselves.</p>
      <section className="card">
        <table className="data">
          <thead>
            <tr>
              <th>When</th>
              <th>Place</th>
              <th className="num">Cans</th>
              <th className="num">Litres</th>
              <th className="num">Left to batch</th>
              <th>Status</th>
              {canEdit && <th />}
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td>
                  {dateTime.format(c.collectedAt)}
                  {c.crewLead && <div className="muted small">{c.crewLead}</div>}
                </td>
                <td>
                  {c.place}
                  {c.bathDay && <span className="badge">Amrit Snan {c.bathDay}</span>}
                  {c.waterNote && <div className="muted small">{c.waterNote}</div>}
                  {c.videoUrl && /^https:\/\//.test(c.videoUrl) && (
                    <div className="small">
                      <a href={c.videoUrl} target="_blank" rel="noreferrer noopener">
                        Video
                      </a>
                    </div>
                  )}
                </td>
                <td className="num">{c.cans}</td>
                <td className="num">{c.litres}</td>
                <td className="num">{c.leftLitres}</td>
                <td>
                  <span className={`status ${c.status}`}>{STATUS[c.status] ?? c.status}</span>
                  {c.problemNote && <div className="small error">{c.problemNote}</div>}
                </td>
                {canEdit && <td className="actions-cell">{c.status !== "accepted" && <ReviewButtons id={c.id} />}</td>}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="muted">
                  No collections yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
      {canEdit && (
        <section className="card">
          <h2>Log a collection</h2>
          <LogCollectionForm now={istNowInput()} />
        </section>
      )}
    </>
  );
}
