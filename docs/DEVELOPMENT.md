# Development — ronda-malam-night-shift

Ronda Malam: an Omega night-watch agent crew, built with Tirion, that fixes tech debt while you sleep. Night Shift hackathon (WeMakeDevs x Sonar x Future AGI).

## Repository layout

Top-level entries in this repository:

- `.env.example`
- `.github`
- `.gitignore`
- `AGENTS.md`
- `CHANGELOG.md`
- `FAQ.md`
- `LICENSE`
- `README.md`
- `SPEC.md`
- `package-lock.json`
- `package.json`
- `reports`
- `runs`
- `sample-app`
- `sonar-project.properties`
- `src`
- `test`
- `tirion`

## Stack

- Node.js (`package.json` present)

## Checks

CI runs the following commands (taken from the workflow files in this repo):

No workflow run commands were found; follow the README and run the project checks manually before opening a pull request.

Run the same checks locally before pushing. A pull request should only be merged when CI is green.

## Documentation

- [README](../README.md)
- [FAQ](../FAQ.md)
- [Agent guide](../AGENTS.md)
- [Changelog](../CHANGELOG.md)

Architecture notes have not been split into a separate document yet; the layout above is the current source of truth.

## Safety

- Never commit secrets, tokens, private keys, or `.env` files.
- Keep changes small and describe how they were verified in the pull request.
