"use server";

import { revalidatePath } from "next/cache";
import { reviewDayClose, revokeDevice, setSetting } from "@gt/shared/server";
import { attempt, type ActionState } from "@/lib/action";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export async function reviewAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("stock:write_off");
  const id = String(fd.get("id") ?? "");
  const decision = fd.get("decision") === "query" ? "query" : "approve";
  const res = await attempt(async () => {
    await reviewDayClose(db(), actor, id, decision, String(fd.get("note") ?? ""));
    return decision === "approve" ? "Approved. Stock now matches the count." : "Marked as queried.";
  });
  revalidatePath("/admin/counters");
  revalidatePath(`/admin/counters/${id}`);
  revalidatePath("/admin/stock");
  return res;
}

export async function revokeDeviceAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("users:write");
  const res = await attempt(async () => {
    await revokeDevice(db(), actor, String(fd.get("id") ?? ""));
    return "That phone is switched off. Its staff must sign in on another phone.";
  });
  revalidatePath("/admin/counters");
  revalidatePath("/admin/locations");
  return res;
}

export async function billSettingsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("settings:write");
  const res = await attempt(async () => {
    const f = (k: string) => String(fd.get(k) ?? "").trim();
    await setSetting(db(), actor, "counter_bill", {
      businessName: f("businessName"),
      businessNameMr: f("businessNameMr"),
      upiId: f("upiId"),
      upiPayeeName: f("upiPayeeName"),
      footerMr: f("footerMr"),
      footerEn: f("footerEn"),
    });
    return "Saved. Phones pick it up at their next sync.";
  });
  revalidatePath("/admin/counters");
  revalidatePath("/admin/settings");
  return res;
}
