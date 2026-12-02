import Link from "next/link";
import { notFound } from "next/navigation";
import { signOutAction } from "@/app/actions";
import {
  ArchiveRecipeForm,
  EditRecipeForm,
  RestoreRecipeForm,
} from "@/components/recipe-forms";
import { RecipeBadges } from "@/components/recipe-badges";
import { RecipePreparationVersion } from "@/components/recipe-preparation-version";
import { RecipeSourceLink } from "@/components/recipe-source-link";
import { getAvailableBadges } from "@/lib/app-settings";
import { getDatabase } from "@/lib/database";
import { createRecipeLibrary } from "@/lib/recipe-library";
import { createSqliteRecipeStore } from "@/lib/sqlite-recipe-store";
import { currentUser } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function RecipePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id: recipeId }, user] = await Promise.all([params, currentUser()]);
  const db = getDatabase();
  const library = createRecipeLibrary(createSqliteRecipeStore(db));
  const recipe = await library.findById({ recipeId });
  if (!recipe) notFound();
  const availableBadges = getAvailableBadges(db);

  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="wordmark" href="/">RecipeRepo</Link>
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

      <article className="recipe-detail">
        <header className="recipe-detail-heading">
          {recipe.archivedAt && <span className="pill">Archived recipe</span>}
          <h1>{recipe.title}</h1>
          {recipe.sourceUrl && (
            <p className="recipe-detail-source">
              <RecipeSourceLink sourceUrl={recipe.sourceUrl} />
            </p>
          )}
        </header>

        <RecipeBadges
          recipe={recipe}
          availableBadges={availableBadges}
          canEdit={user !== null}
        />

        <RecipePreparationVersion
          recipe={recipe}
          canEdit={user !== null}
        />

        {user && (
          <div className="recipe-detail-actions">
            {recipe.archivedAt ? (
              <RestoreRecipeForm recipeId={recipe.id} />
            ) : (
              <ArchiveRecipeForm recipeId={recipe.id} recipeTitle={recipe.title} />
            )}
            <details className="edit-details">
              <summary>Correct this recipe</summary>
              <EditRecipeForm
                recipe={recipe}
                availableBadges={availableBadges}
              />
            </details>
          </div>
        )}
      </article>
    </main>
  );
}
