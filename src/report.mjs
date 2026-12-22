// Morning report (Laporan Pagi): honest summary of the night shift,
// as Markdown + a self-contained HTML page with batik kawung pattern and
// a gunungan (wayang mountain) silhouette. No external assets.
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readJsonl } from "./log.mjs";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));

export async function buildReport({ rootDir, runsDir } = {}) {
  const root = rootDir || projectRoot;
  const runs = runsDir || process.env.RONDA_RUNS_DIR || join(root, "runs");
  const cycles = readJsonl(join(runs, "cycles.jsonl"));
  const effects = readJsonl(join(runs, "effects.jsonl"));
  const statePath = join(runs, "state.json");
  const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf-8")) : null;

  const fixed = effects.filter((e) => e.op === "fix");
  const fixedIds = new Set(fixed.map((e) => e.fixId));
  const failed = cycles.filter((c) => c.fixStatus === "failed" || c.fixStatus === "reverted");
  const lastFindings = cycles.length ? cycles[cycles.length - 1].findings || [] : [];
  const needsHuman = lastFindings.filter((id) => !fixedIds.has(id));
  const startedAt = state?.startedAt || (cycles[0]?.startedAt ?? "no run yet");
  const finishedAt = state?.finishedAt || null;
  const cyclesCompleted = state?.cyclesCompleted ?? cycles.length;

  const cleanNote = (note) => {
    try { const parsed = JSON.parse(note); if (parsed && typeof parsed.content === "string") return parsed.content; } catch {}
    return note;
  };
  // --- Markdown ---
  let md = `# Ronda Malam - Morning Report (Laporan Pagi)\n\n`;
  md += `Run window: ${startedAt} to ${finishedAt || "still running"}\n\n`;
  md += `Cycles completed: ${cyclesCompleted}\n\n`;
  if (cycles.length === 0) {
    md += `No cycles recorded yet. Start the shift with \`npm start\`.\n`;
  } else {
    md += `## Cycle summary\n\n| Cycle | Started | Findings | Chosen fix | Status | Method |\n|---|---|---|---|---|---|\n`;
    for (const c of cycles) {
      md += `| ${c.cycle} | ${c.startedAt || ""} | ${(c.findings || []).length} | ${c.chosenFixId || "-"} | ${c.fixStatus || ""} | ${c.fixMethod || ""} |\n`;
    }
    md += `\n## Fixed tonight\n\n`;
    md += fixed.length ? fixed.map((e) => `- ${e.fixId} (cycle ${e.cycle}, via ${e.method || "unknown"}, ${e.at || ""})`).join("\n") + "\n"
      : "_No fixes applied._\n";
    md += `\n## Failed or reverted\n\n`;
    md += failed.length ? failed.map((c) => `- Cycle ${c.cycle}: ${c.chosenFixId || "-"} -> ${c.fixStatus}`).join("\n") + "\n"
      : "_No failures or reverts._\n";
    md += `\n## Needs a human\n\n`;
    md += needsHuman.length ? needsHuman.map((id) => `- ${id}`).join("\n") + "\n"
      : "_All findings from the last cycle have been addressed._\n";
    md += `\n## Cycle notes\n\n`;
    for (const c of cycles) if (c.reportNote) md += `- Cycle ${c.cycle}: ${cleanNote(c.reportNote)}\n`;
  }
  md += `\n${finishedAt ? "Night shift complete. Selamat pagi." : "Run is still ongoing; check back later."}\n`;

  // --- HTML ---
  const rows = cycles.map((c) => `<tr><td>${c.cycle}</td><td>${esc(c.startedAt)}</td><td>${(c.findings || []).length}</td>` +
    `<td class="mono">${esc(c.chosenFixId || "-")}</td><td class="st-${esc(c.fixStatus || "none")}">${esc(c.fixStatus || "")}</td><td>${esc(c.fixMethod || "")}</td></tr>`).join("\n");
  const list = (items, empty) => items.length ? `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>` : `<p class="muted">${empty}</p>`;

  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Ronda Malam - Morning Report</title>
<style>
  body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#14102b;color:#f3ead8}
  .kawung{height:90px;background:#1d1740;overflow:hidden}
  .wrap{max-width:880px;margin:0 auto;padding:24px 20px 48px}
  header{display:flex;gap:20px;align-items:center}
  h1{margin:0;font-size:1.9rem;color:#ffb347}
  h2{color:#ffb347;border-bottom:1px solid #4a3f7a;padding-bottom:6px;margin-top:32px}
  .muted{color:#a99fc4}.mono{font-family:ui-monospace,monospace;font-size:.82rem;word-break:break-all}
  table{width:100%;border-collapse:collapse;margin:12px 0}
  th,td{border:1px solid #4a3f7a;padding:7px 9px;text-align:left;font-size:.9rem;vertical-align:top}
  th{background:#241c4d}
  .st-fixed{color:#7ee787}.st-failed,.st-reverted{color:#ff9d7a}.st-none{color:#a99fc4}
  .card{background:#1d1740;border:1px solid #4a3f7a;border-radius:10px;padding:6px 18px;margin:14px 0}
  li{margin:5px 0}
</style></head><body>
<div class="kawung" aria-hidden="true"><svg width="100%" height="90" xmlns="http://www.w3.org/2000/svg">
<defs><pattern id="kawung" width="72" height="72" patternUnits="userSpaceOnUse">
<g fill="none" stroke="#c98a2d" stroke-width="2" opacity="0.55">
<ellipse cx="36" cy="14" rx="13" ry="20"/><ellipse cx="36" cy="58" rx="13" ry="20"/>
<ellipse cx="14" cy="36" rx="20" ry="13"/><ellipse cx="58" cy="36" rx="20" ry="13"/>
<circle cx="36" cy="36" r="5" fill="#c98a2d" stroke="none"/>
</g></pattern></defs><rect width="100%" height="90" fill="url(#kawung)"/></svg></div>
<div class="wrap">
<header>
<svg width="86" height="120" viewBox="0 0 86 120" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<path d="M43 4 C58 22 70 44 74 74 L78 112 L8 112 L12 74 C16 44 28 22 43 4 Z" fill="#2a2060" stroke="#ffb347" stroke-width="2"/>
<path d="M43 22 C52 34 59 50 62 70 L64 100 L22 100 L24 70 C27 50 34 34 43 22 Z" fill="none" stroke="#c98a2d" stroke-width="1.6"/>
<circle cx="43" cy="52" r="9" fill="none" stroke="#ffb347" stroke-width="1.8"/>
<path d="M30 88 Q43 78 56 88" fill="none" stroke="#ffb347" stroke-width="1.8"/>
<path d="M18 112 Q30 104 43 112 Q56 104 68 112" fill="none" stroke="#c98a2d" stroke-width="1.6"/>
</svg>
<div><h1>Ronda Malam</h1><p class="muted" style="margin:4px 0">Morning Report &middot; Laporan Pagi &middot; the night-watch crew reports for duty</p>
<p>Run window: <strong>${esc(startedAt)}</strong> to <strong>${esc(finishedAt || "still running")}</strong><br>
Cycles completed: <strong>${cyclesCompleted}</strong></p></div>
</header>
<h2>Cycle summary</h2>
${cycles.length ? `<table><thead><tr><th>Cycle</th><th>Started</th><th>Findings</th><th>Chosen fix</th><th>Status</th><th>Method</th></tr></thead><tbody>${rows}</tbody></table>` : `<p class="muted">No cycles recorded yet. Start the shift with npm start.</p>`}
<div class="card"><h2>Fixed tonight</h2>${list(fixed.map((e) => `<span class="mono">${esc(e.fixId)}</span> (cycle ${e.cycle}, via ${esc(e.method || "unknown")})`), "No fixes applied.")}</div>
<div class="card"><h2>Failed or reverted</h2>${list(failed.map((c) => `Cycle ${c.cycle}: <span class="mono">${esc(c.chosenFixId || "-")}</span> -&gt; ${esc(c.fixStatus)}`), "No failures or reverts.")}</div>
<div class="card"><h2>Needs a human</h2>${list(needsHuman.map((id) => `<span class="mono">${esc(id)}</span>`), "All findings from the last cycle have been addressed.")}</div>
<h2>Cycle notes</h2>
${list(cycles.filter((c) => c.reportNote).map((c) => `Cycle ${c.cycle}: ${esc(cleanNote(c.reportNote))}`), "No notes yet.")}
<p class="muted">${finishedAt ? "Night shift complete. Selamat pagi." : "Run is still ongoing; check back later."}</p>
</div></body></html>\n`;

  const reportsDir = join(root, "reports");
  mkdirSync(reportsDir, { recursive: true });
  const mdPath = join(reportsDir, "morning-report.md");
  const htmlPath = join(reportsDir, "morning-report.html");
  writeFileSync(mdPath, md);
  writeFileSync(htmlPath, html);
  return { mdPath, htmlPath };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  buildReport()
    .then((r) => console.log(`Report written: ${r.mdPath} and ${r.htmlPath}`))
    .catch((err) => { console.error("Report failed:", err); process.exitCode = 1; });
}
