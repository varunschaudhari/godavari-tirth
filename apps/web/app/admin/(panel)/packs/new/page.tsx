import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/session";
import { PackForm } from "../pack-forms";

export const metadata: Metadata = { title: "Add a pack · Godavari Tirth admin" };

export default async function NewPackPage() {
  await requireUser("catalogue:write");
  return (
    <>
      <p className="crumbs">
        <Link href="/admin/packs">Packs</Link>
      </p>
      <h1>Add a pack</h1>
      <p className="muted">Save the pack first; then add its packing materials and ask the other owner to confirm its prices.</p>
      <section className="card">
        <PackForm
          id={null}
          canEdit
          values={{
            sku: "",
            nameEn: "",
            nameMr: "",
            nameHi: "",
            descriptionEn: null,
            hsn: null,
            gstRate: null,
            weightG: null,
            customsDescription: "Holy river water for religious use, not for drinking",
            hsCode: null,
            minOnlineQty: 1,
            isPreorder: false,
            quoteOnly: false,
            sellsOn: { indiaShop: true, counter: true },
            imagePath: null,
            sortOrder: 50,
            active: false,
          }}
        />
      </section>
    </>
  );
}
