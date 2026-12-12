"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import type { ActionState } from "@/lib/action";
import { corporateQuoteAction } from "./actions";

export function QuoteForm() {
  const [state, action] = useActionState<ActionState, FormData>(corporateQuoteAction, undefined);
  if (state?.ok) return <p className="msg ok">{state.ok}</p>;
  return (
    <form action={action} className="card stack">
      <div className="grid2">
        <label>
          Company
          <input name="company" required maxLength={120} />
        </label>
        <label>
          Your name
          <input name="name" required maxLength={80} />
        </label>
        <label>
          Mobile
          <input name="phone" type="tel" required maxLength={16} />
        </label>
        <label>
          Email (optional)
          <input name="email" type="email" maxLength={120} />
        </label>
        <label>
          Number of boxes
          <input name="boxes" type="number" min={25} step={1} required defaultValue={50} />
        </label>
        <label>
          Needed by
          <input name="neededBy" type="date" />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" name="wantsLogo" /> Print our logo on the box
      </label>
      <label>
        Anything else
        <textarea name="note" rows={3} maxLength={1000} />
      </label>
      <FormMessage state={state} />
      <SubmitButton>Ask for a quote</SubmitButton>
    </form>
  );
}
