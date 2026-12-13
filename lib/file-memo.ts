// The generated files in public/ (reports.json, descendants.json, ...) are read-only on a deployment.
// Dynamic pages (/report/[id], /admin) would otherwise read and validate them on every request:
// in production each file is read once per server instance and kept in memory.
// In development the offline scan can rewrite them, so they are read again on every call.
// (A local `next start` therefore needs a restart after a new scan.)
import "server-only";

const memo = new Map<string, unknown>();

export function readOnce<T>(key: string, read: () => T): T {
  if (process.env.NODE_ENV !== "production") return read();
  if (!memo.has(key)) memo.set(key, read());
  return memo.get(key) as T;
}
