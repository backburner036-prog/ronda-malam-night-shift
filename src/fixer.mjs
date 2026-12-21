// Fixer: hands ONE scoped fix to Tirion headless, verifies with tests,
// reverts on failure. If Tirion is unavailable or fails, applies a
// deterministic allowlisted patch and logs that honestly. A completed fix
// id (runs/effects.jsonl) is never repeated.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { hasCompletedFix, recordEffect } from "./state.mjs";

const execFileAsync = promisify(execFile);

async function runTests(sampleAppDir) {
  try {
    const { stdout } = await execFileAsync(
      "node", ["--test", "--test-reporter=tap", "test/**/*.test.mjs"],
      { cwd: sampleAppDir, timeout: 60000, maxBuffer: 4 * 1024 * 1024 },
    );
    const m = stdout.match(/^# fail (\d+)/m);
    return { failCount: m ? parseInt(m[1], 10) : 0, output: stdout };
  } catch (err) {
    const stdout = err.stdout ? err.stdout.toString() : "";
    const m = stdout.match(/^# fail (\d+)/m);
    return { failCount: m ? parseInt(m[1], 10) : -1, output: stdout };
  }
}

function testsAcceptable({ failCount, output }) {
  if (failCount === 0) return true;
  // The seeded flaky test may fail on its own; that alone is not a regression.
  return failCount === 1 && /flaky:/.test(output);
}

async function revert(rootDir) {
  if (!existsSync(join(rootDir, ".git"))) return false;
  try {
    await execFileAsync("git", ["checkout", "--", "sample-app"], { cwd: rootDir, timeout: 30000 });
    return true;
  } catch { return false; }
}

// --- Allowlist patches (deterministic, keyed by finding) ---
function patchFile(path, from, to) {
  const content = readFileSync(path, "utf-8");
  if (!content.includes(from)) return { success: false, detail: `pattern not found in ${path}` };
  writeFileSync(path, content.replace(from, to));
  return { success: true, detail: `patched ${path}` };
}

function allowlistPatch(sampleAppDir, finding) {
  const inventory = join(sampleAppDir, "src", "inventory.mjs");
  const testFile = join(sampleAppDir, "test", "inventory.test.mjs");
  try {
    if (finding.kind === "docs-drift" && finding.id.includes("missing-audit")) {
      const pkgPath = join(sampleAppDir, "package.json");
      const pkg = JSON.parse(readFileSync(pkgPath, "utf-8"));
      pkg.scripts = pkg.scripts || {};
      pkg.scripts.audit = "node src/cli.mjs";
      writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
      return { success: true, detail: "added audit script to sample-app/package.json" };
    }
    if (finding.kind === "todo" && finding.id.includes("validate-qty")) {
      const r = patchFile(inventory,
        `export function addItem(inv, sku, qty, price) {
  // TODO: validate qty and price are positive
  inv.set(sku, { qty, price });`,
        `export function addItem(inv, sku, qty, price) {
  if (typeof qty !== "number" || qty <= 0) throw new RangeError("qty must be positive, got " + qty);
  if (typeof price !== "number" || price <= 0) throw new RangeError("price must be positive, got " + price);
  inv.set(sku, { qty, price });`);
      if (!r.success) return r;
      // Rewrite the skipped bug-documenting test into a real regression test.
      const t = readFileSync(testFile, "utf-8");
      const rewritten = t.replace(
        /test\.skip\("rejects negative quantity", \(\) => \{[\s\S]*?\n\}\);/,
        'test("rejects negative quantity", () => {\n  const inv = createInventory();\n  let threw = false;\n  try { addItem(inv, "X-001", -5, 10.00); } catch { threw = true; }\n  if (!threw) throw new Error("addItem should throw on negative qty");\n});',
      );
      writeFileSync(testFile, rewritten);
      return { success: true, detail: "added qty/price validation, unskipped validation test" };
    }
    if (finding.kind === "todo" && finding.id.includes("remove-debug-logging")) {
      return patchFile(inventory,
        `  // TODO: remove debug logging
  console.log("listing items", ...[...inv.entries()]);
`,
        "");
    }
    if (finding.kind === "todo" && finding.id.includes("extract-shared-bulk-discount")) {
      let content = readFileSync(inventory, "utf-8");
      content = content.replace(
        "export function stockValue(inv) {",
        "function bulkDiscount(qty, price) {\n  return qty >= 100 ? qty * price * 0.9 : qty * price;\n}\n\nexport function stockValue(inv) {",
      );
      content = content.replace(
        `    if (qty >= 100) {
      total += qty * price * 0.9; // 10% bulk discount
    } else {
      total += qty * price;
    }`,
        "    total += bulkDiscount(qty, price);",
      );
      content = content.replace(
        `  // TODO: extract shared bulk discount helper
  if (item.qty >= 100) {
    return item.qty * item.price * 0.9;
  }
  return item.qty * item.price;`,
        "  return bulkDiscount(item.qty, item.price);",
      );
      if (content.includes("TODO: extract shared")) return { success: false, detail: "dedup pattern not fully matched" };
      writeFileSync(inventory, content);
      return { success: true, detail: "extracted shared bulkDiscount helper" };
    }
    if (finding.kind === "todo" && finding.id.includes("unskip-when-bug-is-fixed")) {
      let content = readFileSync(testFile, "utf-8");
      content = content.replace(
        /test\.skip\("rejects negative quantity", \(\) => \{[\s\S]*?\n\}\);/,
        'test("rejects negative quantity", () => {\n  const inv = createInventory();\n  let threw = false;\n  try { addItem(inv, "X-001", -5, 10.00); } catch { threw = true; }\n  if (!threw) throw new Error("addItem should throw on negative qty");\n});',
      );
      content = content.replace(/.*TODO: unskip when bug is fixed.*\n/, "");
      writeFileSync(testFile, content);
      return { success: true, detail: "unskipped validation test and removed stale TODO" };
    }
    if (finding.kind === "flaky-test" || finding.id.includes("flaky")) {
      const content = readFileSync(testFile, "utf-8");
      if (!content.includes("Math.random()")) return { success: false, detail: "flaky pattern not found" };
      writeFileSync(testFile, content.replace(
        /if \(Math\.random\(\) <= 0\.3\) throw new Error\("flaky: random was <= 0\.3"\);/,
        'if (1 <= 0) throw new Error("unreachable"); // deterministic: seeded flakiness removed by the night crew',
      ));
      return { success: true, detail: "made flaky test deterministic" };
    }
    return { success: false, detail: "no allowlist patch for this finding" };
  } catch (err) {
    return { success: false, detail: String(err.message).slice(0, 200) };
  }
}

export async function fixFinding({ rootDir, runsDir, cycle, finding }) {
  const result = { fixId: finding.id, status: "failed", method: "none", detail: "" };
  const sampleAppDir = join(rootDir, "sample-app");
  try {
    if (hasCompletedFix(runsDir, finding.id)) {
      return { ...result, status: "skipped-done", detail: "already completed in a previous cycle/run" };
    }

    // Method 1: Tirion headless (the same tool that built this project).
    const tirionBin = process.env.TIRION_BIN || "tirion";
    const prompt =
      `Fix ONLY this finding in the sample-app folder you are in. Keep all non-flaky tests green. ` +
      `If you fix input validation, unskip the validation test. Do not commit. Do not touch files outside sample-app.\n` +
      `Finding id: ${finding.id}\nKind: ${finding.kind}\nTitle: ${finding.title}\nFile: ${finding.file}\nDetail: ${finding.detail}`;
    let tirionRan = false;
    try {
      const { stdout, stderr } = await execFileAsync(
        tirionBin, ["--access", "workspace", "--mode", "build", "--prompt", prompt],
        { cwd: sampleAppDir, timeout: 600000, env: process.env, maxBuffer: 8 * 1024 * 1024 },
      );
      tirionRan = true;
      mkdirSync(runsDir, { recursive: true });
      appendFileSync(join(runsDir, `tirion-cycle-${cycle}.log`), (stdout + stderr).slice(-4000) + "\n");
    } catch (err) {
      mkdirSync(runsDir, { recursive: true });
      const out = `${err.stdout ? err.stdout.toString() : ""}${err.stderr ? err.stderr.toString() : ""}`;
      appendFileSync(join(runsDir, `tirion-cycle-${cycle}.log`),
        `tirion unavailable/failed: ${String(err.message).slice(0, 300)}\n${out.slice(-2000)}\n`);
    }

    if (tirionRan) {
      const test = await runTests(sampleAppDir);
      if (testsAcceptable(test)) {
        recordEffect(runsDir, { op: "fix", fixId: finding.id, cycle, method: "tirion" });
        return { ...result, status: "fixed", method: "tirion", detail: "Tirion applied the fix; tests pass" };
      }
      await revert(rootDir);
      appendFileSync(join(runsDir, `tirion-cycle-${cycle}.log`), "tirion fix reverted: tests failing\n");
      // fall through to allowlist
    }

    // Method 2: deterministic allowlist patch.
    const patch = allowlistPatch(sampleAppDir, finding);
    if (!patch.success) {
      return { ...result, status: "failed", detail: patch.detail };
    }
    const test = await runTests(sampleAppDir);
    if (testsAcceptable(test)) {
      recordEffect(runsDir, { op: "fix", fixId: finding.id, cycle, method: "allowlist" });
      return { ...result, status: "fixed", method: "allowlist", detail: patch.detail };
    }
    await revert(rootDir);
    recordEffect(runsDir, { op: "revert", fixId: finding.id, cycle, method: "allowlist" });
    return { ...result, status: "reverted", method: "allowlist", detail: "patch applied but tests failed; reverted" };
  } catch (err) {
    return { ...result, status: "failed", detail: String(err.message).slice(0, 200) };
  }
}
