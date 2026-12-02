import { createHash, randomBytes, randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { hashPassword, verifyPassword } from "./password-hash.mjs";

export interface AuthUser {
  id: string;
  username: string;
  email: string;
}

interface UserRow extends AuthUser {
  password_hash: string;
}

const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 8;
const DUMMY_PASSWORD_HASH = hashPassword("not-a-real-password");

function toUser(row: AuthUser): AuthUser {
  return { id: row.id, username: row.username, email: row.email };
}

function normalizedUsername(value: string): string {
  return value.trim();
}

function validateAccount(username: string, email: string, password: string): void {
  if (username.length < 1 || username.length > 40) {
    throw new Error("Username must be between 1 and 40 characters.");
  }
  if (!/^[\p{L}\p{N}_. -]+$/u.test(username)) {
    throw new Error("Use letters, numbers, spaces, dots, underscores, or hyphens in the username.");
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Enter a valid email address.");
  }
  if (password.length < 4 || password.length > 128) {
    throw new Error("Use a password or PIN between 4 and 128 characters.");
  }
}

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createAuthService(
  db: Database.Database,
  now: () => number = Date.now,
) {
  function listUsers(): AuthUser[] {
    return (db.prepare(
      "SELECT id, username, email FROM users ORDER BY username COLLATE NOCASE",
    ).all() as AuthUser[]).map(toUser);
  }

  function register(usernameInput: string, emailInput: string, password: string): AuthUser {
    const username = normalizedUsername(usernameInput);
    const email = emailInput.trim().toLowerCase();
    validateAccount(username, email, password);

    if (db.prepare("SELECT 1 FROM users WHERE username = ? COLLATE NOCASE").get(username)) {
      throw new Error("That username is already registered.");
    }
    if (db.prepare("SELECT 1 FROM users WHERE email = ? COLLATE NOCASE").get(email)) {
      throw new Error("That email address is already registered.");
    }

    const user = { id: randomUUID(), username, email };
    db.prepare(
      "INSERT INTO users(id, username, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
    ).run(user.id, user.username, user.email, hashPassword(password), new Date(now()).toISOString());
    return user;
  }

  function authenticate(usernameInput: string, password: string): AuthUser | null {
    const username = normalizedUsername(usernameInput);
    const normalized = username.toLocaleLowerCase();
    const currentTime = now();
    const attempt = db.prepare(
      "SELECT failed_attempts, window_started_at, locked_until FROM login_attempts WHERE username = ?",
    ).get(normalized) as {
      failed_attempts: number;
      window_started_at: number;
      locked_until: number | null;
    } | undefined;
    if (attempt?.locked_until && attempt.locked_until > currentTime) return null;

    const user = db.prepare(
      "SELECT id, username, email, password_hash FROM users WHERE username = ? COLLATE NOCASE",
    ).get(username) as UserRow | undefined;
    const valid = verifyPassword(password, user?.password_hash ?? DUMMY_PASSWORD_HASH);
    if (valid && user) {
      db.prepare("DELETE FROM login_attempts WHERE username = ?").run(normalized);
      return toUser(user);
    }

    if (attempt && currentTime - attempt.window_started_at < ATTEMPT_WINDOW_MS) {
      const failedAttempts = attempt.failed_attempts + 1;
      const lockedUntil = failedAttempts >= MAX_FAILED_ATTEMPTS
        ? currentTime + ATTEMPT_WINDOW_MS
        : null;
      db.prepare(
        `UPDATE login_attempts SET failed_attempts = ?, locked_until = ?
         WHERE username = ?`,
      ).run(failedAttempts, lockedUntil, normalized);
    } else {
      db.prepare(
        `INSERT INTO login_attempts(username, failed_attempts, window_started_at, locked_until)
         VALUES (?, 1, ?, NULL)
         ON CONFLICT(username) DO UPDATE SET
           failed_attempts = 1, window_started_at = excluded.window_started_at, locked_until = NULL`,
      ).run(normalized, currentTime);
    }
    return null;
  }

  function createSession(userId: string): string {
    const token = randomBytes(32).toString("base64url");
    const createdAt = now();
    db.prepare(
      "INSERT INTO sessions(token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
    ).run(
      tokenHash(token),
      userId,
      createdAt + SESSION_LIFETIME_MS,
      new Date(createdAt).toISOString(),
    );
    return token;
  }

  function getUserForSession(token: string): AuthUser | null {
    const hash = tokenHash(token);
    const row = db.prepare(
      `SELECT users.id, users.username, users.email, sessions.expires_at
       FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE sessions.token_hash = ?`,
    ).get(hash) as (AuthUser & { expires_at: number }) | undefined;
    if (!row) return null;
    if (row.expires_at <= now()) {
      db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hash);
      return null;
    }
    return toUser(row);
  }

  function revokeSession(token: string): void {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash(token));
  }

  function adminResetPassword(usernameInput: string, password: string): void {
    if (password.length < 4 || password.length > 128) {
      throw new Error("Use a password or PIN between 4 and 128 characters.");
    }
    const username = normalizedUsername(usernameInput);
    const user = db.prepare("SELECT id FROM users WHERE username = ? COLLATE NOCASE")
      .get(username) as { id: string } | undefined;
    if (!user) throw new Error(`No account found for "${username}".`);
    const hash = hashPassword(password);
    db.transaction(() => {
      db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hash, user.id);
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
      db.prepare("DELETE FROM login_attempts WHERE username = ?").run(username.toLowerCase());
    })();
  }

  return {
    listUsers,
    register,
    authenticate,
    createSession,
    getUserForSession,
    revokeSession,
    adminResetPassword,
  };
}
