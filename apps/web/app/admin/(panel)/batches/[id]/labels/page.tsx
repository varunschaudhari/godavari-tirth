import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BATH_DAY_PLACES, type BathDay } from "@gt/shared";
import { batchDetail } from "@gt/shared/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "Batch labels · Godavari Tirth admin" };

/** A sheet of small batch stickers (3 across on A4) to print and stick on cartons or bottles. */
export default async function LabelsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ n?: string }> }) {
  await requireUser("production:read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const d = await batchDetail(db(), id).catch(() => null);
  if (!d) notFound();
  const n = Math.min(Math.max(Number((await searchParams).n) || 24, 1), 240);
  const { batch } = d;
  return (
    <>
      <div className="no-print row-actions">
        <form>
          <label>
            How many labels
            <input name="n" type="number" min="1" max="240" defaultValue={n} className="qty" />
          </label>{" "}
          <button className="btn small" type="submit">
            Update
          </button>
        </form>
        <PrintButton />
      </div>
      <div className="label-sheet">
        {Array.from({ length: n }, (_, i) => (
          <div key={i} className="batch-label">
            <div className="mr">गोदावरी तीर्थ</div>
            <strong>{batch.code}</strong>
            <div>Filled {batch.filledOn}</div>
            {batch.bathDay && (
              <div>
                Amrit Snan {batch.bathDay}, {BATH_DAY_PLACES[batch.bathDay as BathDay]}
              </div>
            )}
            <div className="small">For puja only, not for drinking</div>
          </div>
        ))}
      </div>
    </>
  );
}
