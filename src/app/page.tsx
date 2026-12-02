import Link from "next/link";
import { RecipeCollection } from "@/components/recipe-collection";
import { signOutAction } from "@/app/actions";
import { getAvailableBadges } from "@/lib/app-settings";
import { getDatabase } from "@/lib/database";
import { createRecipeLibrary } from "@/lib/recipe-library";
import { createSqliteRecipeStore } from "@/lib/sqlite-recipe-store";
import { currentUser } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface PageProps {
  searchParams: Promise<{ q?: string; all?: string }>;
}

export default async function Home({ searchParams }: PageProps) {
  const [params, user] = await Promise.all([searchParams, currentUser()]);
  const library = createRecipeLibrary(createSqliteRecipeStore(getDatabase()));
  const [recipes, archivedRecipes] = await Promise.all([
    library.search({ query: params.q ?? "" }),
    library.listArchived(),
  ]);
  const availableBadges = getAvailableBadges(getDatabase());

  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="wordmark" href="/">RecipeRepo</Link>
        <div className="topbar-center">
          {user ? (
            <Link className="button button-small button-add-recipe" href="/recipes/add">
              Add Recipe
            </Link>
          ) : (
            <Link className="button button-small button-add-recipe" href="/login?next=%2Frecipes%2Fadd">
              Sign in to add
            </Link>
          )}
        </div>
        <div className="topbar-actions">
          {user ? (
            <>
              <Link className="member-email" href="/settings">{user.username}</Link>
              <form action={signOutAction}>
                <button className="button button-quiet button-small" type="submit">
                  Sign out
                </button>
              </form>
            </>
          ) : (
            <Link className="member-email" href="/login">Sign in</Link>
          )}
        </div>
      </header>

      <RecipeCollection
        key={params.q ?? ""}
        availableBadges={availableBadges}
        recipes={recipes}
        archivedRecipes={archivedRecipes}
        query={params.q ?? ""}
        showAll={params.all === "1"}
        canEdit={user !== null}
      />
    </main>
  );
}
