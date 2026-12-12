"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AuthError, createUser, resetPassword, setUserActive } from "@gt/shared/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export type UserFormState = { error?: string; created?: { name: string; login: string; password: string; pin: string } } | undefined;

export async function createUserAction(_prev: UserFormState, fd: FormData): Promise<UserFormState> {
  const actor = await requireUser("users:write");
  try {
    const { user, firstPassword, pin } = await createUser(db(), actor, {
      name: String(fd.get("name") ?? ""),
      email: String(fd.get("email") ?? ""),
      phone: String(fd.get("phone") ?? ""),
      role: String(fd.get("role") ?? "") as never,
      locationIds: fd.getAll("locationIds").map(String),
      partnerId: fd.get("partnerId") ? String(fd.get("partnerId")) : undefined,
      shareholderKey: fd.get("shareholderKey") ? (String(fd.get("shareholderKey")) as never) : undefined,
      language: (String(fd.get("language") ?? "en") || "en") as never,
    });
    revalidatePath("/admin/users");
    return { created: { name: user.name, login: user.email ?? user.phone ?? "", password: firstPassword, pin } };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues.map((i) => i.message).join(" ") };
    if (e instanceof AuthError) return { error: e.message };
    if (String(e).includes("users_email_uq") || String(e).includes("users_phone_uq")) return { error: "Someone already uses that email or phone number." };
    throw e;
  }
}

export type ResetState = { error?: string; password?: string; pin?: string } | undefined;

export async function resetPasswordAction(_prev: ResetState, fd: FormData): Promise<ResetState> {
  const actor = await requireUser("users:write");
  const id = z.string().uuid().parse(fd.get("userId"));
  try {
    const r = await resetPassword(db(), actor, id);
    revalidatePath("/admin/users");
    return r;
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message };
    throw e;
  }
}

export async function setActiveAction(fd: FormData) {
  const actor = await requireUser("users:write");
  const id = z.string().uuid().parse(fd.get("userId"));
  const active = fd.get("active") === "1";
  try {
    await setUserActive(db(), actor, id, active);
  } catch (e) {
    if (!(e instanceof AuthError)) throw e;
  }
  revalidatePath("/admin/users");
}
