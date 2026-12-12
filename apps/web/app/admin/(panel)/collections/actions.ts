"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordCollection, reviewCollection } from "@gt/shared/server";
import { attempt, num, type ActionState } from "@/lib/action";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export async function logCollectionAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("production:write");
  const res = await attempt(async () => {
    const when = String(fd.get("collectedAt") ?? "");
    await recordCollection(db(), actor, {
      collectedAt: when ? new Date(`${when}:00+05:30`) : new Date(Number.NaN),
      place: String(fd.get("place") ?? ""),
      cans: num(fd.get("cans")) ?? 0,
      litres: num(fd.get("litres")) ?? 0,
      waterNote: String(fd.get("waterNote") ?? ""),
      videoUrl: String(fd.get("videoUrl") ?? ""),
      bathDay: (String(fd.get("bathDay") ?? "") || null) as never,
    });
    return "Collection logged. Accept it below once checked.";
  });
  revalidatePath("/admin/collections");
  return res;
}

export async function reviewAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("production:write");
  const res = await attempt(async () => {
    const decision = fd.get("decision") === "flag" ? "flag" : "accept";
    await reviewCollection(db(), actor, z.string().uuid().parse(fd.get("id")), decision, String(fd.get("note") ?? ""));
    return decision === "accept" ? "Accepted." : "Flagged.";
  });
  revalidatePath("/admin/collections");
  return res;
}
