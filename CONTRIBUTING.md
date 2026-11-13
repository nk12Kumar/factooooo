# Working on Factooooo

## The gate

Everything ships through one command:

```bash
npm run verify
```

It runs, in order: TypeScript across main/preload/renderer → unit tests (vitest) → production build →
the Electron self-test, which launches the real window, drives the real renderer and exits non-zero if
any check fails. A change is not finished until this passes and the screenshots in `.selftest-out/`
have been looked at.

## Commits

- One commit per concern. The message says **why**, not which files changed.
- Never leave a dirty working tree; never leave a branch without an upstream.
- No `--force`, no `--no-verify`, no history rewriting. A bad commit is fixed forward.
- Every change is pushed before it is reported as done.

## Where things live

```
src/main/          Electron main process — the only place with database or filesystem access
  db/              schema, seed, queries, guide search, question engine
  ipc/             argument validation for every channel
  lib/             dates, logging
src/preload/       contextBridge — the entire main⇄renderer contract
src/renderer/      React UI; no Node access, all data through window.factooooo
src/shared/        types used by both sides
```

## Data rules that must not be broken

1. **Provenance.** Every stored row carries `source` (`sim` · `csv` · `opcua` · `mqtt` · `s7`). The UI
   labels simulated data. Never let a demo value look like a machine reading.
2. **Derived, not stored.** Due state is computed from `next_due` or the asset meter. Do not cache it
   into a column where it can drift.
3. **Append-only history.** Completing a job inserts into `maintenance_history`; it never rewrites it.
4. **Migrations are additive and versioned** with `PRAGMA user_version`. A user's data survives an
   upgrade; the demo seed only runs into an empty database.
5. **No invented numbers in the UI.** If a figure is not in the database, show `—` with a reason.

## Adding a guide

Guides are data, not code: extend `GUIDE_SEED` in `src/main/db/guides-seed.ts`, then add a unit test in
`guides.test.ts` asserting the question a technician would actually type finds it.

## Adding a query the assistant can answer

Extend `askDatabase` in `src/main/db/ask.ts`: parse intent, resolve machine scope and time window, run
a parameterised query, and return the filter and SQL with the rows. Numbers must come from the same
functions the UI uses, and the answer must carry a filter line so it can be reproduced.
