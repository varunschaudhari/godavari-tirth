"use client";

import { useActionState, useState } from "react";
import { ROLE_LABELS, ROLES, type Role } from "@gt/shared";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import { createUserAction, resetPasswordAction } from "./actions";

const SCOPED: Role[] = ["counter_staff", "stall_supervisor", "crew_lead", "partner"];

export function NewUserForm({ locations, partners }: { locations: { id: string; name: string }[]; partners: { id: string; name: string }[] }) {
  const [state, action] = useActionState(createUserAction, undefined);
  const [role, setRole] = useState<Role>("counter_staff");
  return (
    <form action={action} className="grid-form">
      <label>
        Name
        <input name="name" required minLength={2} />
      </label>
      <label>
        Role
        <select name="role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r].en}
            </option>
          ))}
        </select>
      </label>
      <label>
        Email
        <input name="email" type="email" />
      </label>
      <label>
        Mobile number
        <input name="phone" inputMode="tel" placeholder="10 digits" />
      </label>
      <label>
        Language
        <select name="language" defaultValue={SCOPED.includes(role) ? "mr" : "en"}>
          <option value="mr">मराठी</option>
          <option value="hi">हिंदी</option>
          <option value="en">English</option>
        </select>
      </label>
      {role === "shareholder" && (
        <label>
          Reads the share of
          <select name="shareholderKey" required>
            <option value="mandir">Mangal Grah Mandir</option>
            <option value="anand">Anand</option>
            <option value="ashaparth">Ashaparth</option>
          </select>
        </label>
      )}
      {role === "partner" && (
        <label>
          Partner
          <select name="partnerId" required>
            <option value="">Pick a partner</option>
            {partners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          {partners.length === 0 && <span className="muted small">No partners yet; they come with the Partners screen.</span>}
        </label>
      )}
      {SCOPED.includes(role) && (
        <fieldset className="span-2">
          <legend>Locations this login works at</legend>
          {locations.map((l) => (
            <label key={l.id} className="check">
              <input type="checkbox" name="locationIds" value={l.id} /> {l.name}
            </label>
          ))}
        </fieldset>
      )}
      <div className="span-2">
        <FormMessage state={state?.error ? { error: state.error } : undefined} />
        {state?.created && (
          <div className="msg ok" role="status">
            Added {state.created.name}. First password <code>{state.created.password}</code>, PIN <code>{state.created.pin}</code>. Pass
            these on privately; they won&apos;t show again, and the password must be changed at first sign-in.
          </div>
        )}
        <SubmitButton>Add login</SubmitButton>
      </div>
    </form>
  );
}

export function ResetButton({ userId, name }: { userId: string; name: string }) {
  const [state, action] = useActionState(resetPasswordAction, undefined);
  return (
    <form action={action} className="inline">
      <input type="hidden" name="userId" value={userId} />
      {state?.password ? (
        <span className="small">
          New password for {name}: <code>{state.password}</code>, PIN <code>{state.pin}</code>
        </span>
      ) : (
        <SubmitButton className="btn small">Reset password</SubmitButton>
      )}
      {state?.error && <span className="small error">{state.error}</span>}
    </form>
  );
}
