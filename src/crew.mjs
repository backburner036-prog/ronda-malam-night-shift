// Ronda Malam crew runner: an Omega workflow per cycle
// (scout tool -> triager agent -> fix tool -> reporter agent), checkpointed
// after every superstep, with a deterministic fallback so the shift never
// dies because a model endpoint hiccuped. Completed fixes are recorded in
// runs/effects.jsonl and are never repeated after a crash/restart.
import { writeFileSync, renameSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, ToolRegistry,
  agentStep, defineWorkflow, inputStep, outputStep, tool, toolStep,
  chatCompletionsModel,
} from "@future-agi/omega-core";
import { nowIso } from "./nowIso.mjs";
import { appendLog, appendJsonl } from "./log.mjs";
import { loadState, saveState, completedFixIds } from "./state.mjs";
import { scout } from "./scout.mjs";
import { fixFinding } from "./fixer.mjs";

const rootDir = dirname(dirname(fileURLToPath(import.meta.url)));
const runsDir = process.env.RONDA_RUNS_DIR || join(rootDir, "runs");
const totalCycles = process.env.RONDA_ONCE === "1" ? 1 : parseInt(process.env.RONDA_CYCLES || "25", 10);
const intervalMs = parseInt(process.env.RONDA_INTERVAL_MS || "900000", 10); // 15 min

let stopRequested = false;
for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, () => {
    stopRequested = true;
    try { appendLog(runsDir, `SIGNAL ${sig} received pid=${process.pid}; will stop after current cycle/sleep`); } catch {}
  });
}
process.on("uncaughtException", (err) => {
  try { appendLog(runsDir, `UNCAUGHT ${String(err && err.stack || err).slice(0, 500)}`); } catch {}
  process.exit(1); // systemd Restart=on-failure resumes from checkpoint/state
});
process.on("unhandledRejection", (err) => {
  try { appendLog(runsDir, `UNHANDLED_REJECTION ${String(err && err.stack || err).slice(0, 500)}`); } catch {}
  process.exit(1);
});

// Per-cycle context shared between workflow steps.
const ctx = { findings: [], triageNote: "", chosenFixId: null, fixStatus: "none", fixMethod: "none" };

const provider = chatCompletionsModel({
  id: "ronda-model",
  baseUrl: process.env.OMEGA_MODEL_BASE_URL || "https://ai-gateway.kilo.ai/api/v1",
  model: process.env.OMEGA_MODEL_ID || "nvidia/nemotron-3.5-lightning:free",
  apiKey: process.env.OMEGA_MODEL_API_KEY || "anonymous",
});

const triagerSpec = {
  id: "triager",
  name: "Triager",
  instructions:
    "You triage tech-debt findings for a night-shift agent crew. Rank by safety and impact, " +
    "pick ONE safe finding (safe=true). Answer with the finding id on the first line, then a " +
    "one-sentence reason. Never invent a finding id.",
  model: provider.id,
  tools: [],
};

const reporterSpec = {
  id: "reporter",
  name: "Reporter",
  instructions:
    "Write a short, honest cycle note for the morning report, plain English, max 80 words: " +
    "what was found, what was fixed or why not. Never claim a fix you were not told about.",
  model: provider.id,
  tools: [],
};

function chooseFinding() {
  const done = completedFixIds(runsDir);
  // Prefer the triager's pick when it names a safe, unfinished finding.
  const firstLine = (ctx.triageNote || "").split("\n")[0].trim();
  const triaged = ctx.findings.find((f) => firstLine.startsWith(f.id) && f.safe && !done.has(f.id));
  if (triaged) return triaged;
  return ctx.findings.find((f) => f.safe && !done.has(f.id)) || null;
}

async function applyChosenFix(cycle) {
  const finding = chooseFinding();
  if (!finding) {
    ctx.chosenFixId = null; ctx.fixStatus = "none"; ctx.fixMethod = "none";
    appendLog(runsDir, `FIX cycle=${cycle} none (no safe unfinished finding)`);
    return { fixId: null, status: "none", method: "none" };
  }
  const result = await fixFinding({ rootDir, runsDir, cycle, finding });
  ctx.chosenFixId = finding.id;
  ctx.fixStatus = result.status;
  ctx.fixMethod = result.method || "none";
  appendLog(runsDir, `FIX cycle=${cycle} id=${finding.id} status=${result.status} method=${ctx.fixMethod}`);
  return { fixId: finding.id, status: result.status, method: ctx.fixMethod, detail: result.detail || "" };
}

