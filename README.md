# Ronda Malam

Docs: [FAQ](FAQ.md) · [AGENTS.md](AGENTS.md) · [CHANGELOG](CHANGELOG.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Sponsored by Sandcovery for compute.

## Pitch

**Ronda malam**: Indonesian neighbourhood night watch. An Omega agent crew that does a boring developer chore overnight — scanning a repo for tech debt, triaging findings, applying safe fixes, and producing a morning report — all while you sleep.

## The chore

Overnight tech-debt patrol on a repo:

1. **Scout** — Scan `sample-app` for TODOs, FIXMEs, flaky tests, docs drift, outdated deps, and SonarQube issues.
2. **Triage** — One safe finding picked per cycle.
3. **Fixer** — Apply a deterministic patch or hand off to Tirion headless (`--prompt` session).
4. **Verify** — Run tests; if they pass, the fix is recorded in `runs/effects.jsonl`. If not, revert.
5. **Report** — Morning report (`runs/morning-report.md/.html`) summarises the night's work.

The cycle repeats until all findings are addressed or the run is stopped.

## Crew roles table

| Role | Responsibility |
|------|----------------|
| **Scout** | Scans sample-app for TODOs, FIXMEs, flaky tests, docs drift, outdated deps, and SonarCloud findings. Stores results in `runs/cycles.jsonl`. |
| **Triager** | Picks one safe finding per cycle. Ranks by safety and impact, outputs the finding id and a one-sentence reason. |
| **Fixer** | Applies the fix: (1) Tirion headless if `TIRION_BIN` is available, (2) deterministic allowlist patches (inventory validation, debug logging, flaky test, docs-drift audit script). |
| **Reporter** | Writes a short honest cycle note (max 80 words) covering what was found, what was fixed or why not. |

## How Omega runs the crew

1. **`npm start`** — begins the night shift. Loads state, resumes if a previous run was interrupted (`RESUME` log line).
2. For each cycle (default 25 cycles × 15 min = 6h15m, or `RONDA_ONCE=1` for a single cycle):
   - Omega workflow runs: scout → triage → fix → report → final
   - Scout scans and stores findings
   - Triager picks one safe fix
   - Fixer applies the fix (Tirion or allowlist patch)
   - Tests are run; passing → record effect in `effects.jsonl`, failing → revert
   - Reporter writes a cycle note
3. **Idempotency via `effects.jsonl`** — completed fix IDs are tracked; repeated fixes are skipped (`skipped-done` status).
4. **Resume after crash** — if the process is killed mid-cycle (`kill -9`), on restart the `RESUME` line appears in `runs/night-shift.log`, and previously completed fix IDs are not repeated.

## How Tirion built this project

- **Main build tool**: Tirion (headless `--prompt` sessions).
- **Model served through**: OpenAI-compatible gateway (`OMEGA_MODEL_BASE_URL`, `OMEGA_MODEL_ID`, `OMEGA_MODEL_API_KEY`).
- **Build log**: See `tirion/BUILD-LOG.md` for per-step session notes.
- **Crew hands fixes back to Tirion at runtime**: When `TIRION_BIN` is set, the fixer execs `TIRION_BIN --access workspace --mode build --prompt "<prompt>"`; Tirion returns patched code, which is verified by tests.
- **SonarQube Cloud quality gate** is the merge bar: the night shift must pass SonarCloud checks before any fix is considered complete.

## Tools disclosure

- **Tirion** — main build tool
- **Omega** — runtime (agent workflow, model calls, workflow orchestration)
- **Node.js test runner** — `node --test` for running the sample-app test suite

## Setup

### Prerequisites

- Node.js 22.18+
- `npm install`

### Environment variables

| Variable | Default / Description |
|----------|----------------------|
| `OMEGA_MODEL_BASE_URL` | `https://ai-gateway.kilo.ai/api/v1` |
| `OMEGA_MODEL_ID` | `nvidia/nemotron-3.5-lightning:free` |
| `OMEGA_MODEL_API_KEY` | (placeholder) |
| `TIRION_BIN` | path to Tirion binary (optional) |
| `SONAR_PROJECT_KEY` | `ronda-malam` |
| `RONDA_CYCLES` | `25` |
| `RONDA_INTERVAL_MS` | `900000` (15 min) |
| `RONDA_ONCE` | (unset for full run, set to `1` for single cycle) |

### Run the night shift

- `npm start` — run 25 cycles × 15 min = ~6h15m
- `RONDA_ONCE=1 npm start` — single cycle only
- Logs live in `runs/`:
  - `night-shift.log` — per-cycle event log
  - `cycles.jsonl` — cycle metadata
  - `effects.jsonl` — applied fixes (idempotency)
  - `checkpoints.jsonl` — optional checkpoints
  - `state.json` — run state (startedAt, finishedAt, cyclesCompleted)

### Morning report

- `npm run report` — generates `reports/morning-report.md` and `reports/morning-report.html`

### Sample app

- Seeded tech debt: missing input validation, duplicated bulk discount logic, TODOs, stray debug logging, a flaky test, and intentional docs drift (`npm run audit` listed in README but not in `package.json`).
- The crew fixes it piece by piece, one finding per cycle.

## Night Shift hackathon note

WeMakeDevs × Sonar × Future AGI, Dec 17–23 2026

MIT license — see `LICENSE`.
## Pull-the-plug test

1. Start the shift: `npm start`
2. Mid-cycle, kill it hard: `kill -9 <pid>`
3. Restart: `npm start`
4. Watch `runs/night-shift.log`: a `RESUME detected` line appears, the cycle
   counter continues, and fix ids already in `runs/effects.jsonl` are skipped
   (`skipped-done`), never repeated. Omega checkpoints land in
   `runs/checkpoint.json` / `runs/checkpoints.jsonl` after every superstep.

## Final unattended run (evidence)

- Continuous segment: `2026-12-22T05:17:44.930Z` to `2026-12-22T11:41:58.635Z`
  = **6.40 hours**, 56 cycles, `SHIFT_COMPLETE` in `runs/night-shift.log`.
- Heartbeat every 60s while sleeping; largest gap inside the segment was
  201s (< 5 min), across automatic restarts that resumed from checkpoint.
- 5 fixes applied by Tirion in cycles 1-5 (`runs/effects.jsonl`), each
  verified by tests; cycles 6-56 patrolled with 0 findings and never
  repeated a completed fix.
- Pull-the-plug: real `kill -9` mid-shift, `RESUME` 23s later, effects
  ledger unchanged at 5 (see demo video).
- Morning report: `reports/morning-report.md` (batik kawung + gunungan HTML).


SonarQube Cloud analysis: https://sonarcloud.io/summary/overall?id=backburner036-prog_ronda-malam-night-shift&branch=main

**Docs:** [Development guide](docs/DEVELOPMENT.md)

**Docs:** [Troubleshooting](docs/TROUBLESHOOTING.md)
