"use client";

import { useActionState, useState } from "react";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import { billSettingsAction, reviewAction, revokeDeviceAction } from "./actions";

export function RevokeButton({ id, label }: { id: string; label: string }) {
  const [state, action] = useActionState(revokeDeviceAction, undefined);
  const [sure, setSure] = useState(false);
  return (
    <form action={action} className="row-actions">
      <input type="hidden" name="id" value={id} />
      {sure ? (
        <>
          <span className="small">Switch off {label}? Staff on it are signed out.</span>
          <SubmitButton className="btn small">Yes, switch off</SubmitButton>
          <button type="button" className="btn link" onClick={() => setSure(false)}>
            Keep it
          </button>
        </>
      ) : (
        <button type="button" className="btn small" onClick={() => setSure(true)}>
          Switch off phone
        </button>
      )}
      <FormMessage state={state} />
    </form>
  );
}

export function ReviewForm({ id }: { id: string }) {
  const [state, action] = useActionState(reviewAction, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <label className="block">
        Note
        <input name="note" maxLength={500} className="wide" placeholder="What happened to anything short or over" />
      </label>
      <div className="row-actions">
        <button type="submit" name="decision" value="approve" className="btn primary">
          Approve the count
        </button>
        <button type="submit" name="decision" value="query" className="btn">
          Ask the counter to check
        </button>
      </div>
      <p className="muted small">Approving writes off units that are short and adds back units that are over, so stock matches what was counted.</p>
      <FormMessage state={state} />
    </form>
  );
}

type Bill = { businessName: string; businessNameMr: string; upiId: string; upiPayeeName: string; footerMr: string; footerEn: string };

export function BillSettingsForm({ bill }: { bill: Bill }) {
  const [state, action] = useActionState(billSettingsAction, undefined);
  return (
    <form action={action} className="inline-panel">
      <label>
        Name on bill
        <input name="businessName" defaultValue={bill.businessName} required />
      </label>
      <label>
        Name in Marathi
        <input name="businessNameMr" defaultValue={bill.businessNameMr} required lang="mr" />
      </label>
      <label>
        UPI id for the counter QR
        <input name="upiId" defaultValue={bill.upiId} placeholder="name@bank" />
      </label>
      <label>
        UPI payee name
        <input name="upiPayeeName" defaultValue={bill.upiPayeeName} />
      </label>
      <label className="wide">
        Bill footer (Marathi)
        <input name="footerMr" defaultValue={bill.footerMr} lang="mr" />
      </label>
      <label className="wide">
        Bill footer (English)
        <input name="footerEn" defaultValue={bill.footerEn} />
      </label>
      <SubmitButton>Save</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
