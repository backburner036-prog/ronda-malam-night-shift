# FAQ — Ronda Malam

**What is this?**
An Omega agent crew that patrols a repo overnight for tech debt: scout, triage one safe finding, patch or hand off, verify with tests, and leave a morning report.

**How do I run it?**
`npm test` runs the crew and sample-app tests. See README for the overnight run.

**Does it change code unattended?** Only one safe finding per cycle, and a fix is recorded only if tests pass; otherwise it reverts.

**What licence?**
MIT. Use it, copy it, modify it — keep the copyright and licence text.
Built by AKAS — Aksara Labs.
