"use client";

import { useActionState, useState } from "react";
import { BATH_DAYS } from "@gt/shared";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import { logCollectionAction, reviewAction } from "./actions";

export function LogCollectionForm({ now }: { now: string }) {
  const [state, action] = useActionState(logCollectionAction, undefined);
  return (
    <form action={action} className="grid-form">
      <label>
        Collected at (India time)
        <input name="collectedAt" type="datetime-local" defaultValue={now} required />
      </label>
      <label>
        Place
        <input name="place" defaultValue="Kushavarta kund, Trimbakeshwar" required />
      </label>
      <label>
        Cans
        <input name="cans" type="number" min="1" required />
      </label>
      <label>
        Litres
        <input name="litres" type="number" min="0.1" step="0.1" required />
      </label>
      <label>
        Amrit Snan bath day
        <select name="bathDay" defaultValue="">
          <option value="">Not a bath day</option>
          {BATH_DAYS.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </label>
      <label>
        Video link
        <input name="videoUrl" placeholder="Comes from the crew lead's app later" />
      </label>
      <label className="span-2">
        Note on the water
        <input name="waterNote" />
      </label>
      <div className="span-2">
        <FormMessage state={state} />
        <SubmitButton>Log collection</SubmitButton>
      </div>
    </form>
  );
}

export function ReviewButtons({ id }: { id: string }) {
  const [state, action] = useActionState(reviewAction, undefined);
  const [flagging, setFlagging] = useState(false);
  return (
    <form action={action} className="inline">
      <input type="hidden" name="id" value={id} />
      {flagging ? (
        <>
          <input name="note" placeholder="What's wrong" required minLength={3} />
          <button className="btn small" type="submit" name="decision" value="flag">
            Flag
          </button>
        </>
      ) : (
        <>
          <button className="btn small primary" type="submit" name="decision" value="accept">
            Accept
          </button>
          <button className="btn small" type="button" onClick={() => setFlagging(true)}>
            Flag a problem
          </button>
        </>
      )}
      {state?.error && <span className="small error">{state.error}</span>}
    </form>
  );
}
