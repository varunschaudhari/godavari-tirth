"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createBatch, decideBatch, recordQcCheck, setLabReport } from "@gt/shared/server";
import { attempt, num, type ActionState } from "@/lib/action";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

const uuid = z.string().uuid();

export async function createBatchAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("production:write");
  let id: string | null = null;
  const res = await attempt(async () => {
    const collections = fd
      .getAll("collectionId")
      .map(String)
      .map((collectionId) => ({ collectionId, litres: num(fd.get(`litres.${collectionId}`)) ?? 0 }))
      .filter((c) => c.litres > 0);
    const bottles = fd
      .getAll("bottleId")
      .map(String)
      .map((componentId) => ({ componentId, count: num(fd.get(`bottles.${componentId}`)) ?? 0 }));
    const batch = await createBatch(db(), actor, {
      filledOn: String(fd.get("filledOn") ?? ""),
      collections,
      bottles,
      retainSamples: num(fd.get("retainSamples")) ?? 0,
      note: String(fd.get("note") ?? ""),
    });
    id = batch.id;
    return `Batch ${batch.code} made; it waits in QC hold.`;
  });
  revalidatePath("/admin/batches");
  if (id && res?.ok) redirect(`/admin/batches/${id}`);
  return res;
}

export async function qcCheckAction(batchId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("production:write");
  const res = await attempt(async () => {
    await recordQcCheck(db(), actor, uuid.parse(batchId), {
      check: String(fd.get("check")) as never,
      result: fd.get("result") === "fail" ? "fail" : "pass",
      note: String(fd.get("note") ?? ""),
    });
    return "Check recorded.";
  });
  revalidatePath(`/admin/batches/${batchId}`);
  return res;
}

export async function labReportAction(batchId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("production:write");
  const res = await attempt(async () => {
    await setLabReport(db(), actor, uuid.parse(batchId), String(fd.get("url") ?? ""));
    return "Lab report saved.";
  });
  revalidatePath(`/admin/batches/${batchId}`);
  return res;
}

export async function decideBatchAction(batchId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("production:write");
  const res = await attempt(async () => {
    const decision = fd.get("decision") === "fail" ? "fail" : "pass";
    await decideBatch(db(), actor, uuid.parse(batchId), decision, String(fd.get("note") ?? ""));
    return decision === "pass" ? "Passed: the bottles are ready to pack at the Nashik unit." : "Failed: the bottles went to write-off.";
  });
  revalidatePath(`/admin/batches/${batchId}`);
  revalidatePath("/admin/batches");
  return res;
}
