// Static JSON index for the cell line check, built once at build time from data/cell_lines_db.json.
// Served as a file: no scan or heavy work runs on request (CLAUDE.md 11.2).
import { loadCellIndex } from "@/lib/cell-lines";

export const dynamic = "force-static";

export function GET() {
  const r = loadCellIndex();
  // A broken database is reported as data, so the page can show an explicit error state.
  return Response.json(r.state === "ok" ? r.data : { index_version: 0, error: r.reason });
}
