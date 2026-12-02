import { randomUUID } from "node:crypto";

export function importSupabaseExport(db, dump) {
  if (!Array.isArray(dump.users) || !Array.isArray(dump.recipes)) {
    throw new Error("Export must contain users and recipes arrays.");
  }

  const duplicateSources = [];
  let importedUsers = 0;
  let importedRecipes = 0;

  db.transaction(() => {
    for (const sourceUser of dump.users) {
      const id = String(sourceUser.id ?? randomUUID());
      const email = String(sourceUser.email ?? `legacy-${id}@invalid.local`).trim().toLowerCase();
      const baseName = String(sourceUser.username ?? email.split("@")[0])
        .normalize("NFKC")
        .replace(/[^\p{L}\p{N}_. -]/gu, "")
        .trim()
        .slice(0, 40) || "Cook";
      let username = baseName;
      let suffix = 2;
      while (
        db.prepare("SELECT 1 FROM users WHERE username = ? COLLATE NOCASE").get(username)
      ) {
        const suffixText = ` ${suffix++}`;
        username = `${baseName.slice(0, 40 - suffixText.length)}${suffixText}`;
      }
      const existing = db.prepare("SELECT id FROM users WHERE id = ?").get(id);
      if (existing) continue;
      db.prepare(
        `INSERT INTO users(id, username, email, password_hash, created_at)
         VALUES (?, ?, ?, 'reset-required', ?)`,
      ).run(
        id,
        username,
        email,
        String(sourceUser.createdAt ?? new Date().toISOString()),
      );
      importedUsers += 1;
    }

    let fallbackUser = db.prepare("SELECT id FROM users ORDER BY created_at LIMIT 1")
      .get()?.id;
    if (!fallbackUser && dump.recipes.length) {
      fallbackUser = randomUUID();
      db.prepare(
        `INSERT INTO users(id, username, email, password_hash, created_at)
         VALUES (?, 'Legacy cook', 'legacy-cook@invalid.local', 'reset-required', ?)`,
      ).run(fallbackUser, new Date().toISOString());
      importedUsers += 1;
    }

    const insertRecipe = db.prepare(
      `INSERT OR IGNORE INTO recipes (
         id, created_by, title, ingredients, method, source_url, badges,
         preparation_steps, archived_at, created_at, updated_at
       ) VALUES (
         @id, @created_by, @title, @ingredients, @method, @source_url, @badges,
         @preparation_steps, @archived_at, @created_at, @updated_at
       )`,
    );
    for (const sourceRecipe of dump.recipes) {
      const id = String(sourceRecipe.id ?? randomUUID());
      const title = String(sourceRecipe.title ?? "").trim();
      if (!title) continue;
      const createdBy = String(sourceRecipe.createdBy ?? fallbackUser);
      if (!db.prepare("SELECT 1 FROM users WHERE id = ?").get(createdBy)) continue;
      const sourceUrl = sourceRecipe.sourceUrl ? String(sourceRecipe.sourceUrl) : null;
      const duplicateSource = sourceUrl && db.prepare(
        "SELECT id FROM recipes WHERE source_url = ?",
      ).get(sourceUrl);
      if (duplicateSource) duplicateSources.push({ title, sourceUrl });

      const result = insertRecipe.run({
        id,
        created_by: createdBy,
        title,
        ingredients: JSON.stringify(Array.isArray(sourceRecipe.ingredients)
          ? sourceRecipe.ingredients
          : []),
        method: JSON.stringify(Array.isArray(sourceRecipe.method) ? sourceRecipe.method : []),
        source_url: duplicateSource ? null : sourceUrl,
        badges: JSON.stringify(Array.isArray(sourceRecipe.badges) ? sourceRecipe.badges : []),
        preparation_steps: sourceRecipe.preparationSteps == null
          ? null
          : JSON.stringify(sourceRecipe.preparationSteps),
        archived_at: sourceRecipe.archivedAt ?? null,
        created_at: String(sourceRecipe.createdAt ?? new Date().toISOString()),
        updated_at: String(sourceRecipe.updatedAt ?? new Date().toISOString()),
      });
      if (result.changes) importedRecipes += 1;
    }

    const badges = new Set(
      Array.isArray(dump.availableBadges)
        ? dump.availableBadges.map((badge) => String(badge).trim().toLowerCase()).filter(Boolean)
        : [],
    );
    db.prepare(
      `INSERT INTO app_settings(key, value) VALUES ('available_badges', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    ).run(JSON.stringify([...badges].sort()));
  })();

  return { importedUsers, importedRecipes, duplicateSources };
}
