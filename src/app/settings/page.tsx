import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutAction } from "@/app/actions";
import { BadgeSettings } from "@/components/badge-settings";
import { getAvailableBadges } from "@/lib/app-settings";
import { getDatabase } from "@/lib/database";
import { currentUser } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await currentUser();
  if (!user) redirect("/login?next=%2Fsettings");

  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="wordmark" href="/">RecipeRepo</Link>
        <div className="topbar-actions">
          <span className="member-email">{user.username}</span>
          <form action={signOutAction}>
            <button className="button button-quiet button-small" type="submit">
              Sign out
            </button>
          </form>
        </div>
      </header>
      <section className="settings-page">
        <Link className="recipe-back-link" href="/">← Recipe library</Link>
        <h1>Settings</h1>
        <div className="settings-grid">
          <section className="settings-panel">
            <h2>Account</h2>
            <p><strong>{user.username}</strong></p>
            <p className="field-note">{user.email}</p>
            <p className="field-note">Ask the server administrator to reset your password or PIN.</p>
          </section>
          <section className="settings-panel" aria-labelledby="badge-settings-title">
            <h2 id="badge-settings-title">Recipe badges</h2>
            <BadgeSettings availableBadges={getAvailableBadges(getDatabase())} />
          </section>
        </div>
      </section>
    </main>
  );
}
