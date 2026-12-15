import { kvs } from "@forge/kvs";
import { getConfig } from "./lib/config";
import { startRun } from "./pipeline";

const LAST_RUN_KEY = "schedule:lastRunAt";

// Hourly tick: starts a cycle when the configured cadence falls due
// (settings: schedule.intervalHours, default ~daily).
export async function tick() {
  const config = await getConfig();
  if (!config.schedule?.enabled || !config.jiraProjectKey) return { skipped: true };

  const intervalMs = Math.max(4, Number(config.schedule?.intervalHours) || 20) * 3600 * 1000;
  const now = Date.now();
  const last = await kvs.get(LAST_RUN_KEY);
  if (last && now - Number(last) < intervalMs) return { skipped: true, reason: "not due" };

  await kvs.set(LAST_RUN_KEY, String(now));
  const started = await startRun({ accountId: "scheduler", asApp: true });
  return { started };
}
