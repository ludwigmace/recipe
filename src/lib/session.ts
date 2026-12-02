import { cookies } from "next/headers";
import { getDatabase } from "./database";
import { createAuthService, type AuthUser } from "./auth";

export const SESSION_COOKIE_NAME = "recipe_session";
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export async function currentUser(): Promise<AuthUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return createAuthService(getDatabase()).getUserForSession(token);
}

export async function startSession(userId: string): Promise<void> {
  const token = createAuthService(getDatabase()).createSession(userId);
  const secureCookie = process.env.SESSION_COOKIE_SECURE === undefined
    ? process.env.NODE_ENV === "production"
    : process.env.SESSION_COOKIE_SECURE === "true";
  (await cookies()).set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookie,
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function endSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) createAuthService(getDatabase()).revokeSession(token);
  cookieStore.delete(SESSION_COOKIE_NAME);
}
