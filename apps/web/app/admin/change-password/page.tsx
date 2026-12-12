import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import { logoutAction } from "../actions";
import { ChangePasswordForm } from "./change-form";

export const metadata: Metadata = { title: "Change password · Godavari Tirth admin" };

export default async function ChangePasswordPage() {
  const user = await currentUser();
  if (!user) redirect("/admin/login");
  return (
    <main className="auth-page">
      <div className="card auth-card">
        <h1>Set your password</h1>
        <p className="muted">
          {user.mustChangePassword
            ? `Welcome, ${user.name}. Choose your own password before you go on.`
            : "Choose a new password. Your other signed-in devices will be signed out."}
        </p>
        <ChangePasswordForm />
        <form action={logoutAction}>
          <button className="btn link" type="submit">
            Sign out
          </button>
        </form>
      </div>
    </main>
  );
}
