"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cancelTransfer, createTransfer, dispatchTransfer, receiveTransfer } from "@gt/shared/server";
import { attempt, FormError, num, type ActionState } from "@/lib/action";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

function refresh(id?: string) {
  revalidatePath("/admin/transfers");
  revalidatePath("/admin/stock");
  revalidatePath("/admin/locations");
  if (id) revalidatePath(`/admin/transfers/${id}`);
}

export async function createTransferAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("stock:write");
  let id: string | null = null;
  const res = await attempt(async () => {
    const items = fd.getAll("item").map(String);
    const qtys = fd.getAll("qty").map((q) => num(q));
    const lines = items
      .map((key, i) => ({ key, qty: qtys[i] }))
      .filter((l) => l.key && l.qty)
      .map((l) => {
        const [itemType, itemId] = l.key.split(":");
        if ((itemType !== "pack" && itemType !== "component") || !itemId) throw new FormError("Pick an item on every line.");
        return { itemType: itemType as "pack" | "component", itemId, qty: l.qty! };
      });
    if (lines.length === 0) throw new FormError("Add at least one item with a quantity.");
    const t = await createTransfer(db(), actor, {
      fromLocationId: String(fd.get("fromLocationId") ?? ""),
      toLocationId: String(fd.get("toLocationId") ?? ""),
      lines,
      note: String(fd.get("note") ?? ""),
    });
    id = t.id;
    if (fd.get("send") === "1") await dispatchTransfer(db(), actor, t.id);
  });
  refresh();
  if (id && !res?.error) redirect(`/admin/transfers/${id}`);
  // A draft saved but the send failed: show the draft with the reason.
  if (id) redirect(`/admin/transfers/${id}?error=${encodeURIComponent(res!.error!)}`);
  return res;
}

export async function dispatchAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("stock:write");
  const id = String(fd.get("id") ?? "");
  const res = await attempt(async () => {
    const t = await dispatchTransfer(db(), actor, id);
    return `Transfer ${t.number} is on the way.`;
  });
  refresh(id);
  return res;
}

export async function cancelAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("stock:write");
  const id = String(fd.get("id") ?? "");
  const res = await attempt(async () => {
    const t = await cancelTransfer(db(), actor, id);
    return `Transfer ${t.number} is cancelled.`;
  });
  refresh(id);
  return res;
}

export async function receiveAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const actor = await requireUser("stock:write");
  const id = String(fd.get("id") ?? "");
  const res = await attempt(async () => {
    const received = fd.getAll("received").map((v) => num(v));
    const damaged = fd.getAll("damaged").map((v) => num(v) ?? 0);
    if (received.some((r) => r === null || Number.isNaN(r))) throw new FormError("Enter how many arrived on every line.");
    const t = await receiveTransfer(db(), actor, id, {
      lines: received.map((r, i) => ({ receivedQty: r!, damagedQty: damaged[i] ?? 0 })),
      note: String(fd.get("note") ?? ""),
    });
    return `Transfer ${t.number} is received.`;
  });
  refresh(id);
  return res;
}
