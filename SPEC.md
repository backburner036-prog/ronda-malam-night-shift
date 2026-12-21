# Ronda Malam — Night Shift entry spec (21 Dec 2026)

Hackathon: WeMakeDevs Night Shift x Sonar x Future AGI. Deadline 23 Dec 2026 23:59 IST
(= 24 Dec 01:29 WIB). Build with Tirion (main tool), run agents on Omega
(@future-agi/omega-core/sdk/memory, never @omega scope). Public repo started during
hackathon, SonarQube Cloud quality gate passing, >=6h unattended run log, pull-the-plug
test, demo video <=3 min, feedback form.

## Project: Ronda Malam (the night-watch crew)
Indonesian "ronda malam" = the neighbourhood night watch. A small Omega agent crew
that takes the night shift on a real repo: it scouts for tech debt, triages it,
hands one safe fix per cycle to Tirion headless, verifies with tests, and leaves a
morning report (Laporan Pagi) a human can trust.

Target repo: the bundled `sample-app/` (a small inventory CLI library with real,
seeded tech debt: missing input validation, duplicated logic, a flaky test, TODOs,
docs drift) plus Ronda's own code. SonarQube issues are read via the public
SonarQube Cloud API when SONAR_PROJECT_KEY is set; absence is logged, not faked.

## Crew (Omega workflow per cycle)
1. Scout (tool step): npm outdated, TODO/FIXME scan, run sample-app tests 3x
   (flaky detection), docs-drift check (README commands vs package.json scripts),
   optional SonarQube Cloud open issues.
2. Triager (agent step, LLM): ranks findings, picks ONE safe fix, explains why.
3. Fixer (tool step): hands the scoped fix to `tirion --prompt` in sample-app
   (timeout-guarded), then runs tests; on failure reverts the change and logs it.
   If Tirion is unavailable, applies a deterministic allowlisted safe fix and
   logs that honestly. Idempotency: every completed fix id is appended to
   runs/effects.jsonl; a restarted process never redoes a completed fix.
4. Reporter (agent step, LLM): writes the cycle entry for the morning report.

## Durability
- Omega workflow checkpoint saver writes runs/checkpoint.json (tmp+rename) after
  every superstep; checkpoints.jsonl keeps history.
- runs/state.json: cycle count, completed fix ids, started/finished timestamps.
- Pull-the-plug: kill -9 mid-cycle, restart `npm start` -> resumes from state,
  completed fixes are skipped (proven by effects.jsonl), log shows RESUME line.
- Timestamped human log runs/night-shift.log + machine log runs/cycles.jsonl.

## Run plan
Cycle every 15 minutes, 25 cycles = 6h15m unattended. Model: any OpenAI-compatible
endpoint via env (OMEGA_MODEL_BASE_URL, OMEGA_MODEL_ID, OMEGA_MODEL_API_KEY optional);
default keyless free gateway. No secrets in repo; .env.example only.

## Morning report
reports/morning-report.md + reports/morning-report.html (batik kawung pattern,
gunungan silhouette, night palette — Nusantara visual, not just a label).
Honest: what was fixed, what failed, what needs a human.

## Files
- src/crew.mjs (Omega workflow + runner), src/scout.mjs, src/fixer.mjs,
  src/report.mjs, src/state.mjs, src/log.mjs
- sample-app/ (target with seeded debt + tests, node --test)
- test/ (unit tests for state/idempotency/log parsing)
- README.md (English), LICENSE (MIT), .env.example, sonar-project.properties
