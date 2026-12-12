// Public side of the contact store: only WHICH studies were e-mailed for real (status "sent").
// Never the address. Any store problem gives an empty set, so the public status falls back to
// "Detected": a study is never shown as contacted without a recorded send (CLAUDE.md section 12).
import "server-only";
import { allContacts, storeKind } from "./store";

export async function contactedIds(): Promise<Set<string>> {
  if (storeKind() === "none") return new Set();
  try {
    const all = await allContacts();
    return new Set(Object.values(all).filter((r) => r.status === "sent").map((r) => r.id));
  } catch {
    return new Set();
  }
}
