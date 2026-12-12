"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import { loginAction } from "../actions";

export function LoginForm() {
  const [state, action] = useActionState(loginAction, undefined);
  return (
    <form action={action} className="stack">
      <label>
        Email or phone number <span className="mr">ईमेल किंवा मोबाईल</span>
        <input name="identifier" autoComplete="username" required autoFocus />
      </label>
      <label>
        Password <span className="mr">पासवर्ड</span>
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      <FormMessage state={state} />
      <SubmitButton>Sign in</SubmitButton>
    </form>
  );
}
