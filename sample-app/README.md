# Sample App — Ronda Malam

A small inventory CLI library with real seeded tech debt: missing input validation,
duplicated bulk discount logic, TODOs, and a flaky test. Built as the target for
the Omega agent crew night shift.

## What it does

Manages a simple inventory of SKUs with quantity and price. Provides functions
to create, add, remove, value, and quote items — with known deficiencies
documented as seeded tech debt.

## How to run

```bash
# Start the CLI
npm start

# Run tests (includes a flaky test that may fail ~30% of the time)
npm test
```

## Auditing stock

```bash
npm run audit
```

This command intentionally does **not** exist in package.json — it is listed in
the README as seeded docs drift; a fixer can add it or remove the reference.