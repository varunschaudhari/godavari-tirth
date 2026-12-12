import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · Godavari Tirth admin" };

export default async function LoginPage() {
  const user = await currentUser();
  if (user) redirect(user.mustChangePassword ? "/admin/change-password" : "/admin");
  return (
    <main className="auth-page">
      <div className="card auth-card">
        <h1>
          गोदावरी तीर्थ <small>Godavari Tirth admin</small>
        </h1>
        <LoginForm />
        <p className="muted small">Forgot your password? An owner can reset it for you.</p>
      </div>
    </main>
  );
}
