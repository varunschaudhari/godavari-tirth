"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import { packingRunAction } from "./actions";

export function PackingRunForm({ packs, batches }: { packs: { id: string; label: string }[]; batches: { id: string; label: string }[] }) {
  const [state, action] = useActionState(packingRunAction, undefined);
  if (batches.length === 0) return <p className="muted">No passed batch has bottles ready. Pass a batch on the Batches screen first.</p>;
  return (
    <form action={action} className="row-actions">
      <label>
        Pack
        <select name="packId" required>
          {packs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        From batch
        <select name="batchId" required>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Packs made
        <input name="qty" type="number" min="1" required className="qty" />
      </label>
      <SubmitButton>Record packing run</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
