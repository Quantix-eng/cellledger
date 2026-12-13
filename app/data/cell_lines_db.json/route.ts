// Download of the derived register (data/cell_lines_db.json, built by scripts/build_cell_lines_db.py), for
// the "Open data" section of /editors. Read once at build time and served as a static file.
// Licences: Cellosaurus CC BY 4.0; ICLAC v14 CC BY-NC-ND 4.0 (attribution is inside the file's meta).
import { readFileSync } from "node:fs";
import path from "node:path";

export const dynamic = "force-static";

export function GET() {
  const text = readFileSync(path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "cell_lines_db.json"), "utf-8");
  return new Response(text, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'inline; filename="cell_lines_db.json"',
      "Access-Control-Allow-Origin": "*",
    },
  });
}
