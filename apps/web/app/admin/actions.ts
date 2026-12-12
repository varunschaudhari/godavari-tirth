"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { changePassword, login, logout } from "@gt/shared/server";
import { db } from "@/lib/db";
import { clientMeta, currentUser, SESSION_COOKIE, setSessionCookie } from "@/lib/session";

export type FormState = { error?: string; ok?: string } | undefined;

const loginSchema = z.object({ identifier: z.string().trim().min(3).max(200), password: z.string().min(1).max(200) });

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({ identifier: formData.get("identifier"), password: formData.get("password") });
  if (!parsed.success) return { error: "Enter your email or phone number and your password." };
  const res = await login(db(), { ...parsed.data, ...(await clientMeta()), app: "web" });
  if (!res.ok) {
    if (res.reason === "locked") return { error: "Too many wrong tries. This login is locked for 15 minutes." };
    if (res.reason === "inactive") return { error: "This login is switched off. Ask an owner." };
    if (res.reason === "wrong_app") return { error: "Your login is for the Android app, not the web admin." };
    return { error: "That email, phone or password is not right." };
  }
  await setSessionCookie(res.token, res.expiresAt);
  redirect(res.user.mustChangePassword ? "/admin/change-password" : "/admin");
}

export async function logoutAction() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await logout(db(), token);
  store.delete(SESSION_COOKIE);
  redirect("/admin/login");
}

export async function changePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await currentUser();
  if (!user) redirect("/admin/login");
  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  if (next !== String(formData.get("confirm") ?? "")) return { error: "The two new passwords don't match." };
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const res = await changePassword(db(), { userId: user.id, currentPassword: current, newPassword: next, keepToken: token });
  if (!res.ok) return { error: res.error };
  redirect("/admin");
}
