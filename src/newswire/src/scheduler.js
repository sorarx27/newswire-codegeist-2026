import { kvs } from "@forge/kvs";
import { getConfig } from "./lib/config";
import { startRun } from "./pipeline";

const LAST_RUN_KEY = "schedule:lastRunAt";
const MIN_INTERVAL_MS = 20 * 3600 * 1000;

// Hourly tick: starts a cycle at most once per ~20h when the daily
// scheduled cycle is enabled in NewsWire settings.
export async function tick() {
  const config = await getConfig();
  if (!config.schedule?.enabled || !config.jiraProjectKey) return { skipped: true };

  const now = Date.now();
  const last = await kvs.get(LAST_RUN_KEY);
  if (last && now - Number(last) < MIN_INTERVAL_MS) return { skipped: true, reason: "not due" };

  await kvs.set(LAST_RUN_KEY, String(now));
  const started = await startRun({ accountId: "scheduler", asApp: true });
  return { started };
}
