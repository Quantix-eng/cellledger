// public/reports.json (the offline scan) + the reports visitors added. Server only.
import "server-only";
import { loadReports, withLive, type ReportsState } from "@/lib/reports";
import { liveReports } from "./store";

export async function loadMergedReports(): Promise<ReportsState> {
  const r = loadReports();
  if (r.state !== "ok") return r;
  return { state: "ok", data: withLive(r.data, await liveReports()) };
}