const scoutDef = tool({
  name: "scout",
  description: "Scan the target repo for tech debt: TODOs, flaky tests, docs drift, outdated deps, SonarQube issues.",
  inputSchema: { cycle: "number" },
  execute: async ({ cycle }) => {
    const result = await scout({ rootDir, runsDir, cycle });
    ctx.findings = result.findings;
    appendLog(runsDir, `SCOUT cycle=${cycle} findings=${result.findings.length} testRuns=${result.testRuns.map((t) => t.failCount).join(",")}`);
    for (const f of result.findings) appendLog(runsDir, `  finding ${f.id} kind=${f.kind} safe=${f.safe}`);
    return {
      findings: result.findings.map((f) => ({ id: f.id, kind: f.kind, title: f.title, safe: f.safe, file: f.file })),
      docsDrift: result.docsDrift,
      sonar: result.sonar,
    };
  },
});

const fixDef = tool({
  name: "fix",
  description: "Hand one safe fix to Tirion headless (allowlist fallback), verify with tests, record the effect.",
  inputSchema: { cycle: "number" },
  execute: async ({ cycle }) => applyChosenFix(cycle),
});

function buildRunner() {
  const tools = new ToolRegistry();
  tools.register(scoutDef);
  tools.register(fixDef);
  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(provider) });
  return new AgentWorkflowRunner({
    runtime,
    agents: [triagerSpec, reporterSpec],
    onEvent(event) {
      if (event.kind !== "workflow.checkpointed") return;
      try {
        mkdirSync(runsDir, { recursive: true });
        const cp = join(runsDir, "checkpoint.json");
        writeFileSync(cp + ".tmp", JSON.stringify({ workflowRunId: event.workflowRunId, checkpoint: event.checkpoint }, null, 2));
        renameSync(cp + ".tmp", cp);
        appendJsonl(join(runsDir, "checkpoints.jsonl"), {
          at: nowIso(), phase: event.checkpoint.phase,
          superstep: event.checkpoint.superstep, nextNodeIds: event.checkpoint.nextNodeIds,
        });
      } catch { /* checkpoint saver must never kill the shift */ }
    },
  });
}

const workflow = defineWorkflow({
  id: "ronda-malam-cycle",
  name: "Ronda Malam cycle",
  steps: [
    inputStep(),
    toolStep("scout", "scout", { arguments: { cycle: "{{input.cycle}}" } }),
    agentStep("triage", triagerSpec, {
      input: "Findings from the scout step:\n{{nodes.scout.content}}\nPick ONE safe finding to fix this cycle.",
    }),
    toolStep("fix", "fix", { arguments: { cycle: "{{input.cycle}}" } }),
    agentStep("report", reporterSpec, {
      input: "Scout findings:\n{{nodes.scout.content}}\nFix outcome:\n{{nodes.fix.content}}\nWrite the cycle note.",
    }),
    outputStep("final", { inputFrom: "nodes.report.content" }),
  ],
}).workflow;

function stepText(output, nodeId) {
  const step = (output.steps || []).find((s) => s.nodeId === nodeId);
  if (!step) return "";
  const raw = step.output ?? step.toolResult?.content ?? "";
  if (typeof raw === "string") {
    try { const parsed = JSON.parse(raw); if (parsed && typeof parsed.content === "string") return parsed.content; } catch {}
    return raw;
  }
  if (raw && typeof raw.content === "string") return raw.content;
  return JSON.stringify(raw);
}

