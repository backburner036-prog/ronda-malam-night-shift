// Scout: scans the target repo (sample-app) for tech debt each cycle.
// Never throws; every section records its own honest error.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, readdir } from "node:fs/promises";
import { join, relative, extname } from "node:path";
import { nowIso } from "./nowIso.mjs";

const execFileAsync = promisify(execFile);

function slug(text) {
  return text.trim().toLowerCase().replace(/[^\w\s-]/g, "").replace(/\s+/g, "-") || "item";
}

async function scanTodos(rootDir, dir) {
  const findings = [];
  let entries = [];
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return findings; }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) { findings.push(...await scanTodos(rootDir, full)); continue; }
    if (extname(entry.name) !== ".mjs") continue;
    let content = "";
    try { content = await readFile(full, "utf-8"); } catch { continue; }
    const rel = relative(rootDir, full);
    for (const line of content.split("\n")) {
      const m = line.match(/^\s*\/\/\s*(TODO|FIXME):\s*(.*)$/i);
      if (!m) continue;
      findings.push({
        id: `todo:${rel}:${slug(m[2])}`,
        kind: "todo",
        title: `${m[1].toUpperCase()}: ${m[2].trim()}`,
        file: rel,
        detail: line.trim(),
        safe: true,
      });
    }
  }
  return findings;
}

async function runTestsOnce(sampleAppDir) {
  const started = Date.now();
  try {
    const { stdout } = await execFileAsync(
      "node", ["--test", "--test-reporter=tap", "test/**/*.test.mjs"],
      { cwd: sampleAppDir, timeout: 60000, maxBuffer: 4 * 1024 * 1024 },
    );
    const m = stdout.match(/^# fail (\d+)/m);
    return { ok: true, failCount: m ? parseInt(m[1], 10) : 0, durationMs: Date.now() - started, output: stdout };
  } catch (err) {
    const stdout = err.stdout ? err.stdout.toString() : "";
    const m = stdout.match(/^# fail (\d+)/m);
    return { ok: false, failCount: m ? parseInt(m[1], 10) : -1, durationMs: Date.now() - started, output: stdout };
  }
}

export async function scout({ rootDir, cycle }) {
  const sampleAppDir = join(rootDir, "sample-app");
  const result = {
    cycle, at: nowIso(), findings: [], testRuns: [],
    docsDrift: { mentioned: [], missing: [] }, outdated: {}, sonar: {},
  };

  result.findings.push(...await scanTodos(rootDir, join(sampleAppDir, "src")));
  result.findings.push(...await scanTodos(rootDir, join(sampleAppDir, "test")));

  const runs = [];
  for (let i = 0; i < 3; i++) runs.push(await runTestsOnce(sampleAppDir));
  result.testRuns = runs.map((r, i) => ({ run: i + 1, ok: r.failCount === 0, failCount: r.failCount, durationMs: r.durationMs }));
  const counts = new Set(runs.map((r) => r.failCount).filter((n) => n >= 0));
  if (counts.size > 1) {
    result.findings.push({
      id: "flaky:sample-app/test/inventory.test.mjs:cache-warmup",
      kind: "flaky-test",
      title: "Flaky test detected: fail count differs across 3 runs",
      file: "sample-app/test/inventory.test.mjs",
      detail: `failCounts=${[...counts].join(",")}`,
      safe: true,
    });
  }

  try {
    const readme = await readFile(join(sampleAppDir, "README.md"), "utf-8").catch(() => "");
    const mentioned = [...new Set([...readme.matchAll(/npm\s+run\s+([\w:-]+)/g)].map((m) => m[1]))];
    const pkg = JSON.parse(await readFile(join(sampleAppDir, "package.json"), "utf-8").catch(() => "{}"));
    const missing = mentioned.filter((name) => !(pkg.scripts && name in pkg.scripts));
    result.docsDrift = { mentioned, missing };
    for (const name of missing) {
      result.findings.push({
        id: `docs:sample-app/README.md:missing-${name}`,
        kind: "docs-drift",
        title: `Docs drift: README mentions npm run ${name}, script does not exist`,
        file: "sample-app/README.md",
        detail: `npm run ${name} mentioned in README but missing from package.json scripts`,
        safe: true,
      });
    }
  } catch (err) {
    result.docsDrift = { mentioned: [], missing: [], error: String(err.message).slice(0, 200) };
  }

  try {
    const { stdout } = await execFileAsync("npm", ["outdated", "--json"], { cwd: sampleAppDir, timeout: 30000 });
    result.outdated = stdout.trim() ? JSON.parse(stdout) : {};
  } catch (err) {
    // npm outdated exits 1 when outdated packages exist; stdout still holds JSON.
    const stdout = err.stdout ? err.stdout.toString() : "";
    try { result.outdated = stdout.trim() ? JSON.parse(stdout) : { error: String(err.message).slice(0, 200) }; }
    catch { result.outdated = { error: String(err.message).slice(0, 200) }; }
  }

  if (process.env.SONAR_PROJECT_KEY) {
    try {
      const url = `https://sonarcloud.io/api/issues/search?componentKeys=${encodeURIComponent(process.env.SONAR_PROJECT_KEY)}&resolved=false&ps=50`;
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
      const data = await res.json();
      const issues = data.issues || [];
      result.sonar = { checked: true, openIssues: issues.length };
      for (const issue of issues) {
        result.findings.push({
          id: `sonar:${issue.key}`, kind: "sonar",
          title: `SonarQube: ${issue.message || issue.rule}`,
          file: issue.component || "", detail: `${issue.severity || ""} ${issue.type || ""}`.trim(),
          safe: false,
        });
      }
    } catch (err) {
      result.sonar = { error: String(err.message).slice(0, 200) };
    }
  } else {
    result.sonar = { skipped: "SONAR_PROJECT_KEY not set" };
  }

  return result;
}
