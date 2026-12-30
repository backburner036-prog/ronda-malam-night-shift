# Troubleshooting — ronda-malam-night-shift

Ronda Malam: an Omega night-watch agent crew, built with Tirion, that fixes tech debt while you sleep. Night Shift hackathon (WeMakeDevs x Sonar x Future AGI).

## First checks

- Confirm you are on the default branch (`main`) and have the latest changes.
- Read the README setup section end to end before changing code; most failures are a skipped setup step.
- Never paste secrets, tokens, private keys, or `.env` contents into an issue, log, or chat. Redact them first.

## Stack notes

- Node.js — check `package.json` scripts and the lockfile before reinstalling dependencies.

## Reproduce CI locally

CI in this repository runs:

No workflow run commands were found; run the checks documented in the README.

If a check fails locally and in CI with the same output, fix that first. If it only fails in CI, compare versions (runtime, OS, dependency lockfile) between your machine and the workflow file under `.github/workflows/`.

## Repository layout

- `.env.example`
- `.github`
- `.gitignore`
- `AGENTS.md`
- `CHANGELOG.md`
- `FAQ.md`
- `LICENSE`
- `README.md`
- `SPEC.md`
- `docs`
- `package-lock.json`
- `package.json`
- `reports`
- `runs`
- `sample-app`
- `sonar-project.properties`
- `src`
- `test`
- `tirion`

## Still stuck?

Open an issue with: what you ran, what you expected, the exact error output (secrets redacted), and your OS/runtime versions. Small, reproducible reports get fixed fastest.

## Documentation

- [README](../README.md)
- [Development](DEVELOPMENT.md)
- [FAQ](../FAQ.md)
- [Agent guide](../AGENTS.md)
- [Changelog](../CHANGELOG.md)
