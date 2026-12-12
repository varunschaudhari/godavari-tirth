"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adjustComponent, receiveComponent, saveComponent } from "@gt/shared/server";
import { attempt, bool, num, type ActionState } from "@/lib/action";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

const id = z.string().uuid();

export async function receiveAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("materials:write");
  const res = await attempt(async () => {
    const qty = num(fd.get("qty")) ?? 0;
    await receiveComponent(db(), actor, id.parse(fd.get("componentId")), qty, String(fd.get("note") ?? ""));
    return `Added ${qty} to Nashik stock.`;
  });
  revalidatePath("/admin/materials");
  return res;
}

export async function adjustAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("materials:write");
  const res = await attempt(async () => {
    const change = num(fd.get("change")) ?? 0;
    await adjustComponent(db(), actor, id.parse(fd.get("componentId")), change, String(fd.get("reason") ?? ""));
    return "Count corrected.";
  });
  revalidatePath("/admin/materials");
  return res;
}

export async function saveMaterialAction(componentId: string | null, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("materials:write");
  const res = await attempt(async () => {
    await saveComponent(db(), actor, componentId, {
      sku: String(fd.get("sku") ?? ""),
      nameEn: String(fd.get("nameEn") ?? ""),
      nameMr: String(fd.get("nameMr") ?? ""),
      nameHi: String(fd.get("nameHi") ?? "") || String(fd.get("nameMr") ?? ""),
      kind: String(fd.get("kind") ?? "other") as never,
      volumeMl: num(fd.get("volumeMl")),
      unit: String(fd.get("unit") ?? "pcs") || "pcs",
      reorderPoint: num(fd.get("reorderPoint")) ?? 0,
      active: componentId ? bool(fd.get("active")) : true,
    });
    return componentId ? "Material saved." : "Material added.";
  });
  revalidatePath("/admin/materials");
  return res;
}
