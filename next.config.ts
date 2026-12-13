import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pages are built from public/reports.json at build time (see lib/reports.ts).
  // No page runs a scan: scans are offline Python jobs (scripts/).
  poweredByHeader: false,
  // lib/reports.ts keeps its read out of automatic tracing (it would pull the whole repo in).
  // Routes that read reports.json at request time get exactly that one file:
  // the admin (dynamic, behind a session) and the home page (revalidated for the "Contacted" status).
  outputFileTracingIncludes: {
    "/admin": ["./public/reports.json"],
    "/admin/**": ["./public/reports.json"],
    "/api/admin/**": ["./public/reports.json"],
    "/": ["./public/reports.json", "./public/literature_trend.json"],
    "/dashboard": ["./public/reports.json"],
    "/editors": ["./public/reports.json"],
    "/report/[id]": ["./public/reports.json", "./public/descendants.json"],
    "/methodology": ["./public/reports.json", "./public/descendants.json"],
    "/api/audit": ["./public/reports.json"],
    "/api/v1/check": ["./public/reports.json", "./data/cell_lines_db.json", "./data/literature_counts.json"],
    "/api/citing/[id]": ["./public/reports.json", "./public/descendants.json"],
  },
  async redirects() {
    // The cell line check moved from /cell-check: keep old links working.
    return [{ source: "/cell-check", destination: "/cell-line-check", permanent: true }];
  },
};

export default nextConfig;
