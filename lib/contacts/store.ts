// Where the admin's decisions live: which detected studies were e-mailed, dismissed or test-sent.
// Vercel cannot write to public/reports.json at runtime, so this is a small key-value store:
// Upstash Redis (Vercel Marketplace) through its REST API, no SDK.
// Local development without Redis: a JSON file in data/raw/ (gitignored). Never used on Vercel.
import "server-only";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

export const contactRecord = z.object({
  id: z.string(),
  // sent: a real e-mail left through Resend. test: sent to the Resend test inbox only (not "contacted").
  // dismissed: a reviewer decided not to contact (e.g. false positive).
  status: z.enum(["sent", "test", "dismissed"]),
  to: z.string().nullish(),
  to_name: z.string().nullish(),
  recipient_source: z.enum(["extracted", "manual"]).nullish(),
  subject: z.string().nullish(),
  resend_id: z.string().nullish(),
  template_version: z.string().nullish(),
  reason: z.string().nullish(),
  at: z.string(), // ISO time of the decision
});
export type ContactRecord = z.infer<typeof contactRecord>;

const HASH = "cellledger:contacts";
const LOCK = (id: string) => `cellledger:lock:${id}`;
const FAILS = (ip: string) => `cellledger:login-fail:${ip}`;

export class StoreUnavailable extends Error {}

export type Backend = {
  all(): Promise<Record<string, string>>;
  get(id: string): Promise<string | null>;
  put(id: string, value: string): Promise<void>;
  remove(id: string): Promise<void>;
  // Same operations on another named hash (used by lib/audits for the reports added by visitors).
  hall(hash: string): Promise<Record<string, string>>;
  hget(hash: string, id: string): Promise<string | null>;
  hput(hash: string, id: string, value: string): Promise<void>;
  hcount(hash: string): Promise<number>;
  lock(key: string, ttlS: number): Promise<boolean>;
  unlock(key: string): Promise<void>;
  incr(key: string, ttlS: number): Promise<number>;
  peek(key: string): Promise<number>;
  reset(key: string): Promise<void>;
  cacheGet(key: string): Promise<string | null>;
  cacheSet(key: string, value: string, ttlS: number): Promise<void>;
};

// --------------------------------------------------------------------------- Upstash (REST)
function redisEnv() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

function redis(env: { url: string; token: string }): Backend {
  async function cmd<T>(...args: (string | number)[]): Promise<T> {
    let res: Response;
    try {
      res = await fetch(env.url, {
        method: "POST",
        headers: { Authorization: `Bearer ${env.token}`, "Content-Type": "application/json" },
        body: JSON.stringify(args),
        cache: "no-store",
        signal: AbortSignal.timeout(4000),
      });
    } catch {
      throw new StoreUnavailable("The contact store (Upstash Redis) did not answer.");
    }
    const body = (await res.json().catch(() => null)) as { result?: T; error?: string } | null;
    if (!res.ok || !body || body.error) throw new StoreUnavailable(`Contact store error: ${body?.error ?? res.status}`);
    return body.result as T;
  }
  async function hall(hash: string) {
    const flat = (await cmd<string[] | null>("HGETALL", hash)) ?? [];
    const out: Record<string, string> = {};
    for (let i = 0; i + 1 < flat.length; i += 2) out[flat[i]] = flat[i + 1];
    return out;
  }
  return {
    all: () => hall(HASH),
    get: (id) => cmd<string | null>("HGET", HASH, id),
    put: async (id, value) => void (await cmd("HSET", HASH, id, value)),
    remove: async (id) => void (await cmd("HDEL", HASH, id)),
    hall,
    hget: (hash, id) => cmd<string | null>("HGET", hash, id),
    hput: async (hash, id, value) => void (await cmd("HSET", hash, id, value)),
    hcount: async (hash) => Number((await cmd<number | null>("HLEN", hash)) ?? 0),
    lock: async (key, ttl) => (await cmd<string | null>("SET", key, "1", "NX", "EX", ttl)) === "OK",
    unlock: async (key) => void (await cmd("DEL", key)),
    async incr(key, ttl) {
      const n = await cmd<number>("INCR", key);
      if (n === 1) await cmd("EXPIRE", key, ttl);
      return n;
    },
    peek: async (key) => Number((await cmd<string | null>("GET", key)) ?? 0),
    reset: async (key) => void (await cmd("DEL", key)),
    cacheGet: (key) => cmd<string | null>("GET", key),
    cacheSet: async (key, value, ttl) => void (await cmd("SET", key, value, "EX", ttl)),
  };
}

// --------------------------------------------------------------------------- local file (dev only)
const LOCAL_PATH = path.join(process.cwd(), "data", "raw", "admin_contacts.local.json");
const LOCAL_CACHE_PATH = path.join(process.cwd(), "data", "raw", "admin_cache.local.json");
const memory = new Map<string, { n: number; until: number }>();

function readJson(p: string): Record<string, string> {
  if (!existsSync(/*turbopackIgnore: true*/ p)) return {};
  try {
    return JSON.parse(readFileSync(/*turbopackIgnore: true*/ p, "utf-8"));
  } catch {
    throw new StoreUnavailable(`Local store file is not valid JSON: ${p}`);
  }
}

