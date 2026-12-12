import type { Metadata } from "next";
import Link from "next/link";
import { can, formatMoney } from "@gt/shared";
import { listPacks } from "@gt/shared/server";
import { db } from "@/lib/db";
import { SELLS_ON_LABELS } from "@/lib/labels";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Packs · Godavari Tirth admin" };

export default async function PacksPage() {
  const user = await requireUser("catalogue:read");
  const packs = await listPacks(db());
  return (
    <>
      <div className="page-head">
        <h1>Packs</h1>
        {can(user.role, "catalogue:write") && (
          <Link className="btn primary" href="/admin/packs/new">
            Add a pack
          </Link>
        )}
      </div>
      <section className="card">
        <table className="data">
          <thead>
            <tr>
              <th>Pack</th>
              <th>SKU</th>
              <th className="num">Base price</th>
              <th>Sells on</th>
            </tr>
          </thead>
          <tbody>
            {packs.map((p) => (
              <tr key={p.id} className={p.active ? "" : "inactive"}>
                <td>
                  <Link href={`/admin/packs/${p.id}`}>{p.nameEn}</Link> <span className="mr muted">{p.nameMr}</span>
                  {p.isPreorder && <span className="badge">pre-order</span>}
                  {p.quoteOnly && <span className="badge">quote only</span>}
                  {!p.active && <span className="badge off">hidden</span>}
                </td>
                <td className="small">{p.sku}</td>
                <td className="num">{p.basePrice === null ? "—" : formatMoney(p.basePrice, "INR")}</td>
                <td className="small">
                  {Object.entries(p.sellsOn)
                    .filter(([k, v]) => v && k !== "indiaShopFamilyOnly")
                    .map(([k]) => SELLS_ON_LABELS[k])
                    .join(", ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
