"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { closeLocation, reopenLocation, saveLocation } from "@gt/shared/server";
import { attempt, type ActionState } from "@/lib/action";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

function input(fd: FormData) {
  return {
    code: String(fd.get("code") ?? ""),
    type: String(fd.get("type") ?? ""),
    name: String(fd.get("name") ?? ""),
    nameMr: String(fd.get("nameMr") ?? ""),
    address: String(fd.get("address") ?? ""),
  };
}

function refresh() {
  revalidatePath("/admin/locations");
  revalidatePath("/admin/stock");
}

export async function addLocationAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("locations:write");
  let id: string | null = null;
  const res = await attempt(async () => {
    id = (await saveLocation(db(), actor, input(fd))).id;
  });
  refresh();
  if (id) redirect(`/admin/locations/${id}`);
  return res;
}

export async function editLocationAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("locations:write");
  const id = String(fd.get("id") ?? "");
  const res = await attempt(async () => {
    await saveLocation(db(), actor, input(fd), id);
  });
  refresh();
  revalidatePath(`/admin/locations/${id}`);
  return res;
}

export async function closeLocationAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("locations:write");
  const id = String(fd.get("id") ?? "");
  const reopen = fd.get("reopen") === "1";
  const res = await attempt(async () => {
    const l = reopen ? await reopenLocation(db(), actor, id) : await closeLocation(db(), actor, id);
    return reopen ? `${l.name} is open again.` : `${l.name} is closed.`;
  });
  refresh();
  revalidatePath(`/admin/locations/${id}`);
  return res;
}
