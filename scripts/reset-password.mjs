import Database from "better-sqlite3";
import { stdin } from "node:process";
import path from "node:path";
import { hashPassword } from "../src/lib/password-hash.mjs";
import { initializeDatabase } from "../src/lib/schema.mjs";

const username = process.argv[2]?.trim();
if (!username) {
  console.error("Usage: read -s -p 'New password or PIN: ' PASSWORD; printf '%s' \"$PASSWORD\" | npm run admin:reset-password -- <username>");
  process.exit(2);
}

const chunks = [];
for await (const chunk of stdin) chunks.push(Buffer.from(chunk));
const password = Buffer.concat(chunks).toString("utf8").replace(/\r?\n$/, "");
if (password.length < 4 || password.length > 128) {
  console.error("Use a password or PIN between 4 and 128 characters.");
  process.exit(2);
}

const filename = path.resolve(
  process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "recipes.sqlite"),
);
const db = new Database(filename);
try {
  initializeDatabase(db);
  const user = db.prepare(
    "SELECT id, username FROM users WHERE username = ? COLLATE NOCASE",
  ).get(username);
  if (!user) {
    console.error(`No account found for "${username}".`);
    process.exitCode = 1;
  } else {
    db.transaction(() => {
      db.prepare("UPDATE users SET password_hash = ? WHERE id = ?")
        .run(hashPassword(password), user.id);
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
      db.prepare("DELETE FROM login_attempts WHERE username = ?")
        .run(user.username.toLocaleLowerCase());
    })();
    console.log(`Password reset for ${user.username}; their existing sessions were revoked.`);
  }
} finally {
  db.close();
}
