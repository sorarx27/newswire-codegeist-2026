// Shared constants for the NewsWire Forge app.

export const QUEUE_KEY = "newswire-pipeline";
export const CONFIG_KEY = "config:newsroom";
export const RUN_PREFIX = "run:";
export const RUN_INDEX_KEY = "run:index";
export const MEMORY_INDEX_KEY = "memory:entries";

// Verified against the Forge LLMs model list (December 2026).
export const MODEL_FAST = "claude-haiku-5-5";
export const MODEL_SMART = "claude-sonnet-5";

// One automatic QA revision loop, then a human decides.
export const AUTO_LOOP_LIMIT = 1;

export const STAGES = {
  NEW: "NEW",
  SCOUTING: "SCOUTING",
  TRIAGE: "TRIAGE",
  AWAITING_SELECTION: "AWAITING_SELECTION",
  RESEARCHING: "RESEARCHING",
  VERIFYING: "VERIFYING",
  AWAITING_QA_SIGNOFF: "AWAITING_QA_SIGNOFF",
  WRITING: "WRITING",
  READY_TO_PUBLISH: "READY_TO_PUBLISH",
  FAILED: "FAILED",
};
