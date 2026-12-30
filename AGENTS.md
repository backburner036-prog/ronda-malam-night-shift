# AGENTS.md — Ronda Malam

Built by AKAS — Aksara Labs (https://aksaralabs.xyz). MIT licensed.

## What this is
An Omega agent crew that patrols a repo overnight for tech debt: scout, triage one safe finding, patch or hand off, verify with tests, and leave a morning report.

## Working here
- Read README.md first; it is the source of truth for how to run this.
- Run/verify: `npm test` runs the crew and sample-app tests. See README for the overnight run.
- Keep changes small and honest: no invented features, demos, or metrics.
- Never commit secrets: no API keys, tokens, passwords, or private keys.
  Configuration belongs in environment variables or a local, git-ignored
  `.env` (see `.env.example` where present).
- Update CHANGELOG.md (Unreleased) and FAQ.md when behaviour or setup changes.
- CI must be green before merging.
