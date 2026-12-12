import type { Metadata } from "next";
import Link from "next/link";
import { can, formatMoney } from "@gt/shared";
import { getSetting, listDayCloses, liveCounters } from "@gt/shared/server";
import { db } from "@/lib/db";
import { dateTime, DAY_REVIEW_LABELS } from "@/lib/labels";
import { requireUser } from "@/lib/session";
import { BillSettingsForm, RevokeButton } from "./counter-forms";

export const metadata: Metadata = { title: "Live counters · Godavari Tirth admin" };

function ago(d: Date | null) {
  if (!d) return "never";
  const min = Math.round((Date.now() - d.getTime()) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
  return dateTime.format(d);
}

export default async function CountersPage() {
  const user = await requireUser("counters:read");
  const [live, closes, bill, alertMin] = await Promise.all([liveCounters(db()), listDayCloses(db(), { limit: 30 }), getSetting(db(), "counter_bill"), getSetting(db(), "device_sync_alert_minutes")]);
  const canRevoke = can(user.role, "users:write");
  return (
    <>
      <h1>Live counters</h1>
      {live.map((c) => (
        <section key={c.id} className="card">
          <div className="page-head">
            <h2>{c.name}</h2>
            <span className="muted small">Today</span>
          </div>
          <div className="facts">
            <div>
              <span className="muted small">Cash</span> <strong>{formatMoney(c.cash)}</strong>
            </div>
            <div>
              <span className="muted small">UPI</span> <strong>{formatMoney(c.upi)}</strong>
            </div>
            <div>
              <span className="muted small">Bills</span> {c.bills}
            </div>
            <div>
              <span className="muted small">Packs sold</span> {c.units}
            </div>
            <div>
              <span className="muted small">On shift</span>{" "}
              {c.onShift.length ? c.onShift.map((s) => `${s.name} since ${dateTime.format(s.openedAt)}`).join(", ") : "Nobody has opened the day"}
            </div>
          </div>
          <table className="data">
            <thead>
              <tr>
                <th>Phone</th>
                <th>Last signed in</th>
                <th>Last sync</th>
                <th className="num">Waiting to sync</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {c.devices.map((d) => {
                const stale = !d.revoked && (!d.lastSyncAt || Date.now() - d.lastSyncAt.getTime() > alertMin * 60_000);
                return (
                  <tr key={d.id} className={d.revoked ? "inactive" : ""}>
                    <td>
                      {d.model ?? "Android phone"} {d.appVersion && <span className="muted small">app {d.appVersion}</span>}
                      {d.revoked && <span className="status cancelled"> Switched off</span>}
                    </td>
                    <td>{d.user ?? ""}</td>
                    <td className={stale ? "minus" : ""}>{ago(d.lastSyncAt)}</td>
                    <td className="num">{d.queued}</td>
                    <td>{canRevoke && !d.revoked && <RevokeButton id={d.id} label={d.model ?? "this phone"} />}</td>
                  </tr>
                );
              })}
              {c.devices.length === 0 && (
                <tr>
                  <td colSpan={5} className="muted">
                    No phone has signed in here yet. Staff sign in on the Android app with their phone number and PIN.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      ))}
      {live.length === 0 && <p className="muted">No counters or stalls yet. Add one on Locations.</p>}

      <section className="card">
        <h2>Days</h2>
        <table className="data">
          <thead>
            <tr>
              <th>Day</th>
              <th>Place</th>
              <th>By</th>
              <th className="num">Cash off by</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {closes.map((s) => (
              <tr key={s.id}>
                <td>
                  <Link href={`/admin/counters/${s.id}`}>{dateTime.format(s.openedAt)}</Link>
                </td>
                <td>{s.place}</td>
                <td>{s.by}</td>
                <td className={`num${s.variance ? " minus" : ""}`}>{s.variance === null ? "" : formatMoney(s.variance)}</td>
                <td>
                  <span className={`status ${s.reviewStatus}`}>{DAY_REVIEW_LABELS[s.reviewStatus] ?? s.reviewStatus}</span>
                </td>
              </tr>
            ))}
            {closes.length === 0 && (
              <tr>
                <td colSpan={5} className="muted">
                  No days opened on the app yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {can(user.role, "settings:write") && (
        <section className="card">
          <h2>Bill and UPI</h2>
          <p className="muted small">The counter shows a UPI QR for this id. Leave it empty until the business bank account is open; staff then take cash only.</p>
          <BillSettingsForm bill={bill} />
        </section>
      )}
    </>
  );
}
