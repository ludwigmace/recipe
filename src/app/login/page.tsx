import { AuthPanel } from "@/components/auth-panel";
import { createAuthService } from "@/lib/auth";
import { getDatabase } from "@/lib/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const usernames = createAuthService(getDatabase())
    .listUsers()
    .map((user) => user.username);
  const nextPath = params.next?.startsWith("/") && !params.next.startsWith("//")
    ? params.next
    : "/";

  return <AuthPanel usernames={usernames} nextPath={nextPath} />;
}