async function runCycle(cycle, state) {
  const startedAt = nowIso();
  appendLog(runsDir, `CYCLE_START cycle=${cycle} total=${totalCycles}`);
  ctx.findings = []; ctx.triageNote = ""; ctx.chosenFixId = null; ctx.fixStatus = "none"; ctx.fixMethod = "none";
  let reportNote = "";
  let fallback = false;
  try {
    const runner = buildRunner();
    const output = await runner.run(workflow, { input: { cycle } });
    ctx.triageNote = stepText(output, "triage");
    reportNote = stepText(output, "report");
    appendLog(runsDir, `WORKFLOW cycle=${cycle} status=${output.status} supersteps=${output.supersteps}`);
    if (output.status !== "succeeded" && ctx.fixStatus === "none") throw new Error(`workflow status ${output.status}`);
  } catch (err) {
    fallback = true;
    appendLog(runsDir, `WORKFLOW_FALLBACK cycle=${cycle} error=${String(err.message || err).slice(0, 200)}`);
    if (ctx.findings.length === 0) {
      const result = await scout({ rootDir, runsDir, cycle });
      ctx.findings = result.findings;
      appendLog(runsDir, `SCOUT cycle=${cycle} findings=${result.findings.length} (fallback)`);
    }
    if (ctx.fixStatus === "none") await applyChosenFix(cycle);
    reportNote = `Deterministic fallback (model/workflow unavailable): ${ctx.findings.length} findings scanned, ` +
      (ctx.chosenFixId ? `fix ${ctx.chosenFixId} -> ${ctx.fixStatus} via ${ctx.fixMethod}.` : "no safe fix applied.");
  }
  if (!reportNote) {
    reportNote = ctx.chosenFixId
      ? `Fix ${ctx.chosenFixId} -> ${ctx.fixStatus} via ${ctx.fixMethod}.`
      : "No safe fix applied this cycle.";
  }
  appendLog(runsDir, `CYCLE_END cycle=${cycle} fix=${ctx.chosenFixId || "none"} status=${ctx.fixStatus} method=${ctx.fixMethod} fallback=${fallback}`);
  appendJsonl(join(runsDir, "cycles.jsonl"), {
    cycle, startedAt, endedAt: nowIso(),
    findings: ctx.findings.map((f) => f.id),
    chosenFixId: ctx.chosenFixId, fixStatus: ctx.fixStatus, fixMethod: ctx.fixMethod,
    triageNote: ctx.triageNote.slice(0, 500), reportNote: reportNote.slice(0, 500), fallback,
  });
  state.cyclesCompleted = cycle;
  state.lastCycleStartedAt = startedAt;
  state.lastCycleEndedAt = nowIso();
  saveState(runsDir, state);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Sleep in 60s chunks with a timestamped heartbeat, so the run log proves
// continuous liveness between cycles (a silent 15-min gap hid two deaths).
async function sleepWithHeartbeat(cycle, ms) {
  let remaining = ms;
  while (remaining > 0 && !stopRequested) {
    const chunk = Math.min(60000, remaining);
    await sleep(chunk);
    remaining -= chunk;
    if (remaining > 0 && !stopRequested) {
      appendLog(runsDir, `HEARTBEAT cycle=${cycle} pid=${process.pid} nextCycleInMs=${remaining}`);
      try { writeFileSync(join(runsDir, "heartbeat.json"), JSON.stringify({ at: nowIso(), pid: process.pid, cycle, nextCycleInMs: remaining })); } catch {}
    }
  }
}

export async function runShift() {
  mkdirSync(runsDir, { recursive: true });
  const state = loadState(runsDir);
  // Read last heartbeat BEFORE any appendLog (appendLog refreshes it).
  let lastAliveMs = 0;
  try {
    const hbPath = join(runsDir, "heartbeat.json");
    if (existsSync(hbPath)) lastAliveMs = Date.parse(JSON.parse(readFileSync(hbPath, "utf-8")).at) || 0;
  } catch {}
  const gapMs = lastAliveMs ? Date.now() - lastAliveMs : Infinity;
  if (state.startedAt && state.finishedAt && (state.cyclesCompleted || 0) >= totalCycles) {
    // Guard: a supervisor restart after normal completion must not start a
    // brand-new shift and repeat work.
    appendLog(runsDir, `SHIFT_ALREADY_COMPLETE cycles=${state.cyclesCompleted} finishedAt=${state.finishedAt}; exiting without repeating fixes`);
    return;
  }
  if (state.startedAt && !state.finishedAt) {
    state.resumedCount = (state.resumedCount || 0) + 1;
    appendLog(runsDir, `RESUME detected: previous run started ${state.startedAt}, cyclesCompleted=${state.cyclesCompleted || 0}; completed fixes will not be repeated`);
  } else {
    state.startedAt = nowIso();
    state.cyclesCompleted = 0;
    state.resumedCount = 0;
    appendLog(runsDir, `SHIFT_START cycles=${totalCycles} intervalMs=${intervalMs} rootDir=${rootDir}`);
  }
  state.finishedAt = null;
  // Each (re)start opens a new continuous segment; the >=6h unattended
  // requirement is verified against the final segment, not wall-clock
  // since the very first start (which includes dead gaps).
  // A supervisor auto-restart within 5 min of the last heartbeat is the
  // pull-the-plug case: still one continuous unattended segment. A longer
  // dead gap starts a new segment.
  if (!(state.segmentStartedAt && gapMs < 5 * 60000)) state.segmentStartedAt = nowIso();
  appendLog(runsDir, `SEGMENT gapSinceLastHeartbeatMs=${Number.isFinite(gapMs) ? gapMs : "none"} segmentStartedAt=${state.segmentStartedAt}`);
  state.totalCycles = totalCycles;
  state.intervalMs = intervalMs;
  state.pid = process.pid;
  saveState(runsDir, state);
  try { writeFileSync(join(runsDir, "pid"), String(process.pid)); } catch {}
  appendLog(runsDir, `SEGMENT_START at=${state.segmentStartedAt} pid=${process.pid} cyclesCompleted=${state.cyclesCompleted || 0} total=${totalCycles} intervalMs=${intervalMs}`);

  const firstCycle = (state.cyclesCompleted || 0) + 1;
  // Preserve the 15-min cadence across a restart: if the previous cycle
  // ended less than one interval ago, sleep only the remainder instead of
  // skipping the rest of the interval (keeps total unattended duration).
  if (!state.lastCycleEndedAt) {
    try {
      const lines = readFileSync(join(runsDir, "cycles.jsonl"), "utf-8").trim().split("\n");
      state.lastCycleEndedAt = JSON.parse(lines[lines.length - 1]).endedAt;
    } catch {}
  }
  if (firstCycle > 1 && firstCycle <= totalCycles && state.lastCycleEndedAt && intervalMs > 0) {
    const waitMs = intervalMs - (Date.now() - Date.parse(state.lastCycleEndedAt));
    if (waitMs > 1000) {
      appendLog(runsDir, `RESUME_SLEEP cycle=${firstCycle - 1} remainingMs=${waitMs}`);
      await sleepWithHeartbeat(firstCycle - 1, waitMs);
    }
  }
  for (let cycle = firstCycle; cycle <= totalCycles; cycle++) {
    await runCycle(cycle, state);
    if (stopRequested) { appendLog(runsDir, `SHUTDOWN requested after cycle=${cycle}`); break; }
    if (cycle < totalCycles && intervalMs > 0) {
      appendLog(runsDir, `SLEEP cycle=${cycle} nextInMs=${intervalMs}`);
      await sleepWithHeartbeat(cycle, intervalMs);
      if (stopRequested) { appendLog(runsDir, "SHUTDOWN requested during sleep"); break; }
    }
  }

  if (!stopRequested && (state.cyclesCompleted || 0) >= totalCycles) {
    state.finishedAt = nowIso();
    saveState(runsDir, state);
    const segmentMs = state.segmentStartedAt ? Date.parse(state.finishedAt) - Date.parse(state.segmentStartedAt) : 0;
    appendLog(runsDir, `SHIFT_COMPLETE cycles=${state.cyclesCompleted} startedAt=${state.startedAt} segmentStartedAt=${state.segmentStartedAt} finishedAt=${state.finishedAt} segmentDurationMs=${segmentMs} segmentHours=${(segmentMs / 3600000).toFixed(2)}`);
    try {
      const { buildReport } = await import("./report.mjs");
      const paths = await buildReport({ rootDir, runsDir });
      appendLog(runsDir, `REPORT written ${JSON.stringify(paths)}`);
    } catch (err) {
      appendLog(runsDir, `REPORT failed error=${String(err.message || err).slice(0, 200)}`);
    }
  } else {
    saveState(runsDir, state);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runShift().catch((err) => {
    console.error("runShift failed:", err);
    process.exitCode = 1;
  });
}
