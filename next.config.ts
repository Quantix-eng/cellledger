import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pages are built from public/reports.json at build time (see lib/reports.ts).
  // No page runs a scan: scans are offline Python jobs (scripts/).
  poweredByHeader: false,
};

export default nextConfig;
