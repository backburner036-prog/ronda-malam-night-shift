// Ronda Malam crew runner: an Omega workflow per cycle
// (scout tool -> triager agent -> fix tool -> reporter agent), checkpointed
// after every superstep, with a deterministic fallback so the shift never
// dies because a model endpoint hiccuped. Completed fixes are recorded in
// runs/effects.jsonl and are never repeated after a crash/restart.
import { writeFileSync, renameSync, mkdirSync } from "node:fs";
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
process.on("SIGTERM", () => { stopRequested = true; });
process.on("SIGINT", () => { stopRequested = true; });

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
  return typeof raw === "string" ? raw : JSON.stringify(raw);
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
  saveState(runsDir, state);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function runShift() {
  mkdirSync(runsDir, { recursive: true });
  const state = loadState(runsDir);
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
  saveState(runsDir, state);

  const firstCycle = (state.cyclesCompleted || 0) + 1;
  for (let cycle = firstCycle; cycle <= totalCycles; cycle++) {
    await runCycle(cycle, state);
    if (stopRequested) { appendLog(runsDir, `SHUTDOWN requested after cycle=${cycle}`); break; }
    if (cycle < totalCycles && intervalMs > 0) {
      appendLog(runsDir, `SLEEP cycle=${cycle} nextInMs=${intervalMs}`);
      await sleep(intervalMs);
      if (stopRequested) { appendLog(runsDir, "SHUTDOWN requested during sleep"); break; }
    }
  }

  if (!stopRequested && (state.cyclesCompleted || 0) >= totalCycles) {
    state.finishedAt = nowIso();
    saveState(runsDir, state);
    appendLog(runsDir, `SHIFT_COMPLETE cycles=${state.cyclesCompleted} startedAt=${state.startedAt} finishedAt=${state.finishedAt}`);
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
