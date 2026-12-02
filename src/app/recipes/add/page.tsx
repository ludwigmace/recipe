import { redirect } from "next/navigation";
import { RecipeBuilder } from "@/components/recipe-builder";
import { getAvailableBadges } from "@/lib/app-settings";
import { getDatabase } from "@/lib/database";
import { currentUser } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function AddRecipePage() {
  const user = await currentUser();
  if (!user) redirect("/login?next=%2Frecipes%2Fadd");

  return (
    <RecipeBuilder
      username={user.username}
      availableBadges={getAvailableBadges(getDatabase())}
    />
  );
}
