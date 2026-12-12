import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@gt/shared";
import { stockGrid } from "@gt/shared/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Stock · Godavari Tirth admin" };

export default async function StockPage() {
  const user = await requireUser("stock:read");
  const grid = await stockGrid(db());
  const cell = (packId: string, locationId: string) => `/admin/stock/movements?type=pack&item=${packId}&loc=${locationId}`;
  return (
    <>
      <div className="page-head">
        <h1>Stock</h1>
        {can(user.role, "stock:write") && (
          <Link className="btn primary" href="/admin/transfers/new">
            New transfer
          </Link>
        )}
      </div>
      <p className="muted small">
        Packs at each place. The small number is days of cover at the last 28 days&apos; sales from that place. Click a number to see every
        movement behind it.
      </p>
      <section className="card scroll-x">
        <table className="data grid-table">
          <thead>
            <tr>
              <th>Pack</th>
              {grid.columns.map((c) => (
                <th key={c.id} className="num" title={c.name}>
                  {c.code}
                </th>
              ))}
              <th className="num">On the way</th>
              <th className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {grid.rows.map((r) => (
              <tr key={r.packId}>
                <td>
                  <Link href={`/admin/packs/${r.packId}`}>{r.name}</Link>
                </td>
                {grid.columns.map((c) => {
                  const v = r.cells[c.id]!;
                  return (
                    <td key={c.id} className={`num${v.qty === 0 ? " zero" : ""}${v.daysOfCover !== null && v.daysOfCover < 7 ? " low" : ""}`}>
                      <Link href={cell(r.packId, c.id)}>{v.qty}</Link>
                      {v.daysOfCover !== null && <span className="cover"> {v.daysOfCover}d</span>}
                    </td>
                  );
                })}
                <td className="num">
                  {r.inTransit && grid.transitLocationId ? <Link href={cell(r.packId, grid.transitLocationId)}>{r.inTransit}</Link> : <span className="muted">0</span>}
                </td>
                <td className="num strong">{r.total + r.inTransit}</td>
              </tr>
            ))}
            {grid.rows.length === 0 && (
              <tr>
                <td colSpan={grid.columns.length + 3} className="muted">
                  No packs yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
      <p className="muted small">
        {grid.columns.map((c) => `${c.code} is ${c.name}`).join("; ")}.
        <br />
        Packing materials are on{" "}
        <Link href="/admin/materials">Packing materials</Link>; held-back stock for marketplaces and pre-orders comes with those screens.
      </p>
    </>
  );
}
