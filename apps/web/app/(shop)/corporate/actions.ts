"use server";

import { requestCorporateQuote } from "@gt/shared/server";
import { attempt, bool, num, type ActionState } from "@/lib/action";
import { db } from "@/lib/db";

export async function corporateQuoteAction(_: ActionState, form: FormData): Promise<ActionState> {
  return attempt(async () => {
    await requestCorporateQuote(db(), {
      company: String(form.get("company") ?? ""),
      name: String(form.get("name") ?? ""),
      phone: String(form.get("phone") ?? ""),
      email: String(form.get("email") ?? ""),
      boxes: num(form.get("boxes")) ?? 0,
      wantsLogo: bool(form.get("wantsLogo")),
      neededBy: String(form.get("neededBy") ?? "") || undefined,
      note: String(form.get("note") ?? "") || undefined,
    });
    return "Thank you. We'll send you a quote on WhatsApp or email soon.";
  });
}
