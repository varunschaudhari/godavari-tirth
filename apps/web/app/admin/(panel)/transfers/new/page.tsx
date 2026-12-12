import type { Metadata } from "next";
import Link from "next/link";
import { listLocations, transferableItems } from "@gt/shared/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { NewTransferForm } from "../transfer-forms";

export const metadata: Metadata = { title: "New transfer · Godavari Tirth admin" };

export default async function NewTransferPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireUser("stock:write");
  const sp = await searchParams;
  const places = await listLocations(db());
  const from = places.find((p) => p.id === sp.from) ?? places.find((p) => p.code === "NSK-UNIT") ?? places[0];
  if (!from) return <p className="muted">Add a place on the Locations screen first.</p>;
  const items = await transferableItems(db(), from.id);
  const to = places.find((p) => p.id === sp.to && p.id !== from.id) ?? places.find((p) => p.id !== from.id && p.type === "counter");
  return (
    <>
      <p className="crumbs">
        <Link href="/admin/transfers">Transfers</Link>
      </p>
      <h1>New transfer</h1>
      <section className="card">
        <form className="row-actions" method="get">
          <label>
            Send from
            <select name="from" defaultValue={from.id}>
              {places.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="btn small">
            Show its stock
          </button>
        </form>
        <NewTransferForm
          key={from.id}
          fromId={from.id}
          fromName={from.name}
          places={places.filter((p) => p.id !== from.id).map((p) => ({ id: p.id, name: p.name }))}
          defaultTo={to?.id}
          items={items.map((i) => ({ key: `${i.itemType}:${i.itemId}`, label: `${i.name}${i.itemType === "component" ? " (material)" : ""}`, onHand: i.qty }))}
        />
      </section>
    </>
  );
}
