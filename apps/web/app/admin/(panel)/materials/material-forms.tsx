"use client";

import { useActionState, useState } from "react";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import { COMPONENT_KIND_LABELS } from "@/lib/labels";
import { adjustAction, receiveAction, saveMaterialAction } from "./actions";

type Material = {
  id: string;
  sku: string;
  nameEn: string;
  nameMr: string;
  nameHi: string;
  kind: string;
  volumeMl: number | null;
  unit: string;
  reorderPoint: number;
  active: boolean;
};

export function MaterialRowActions({ m }: { m: Material }) {
  const [open, setOpen] = useState<"receive" | "adjust" | "edit" | null>(null);
  return (
    <>
      <div className="actions">
        <button type="button" className="btn small" onClick={() => setOpen(open === "receive" ? null : "receive")}>
          Receive
        </button>
        <button type="button" className="btn small" onClick={() => setOpen(open === "adjust" ? null : "adjust")}>
          Correct count
        </button>
        <button type="button" className="btn small" onClick={() => setOpen(open === "edit" ? null : "edit")}>
          Edit
        </button>
      </div>
      {open === "receive" && <ReceiveForm id={m.id} />}
      {open === "adjust" && <AdjustForm id={m.id} />}
      {open === "edit" && <MaterialForm m={m} />}
    </>
  );
}

function ReceiveForm({ id }: { id: string }) {
  const [state, action] = useActionState(receiveAction, undefined);
  return (
    <form action={action} className="inline-panel">
      <input type="hidden" name="componentId" value={id} />
      <label>
        How many arrived
        <input name="qty" type="number" min="1" required />
      </label>
      <label>
        Supplier or bill note
        <input name="note" />
      </label>
      <SubmitButton className="btn small primary">Add to stock</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

function AdjustForm({ id }: { id: string }) {
  const [state, action] = useActionState(adjustAction, undefined);
  return (
    <form action={action} className="inline-panel">
      <input type="hidden" name="componentId" value={id} />
      <label>
        Change (+ found, − lost or damaged)
        <input name="change" type="number" required placeholder="-5" />
      </label>
      <label>
        Why
        <input name="reason" required minLength={3} />
      </label>
      <SubmitButton className="btn small primary">Save</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function MaterialForm({ m }: { m?: Material }) {
  const [state, action] = useActionState(saveMaterialAction.bind(null, m?.id ?? null), undefined);
  const [kind, setKind] = useState(m?.kind ?? "other");
  return (
    <form action={action} className="grid-form inline-panel">
      <label>
        Name (English)
        <input name="nameEn" defaultValue={m?.nameEn} required />
      </label>
      <label>
        SKU
        <input name="sku" defaultValue={m?.sku} required />
      </label>
      <label>
        नाव (मराठी)
        <input name="nameMr" className="mr" defaultValue={m?.nameMr} required />
      </label>
      <label>
        नाम (हिंदी)
        <input name="nameHi" className="mr" defaultValue={m?.nameHi} />
      </label>
      <label>
        Kind
        <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
          {Object.entries(COMPONENT_KIND_LABELS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </label>
      {kind === "bottle" ? (
        <label>
          Bottle size (ml)
          <input name="volumeMl" type="number" min="1" defaultValue={m?.volumeMl ?? ""} required />
        </label>
      ) : (
        <label>
          Unit
          <input name="unit" defaultValue={m?.unit ?? "pcs"} />
        </label>
      )}
      <label>
        Reorder when stock falls below
        <input name="reorderPoint" type="number" min="0" defaultValue={m?.reorderPoint ?? 0} />
      </label>
      {m && (
        <label className="check">
          <input type="checkbox" name="active" defaultChecked={m.active} /> In use
        </label>
      )}
      <div className="span-2">
        <FormMessage state={state} />
        <SubmitButton className="btn small primary">{m ? "Save" : "Add material"}</SubmitButton>
      </div>
    </form>
  );
}
