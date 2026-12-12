import Link from "next/link";
import { ROLE_LABELS } from "@gt/shared";
import { navFor } from "@/lib/nav";
import { requireUser } from "@/lib/session";
import { logoutAction } from "../actions";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const nav = navFor(user.role);
  return (
    <div className="shell">
      <aside className="sidebar">
        <Link href="/admin" className="brand">
          गोदावरी तीर्थ
          <small>Admin</small>
        </Link>
        <nav>
          {nav.map((g) => (
            <div key={g.title} className="nav-group">
              <div className="nav-title">{g.title}</div>
              {g.items.map((i) =>
                i.soon ? (
                  <span key={i.href} className="nav-item soon" title="Coming in a later release">
                    {i.label} <span className="mr">{i.mr}</span>
                  </span>
                ) : (
                  <Link key={i.href} href={i.href} className="nav-item">
                    {i.label} <span className="mr">{i.mr}</span>
                  </Link>
                ),
              )}
            </div>
          ))}
        </nav>
        <div className="who">
          <div>{user.name}</div>
          <div className="muted small">{ROLE_LABELS[user.role].en}</div>
          <Link href="/admin/change-password" className="small">
            Change password
          </Link>
          <form action={logoutAction}>
            <button className="btn link" type="submit">
              Sign out
            </button>
          </form>
        </div>
      </aside>
      <main className="content">{children}</main>
    </div>
  );
}
