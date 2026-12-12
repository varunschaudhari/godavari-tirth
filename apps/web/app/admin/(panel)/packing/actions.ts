"use server";

import { revalidatePath } from "next/cache";
import { recordPackingRun } from "@gt/shared/server";
import { attempt, num, type ActionState } from "@/lib/action";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export async function packingRunAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("production:write");
  const res = await attempt(async () => {
    const qty = num(fd.get("qty")) ?? 0;
    await recordPackingRun(db(), actor, { packId: String(fd.get("packId") ?? ""), batchId: String(fd.get("batchId") ?? ""), qty });
    return `${qty} packs added to Nashik stock.`;
  });
  revalidatePath("/admin/packing");
  revalidatePath("/admin/batches");
  return res;
}
