"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import { LOCATION_TYPE_LABELS } from "@/lib/labels";
import { addLocationAction, closeLocationAction, editLocationAction } from "./actions";

type Loc = { id: string; code: string; type: string; name: string; nameMr: string | null; address: string | null };

export function LocationForm({ types, loc }: { types: string[]; loc?: Loc }) {
  const [state, action] = useActionState(loc ? editLocationAction : addLocationAction, undefined);
  return (
    <form action={action} className="inline-panel">
      {loc && <input type="hidden" name="id" value={loc.id} />}
      <label>
        Code
        <input name="code" required defaultValue={loc?.code} placeholder="STALL-RAMKUND" className="narrow" pattern="[A-Za-z0-9\-]{3,30}" />
      </label>
      <label>
        Kind
        <select name="type" defaultValue={loc?.type ?? "stall"}>
          {types.map((t) => (
            <option key={t} value={t}>
              {LOCATION_TYPE_LABELS[t] ?? t}
            </option>
          ))}
        </select>
      </label>
      <label>
        Name
        <input name="name" required defaultValue={loc?.name} />
      </label>
      <label>
        Name in Marathi
        <input name="nameMr" defaultValue={loc?.nameMr ?? ""} lang="mr" />
      </label>
      <label className="wide">
        Address
        <input name="address" defaultValue={loc?.address ?? ""} />
      </label>
      <SubmitButton>{loc ? "Save" : "Add place"}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function CloseForm({ id, closed }: { id: string; closed: boolean }) {
  const [state, action] = useActionState(closeLocationAction, undefined);
  return (
    <form action={action} className="row-actions">
      <input type="hidden" name="id" value={id} />
      {closed && <input type="hidden" name="reopen" value="1" />}
      <SubmitButton className="btn">{closed ? "Open it again" : "Close this place"}</SubmitButton>
      {!closed && <span className="muted small">A place can close once its stock is moved out and no transfer is on the way.</span>}
      <FormMessage state={state} />
    </form>
  );
}
