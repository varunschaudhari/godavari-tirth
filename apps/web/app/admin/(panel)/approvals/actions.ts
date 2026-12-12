"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { cancelApproval, decideApproval } from "@gt/shared/server";
import { toMessage } from "@/lib/action";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { redirect } from "next/navigation";

export async function decideAction(fd: FormData) {
  const actor = await requireUser("approvals:decide");
  const id = z.string().uuid().parse(fd.get("id"));
  const decision = fd.get("decision") === "approve" ? "approve" : "reject";
  let error: string | null = null;
  try {
    await decideApproval(db(), actor, id, decision);
  } catch (e) {
    error = toMessage(e);
  }
  revalidatePath("/admin/approvals");
  revalidatePath("/admin/packs", "layout");
  if (error) redirect(`/admin/approvals?error=${encodeURIComponent(error)}`);
}

export async function cancelAction(fd: FormData) {
  const actor = await requireUser("approvals:decide");
  const id = z.string().uuid().parse(fd.get("id"));
  let error: string | null = null;
  try {
    await cancelApproval(db(), actor, id);
  } catch (e) {
    error = toMessage(e);
  }
  revalidatePath("/admin/approvals");
  if (error) redirect(`/admin/approvals?error=${encodeURIComponent(error)}`);
}
