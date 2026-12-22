import { mkdirSync, writeFileSync, readFileSync, existsSync, appendFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { nowIso } from "./nowIso.mjs";

export function ensureDir(dir) {
  mkdirSync(dir, { recursive: true });
}

export function appendLog(runsDir, line) {
  ensureDir(runsDir);
  const logPath = join(runsDir, "night-shift.log");
  const iso = nowIso();
  const fullLine = `${iso} ${line}\n`;
  appendFileSync(logPath, fullLine);
  try { writeFileSync(join(runsDir, "heartbeat.json"), JSON.stringify({ at: iso, pid: process.pid, lastLine: line })); } catch {}
  console.log(fullLine.trim());
  return fullLine.trim();
}

export function appendJsonl(file, obj) {
  ensureDir(dirname(file));
  const line = JSON.stringify(obj) + "\n";
  appendFileSync(file, line);
}

export function readJsonl(file) {
  const entries = [];
  if (!existsSync(file)) return entries;
  const lines = readFileSync(file, "utf-8").split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === "") continue;
    try {
      entries.push(JSON.parse(trimmed));
    } catch {
      // skip corrupt lines
    }
  }
  return entries;
}

// nowIso is re-exported for convenience
export { nowIso } from "./nowIso.mjs";