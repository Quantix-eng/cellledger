// Reads the two optional scan outputs next to reports.json (server side only, prerendered pages):
//   public/descendants.json      papers citing each report   (scripts/citation_descendants.py)
//   public/literature_trend.json yearly mentions of two lines (scripts/literature_trend.py)
//   public/census.json           engine detections over 2025-2026 PMC open access (scripts/census.py)
// Same rules as lib/reports.ts: validated on load, explicit state, never stale data shown as current.
import "server-only";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { cache } from "react";
import { readOnce } from "./file-memo";
import type { z } from "zod";
import {
  CENSUS_SCHEMA_VERSION, censusFile, DESCENDANTS_SCHEMA_VERSION, descendantsFile, TREND_SCHEMA_VERSION, trendFile,
  type CensusFile, type DescendantsFile, type TrendFile,
} from "./schemas";

export type FileState<T> = { state: "ok"; data: T } | { state: "missing" } | { state: "invalid"; reason: string };

function load<T>(file: string, envVar: string, version: number, schema: z.ZodType<T>): FileState<T> {
  const p = process.env[envVar] || path.join(process.cwd(), "public", file);
  return readOnce(`extras:${p}`, () => read(file, p, version, schema));
}

function read<T>(file: string, p: string, version: number, schema: z.ZodType<T>): FileState<T> {
  if (!existsSync(/*turbopackIgnore: true*/ p)) return { state: "missing" };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(/*turbopackIgnore: true*/ p, "utf-8"));
  } catch {
    return { state: "invalid", reason: `${file} is not valid JSON.` };
  }
  const v = (raw as { schema_version?: unknown })?.schema_version;
  if (v !== version) return { state: "invalid", reason: `${file}: schema version ${String(v)} found, ${version} expected.` };
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { state: "invalid", reason: `${file}: ${first.path.join(".")}: ${first.message}` };
  }
  return { state: "ok", data: parsed.data };
}

export const loadDescendants = cache(
  (): FileState<DescendantsFile> =>
    load("descendants.json", "CELLLEDGER_DESCENDANTS_PATH", DESCENDANTS_SCHEMA_VERSION, descendantsFile),
);

export const loadTrend = cache(
  (): FileState<TrendFile> => load("literature_trend.json", "CELLLEDGER_TREND_PATH", TREND_SCHEMA_VERSION, trendFile),
);

export const loadCensus = cache(
  (): FileState<CensusFile> => load("census.json", "CELLLEDGER_CENSUS_PATH", CENSUS_SCHEMA_VERSION, censusFile),
);