function writeJson(p: string, data: unknown) {
  mkdirSync(path.dirname(p), { recursive: true });
  writeFileSync(/*turbopackIgnore: true*/ p, JSON.stringify(data, null, 1));
}

// Another hash lives in its own file next to the contacts one: data/raw/<name>.local.json (gitignored).
const localPathFor = (hash: string) =>
  hash === HASH ? LOCAL_PATH : path.join(process.cwd(), "data", "raw", `${hash.replace(/[^a-z0-9-]/gi, "_")}.local.json`);

function localFile(): Backend {
  const read = () => readJson(LOCAL_PATH);
  const write = (data: Record<string, string>) => writeJson(LOCAL_PATH, data);
  const live = (key: string) => {
    const e = memory.get(key);
    if (e && e.until < Date.now()) memory.delete(key);
    return memory.get(key);
  };
  return {
    all: async () => read(),
    get: async (id) => read()[id] ?? null,
    put: async (id, value) => write({ ...read(), [id]: value }),
    remove: async (id) => {
      const d = read();
      delete d[id];
      write(d);
    },
    hall: async (hash) => readJson(localPathFor(hash)),
    hget: async (hash, id) => readJson(localPathFor(hash))[id] ?? null,
    hput: async (hash, id, value) => writeJson(localPathFor(hash), { ...readJson(localPathFor(hash)), [id]: value }),
    hcount: async (hash) => Object.keys(readJson(localPathFor(hash))).length,
    async lock(key, ttl) {
      if (live(key)) return false;
      memory.set(key, { n: 1, until: Date.now() + ttl * 1000 });
      return true;
    },
    unlock: async (key) => void memory.delete(key),
    async incr(key, ttl) {
      const e = live(key) ?? { n: 0, until: Date.now() + ttl * 1000 };
      e.n += 1;
      memory.set(key, e);
      return e.n;
    },
    peek: async (key) => live(key)?.n ?? 0,
    reset: async (key) => void memory.delete(key),
    // Local cache entries never expire: delete data/raw/admin_cache.local.json to clear them.
    cacheGet: async (key) => readJson(LOCAL_CACHE_PATH)[key] ?? null,
    cacheSet: async (key, value) => writeJson(LOCAL_CACHE_PATH, { ...readJson(LOCAL_CACHE_PATH), [key]: value }),
  };
}

// --------------------------------------------------------------------------- public API
export type StoreKind = "redis" | "local-file" | "none";

export function storeKind(): StoreKind {
  if (redisEnv()) return "redis";
  return process.env.VERCEL ? "none" : "local-file";
}

export function backend(): Backend {
  const env = redisEnv();
  if (env) return redis(env);
  if (process.env.VERCEL) throw new StoreUnavailable("No contact store configured: add Upstash Redis to the Vercel project.");
  return localFile();
}

function parse(raw: string | null): ContactRecord | null {
  if (!raw) return null;
  const p = contactRecord.safeParse(JSON.parse(raw));
  return p.success ? p.data : null;
}

export async function allContacts(): Promise<Record<string, ContactRecord>> {
  const raw = await backend().all();
  const out: Record<string, ContactRecord> = {};
  for (const [id, v] of Object.entries(raw)) {
    const rec = parse(v);
    if (rec) out[id] = rec;
  }
  return out;
}

export async function getContact(id: string) {
  return parse(await backend().get(id));
}

export async function putContact(rec: ContactRecord) {
  await backend().put(rec.id, JSON.stringify(contactRecord.parse(rec)));
}

export async function removeContact(id: string) {
  await backend().remove(id);
}

/** Short lock so two clicks (or two tabs) never send the same case twice. */
export async function withSendLock<T>(id: string, fn: () => Promise<T>): Promise<T | "locked"> {
  const b = backend();
  if (!(await b.lock(LOCK(id), 120))) return "locked";
  try {
    return await fn();
  } finally {
    await b.unlock(LOCK(id)).catch(() => {});
  }
}

// Login throttle: 8 failures per address per 15 minutes.
export const LOGIN_MAX_FAILS = 8;
const LOGIN_WINDOW_S = 15 * 60;

export async function loginBlocked(ip: string) {
  return (await backend().peek(FAILS(ip))) >= LOGIN_MAX_FAILS;
}
export async function recordLoginFailure(ip: string) {
  await backend().incr(FAILS(ip), LOGIN_WINDOW_S);
}
export async function clearLoginFailures(ip: string) {
  await backend().reset(FAILS(ip));
}

// Contact candidates looked up on Europe PMC, kept 30 days so a slow lookup happens once per paper.
// Private store only: never written to public/ or the repo.
const CANDIDATES = (id: string) => `cellledger:candidates:${id}`;
const CANDIDATES_TTL_S = 30 * 24 * 60 * 60;

export async function cachedCandidates<T>(id: string): Promise<T | null> {
  const raw = await backend().cacheGet(CANDIDATES(id));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function cacheCandidates(id: string, value: unknown) {
  await backend().cacheSet(CANDIDATES(id), JSON.stringify(value), CANDIDATES_TTL_S);
}
