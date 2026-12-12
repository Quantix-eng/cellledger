// Pure admin credential check: no Next.js import, so it is unit-tested with node --test.
// Both values are compared through SHA-256 digests with a constant-time comparison.
import { createHash, timingSafeEqual } from "node:crypto";

const digest = (s: string) => createHash("sha256").update(s).digest();

export function credentialsMatch(
  env: Record<string, string | undefined>,
  username: string,
  password: string,
): boolean {
  const expectedPassword = env.ADMIN_PASSWORD;
  if (!expectedPassword || !password) return false;
  const expectedUser = env.ADMIN_USERNAME || "admin";
  const userOk = timingSafeEqual(digest(username), digest(expectedUser));
  const passOk = timingSafeEqual(digest(password), digest(expectedPassword));
  return userOk && passOk;
}
