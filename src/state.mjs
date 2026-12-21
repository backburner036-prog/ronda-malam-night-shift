import { mkdirSync, writeFileSync, readFileSync, existsSync, appendFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { nowIso } from "./nowIso.mjs";
import { readJsonl } from "./log.mjs";

export function loadState(runsDir) {
  const statePath = join(runsDir, "state.json");
  if (!existsSync(statePath)) {
    return { startedAt: null, finishedAt: null, cyclesCompleted: 0, lastCycleStartedAt: null, resumedCount: 0 };
  }
  try {
    const raw = readFileSync(statePath, "utf-8");
    return JSON.parse(raw);
  } catch {
    return { startedAt: null, finishedAt: null, cyclesCompleted: 0, lastCycleStartedAt: null, resumedCount: 0 };
  }
}

export function saveState(runsDir, state) {
  mkdirSync(runsDir, { recursive: true });
  const statePath = join(runsDir, "state.json");
  const tmpPath = statePath + ".tmp";
  writeFileSync(tmpPath, JSON.stringify(state, null, 2));
  try {
    renameSync(tmpPath, statePath);
  } catch {
    // if rename fails (e.g. cross-device), try unlink then write
    try { rmSync(tmpPath); } catch {}
    writeFileSync(statePath, JSON.stringify(state, null, 2));
  }
}

export function completedFixIds(runsDir) {
  const effectsPath = join(runsDir, "effects.jsonl");
  if (!existsSync(effectsPath)) return new Set();
  const entries = readJsonl(effectsPath);
  const fixIds = new Set();
  for (const entry of entries) {
    if (entry.op === "fix" && entry.fixId !== undefined) {
      fixIds.add(entry.fixId);
    }
  }
  return fixIds;
}

export function recordEffect(runsDir, effect) {
  mkdirSync(runsDir, { recursive: true });
  const effectsPath = join(runsDir, "effects.jsonl");
  const obj = { ...effect, at: nowIso() };
  const line = JSON.stringify(obj) + "\n";
  appendFileSync(effectsPath, line);
}

export function hasCompletedFix(runsDir, fixId) {
  const ids = completedFixIds(runsDir);
  return ids.has(fixId);
}