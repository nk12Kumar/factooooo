# Factooooo

A Windows desktop application for **planned maintenance**: which asset is due, when, on what interval,
and what happens when a job is completed.

The product is deliberately narrow. Earlier drafts spanned twelve industrial modules; those are now
visible in the sidebar but **disabled**, parked until the maintenance workflow is genuinely finished.

> **Data provenance.** Every row carries a `source` column (`sim` | `csv` | `opcua` | `mqtt` | `s7`).
> The current build is seeded with simulated plant data and says so in the UI. No machine is connected.

---

## What works today (v0.2.0)

| Capability | How it is verified |
| --- | --- |
| 10 assets, 27 maintenance plans, ~18 months of completion history in SQLite | self-test reads 27 plans back through IPC |
| Schedule view grouped into Overdue / Due this week / Upcoming, with filters | self-test counts rendered rows |
| Assets view with criticality, plan count, next due and derived status | self-test checks 10 data rows |
| History view with on-time vs late outcome per completion | self-test opens the tab and counts rows |
| **Completing a job writes history and rolls the schedule forward** | self-test clicks Complete: overdue 6 → 5, plan moves to a future date, history grows |
| KPIs computed from rows — overdue, due in 7 days, 90-day on-time compliance, plan coverage | values shown in UI, sampled through IPC in the self-test |
| Collapsible sidebar, disabled roadmap entries that do not navigate | self-test clicks one and asserts the route does not change |
| Portable exe + one-click installer | built and launched, DB path verified per packaging mode |

`npm run verify` runs all of it: typecheck → **28 unit tests** → build → **26 UI checks**, and exits
non-zero on any failure. CI runs the first three on every push; the UI checks need a real window and
run locally (and against the packaged binary before a release).

## Guide assistant

Press **Ctrl+K** (or click the search box in the title bar) and ask a question about a machine —
"how do I check spindle runout?", "hydraulic oil is leaking". Answers come from **seven bundled
guides (16 sections)** with numbered steps, tolerances, and a citation to the guide and section used.

It is a **local vector-space retrieval model, not a language model**: each guide section is a TF-IDF
term vector (title > tags > steps), compared with your question by cosine similarity, with trigram
matching for typos and a maintenance synonym thesaurus. No API key, no network, no model download —
every answer points at a row you can read in full. Machine-scoped search penalises other machines'
sections but keeps plant-wide guidance (lock-out) available.

> The bundled guides are **authored examples, not manufacturer documentation**. The panel says so on
> every answer. Treat them as a demonstration of the workflow until your own manuals are imported.

## Data model

```
assets               id, tag, name, line, criticality, commissioned,
                     runtime_hours, cycle_count, source
pm_plans             id, asset_id, title, task_code, trigger_type, interval_days,
                     meter_unit, meter_interval, meter_last,
                     est_hours, assigned_to, priority, last_done, next_due, notes, source
maintenance_history  id, plan_id, asset_id, completed_at, due_at, completed_by,
                     hours, on_time, notes, source
```

Status is **derived**, never stored:

- **calendar plans** — `next_due` compared with today gives overdue / due-soon / scheduled.
  Completing sets `last_done = today` and `next_due = today + interval_days`.
- **usage-based plans** (`trigger_type = 'meter'`) — due when the asset's own counter passes
  `meter_last + meter_interval`. Remaining = `meter_last + meter_interval - current reading`, and
  completing re-baselines `meter_last` to the current reading, so the next interval starts from the
  machine's actual usage rather than the calendar.

The schedule mixes both and orders by urgency: state first (overdue → due soon → scheduled), then
calendar plans by due date and usage plans by how much of their interval is left. Meter rows show the
live reading and a progress bar instead of a date.

Seeding is deterministic (fixed PRNG), so every install shows the same believable plant; it only runs
into an empty database, so real work is never overwritten. "Reset demo data" restores the seed.
Schema migrations run on start and **preserve** existing rows — a v0.2 database upgrades in place, with
its plans staying calendar-based until you convert them.

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Shell | Electron 44 | Native Windows app, single installer/portable file |
| UI | React 19 + TypeScript 5.9 | Typed interface at scale |
| Bundler | electron-vite 6 (Vite 8) | Fast HMR across main/preload/renderer |
| Styling | Tailwind CSS 4 + design tokens | Consistent graphite/teal industrial theme |
| State | Zustand + local hooks | No boilerplate |
| Database | `node:sqlite` (built into Electron's Node) | No native compile, no MSVC toolchain |
| Packaging | electron-builder 26 → portable + NSIS | Run instantly, or install |

## Layout

```
src/
  main/
    index.ts          window lifecycle, IPC registration, test modes
    ipc/validate.ts   argument validation at every IPC boundary
    lib/dates.ts      one date implementation (UTC calendar days)
    lib/log.ts        rotating JSONL log, no dependency
    db/driver.ts      typed wrapper over node:sqlite
    db/schema.ts      tables, indexes, user_version migrations
    db/seed.ts        deterministic demonstration dataset
    db/maintenance.ts queries: schedule, assets, history, KPIs, completion
    db/guides.ts      guide search: TF-IDF vectors, synonyms, citations
    db/guides-seed.ts the bundled maintenance guides
    db/ask.ts         question engine: intent, scope, window, SQL, disclosure
    selftest.ts       automated UI test (26 checks)
  preload/            contextBridge — the only main⇄renderer surface
  renderer/src/
    pages/Maintenance.tsx      page shell: header, KPIs, tabs, filters
    components/maintenance/    ScheduleList, AssetsTable, HistoryTable, StateChip, Kpi
    components/GuidePalette.tsx Ctrl+K assistant (lazy-loaded)
    components/ErrorBoundary.tsx recoverable failures
    hooks/                     useMaintenance (data), useSystemInfo
    lib/format.ts              display formatting
    lib/modules.ts             what is active and what is parked
  shared/types.ts     IPC contract types shared by both processes
```

## Engineering notes

- **Tests**: 28 unit tests (vitest) cover the ranker, the query engine and the maintenance SQL against
  an in-memory database; 26 UI checks drive the real window and are re-run against the packaged binary.
- **CI**: `.github/workflows/verify.yml` runs typecheck, tests and build on push.
- **Logging**: `logs/app.log` next to the database, JSONL, rotated at 2 MB.
- **Migrations**: `PRAGMA user_version`; additive changes are guarded and existing rows preserved.
- **Security**: `contextIsolation` on, `nodeIntegration` off, CSP narrows `connect-src` to 'self' in
  packaged builds, every IPC argument validated.
- **Decisions**: `docs/adr/0001-local-first-sqlite.md` explains why there is no server and no native
  module.

## Commands

```bash
npm run dev        # development with hot reload
npm run verify     # typecheck + build + automated UI self-test (the acceptance gate)
npm run build:win  # portable exe + one-click installer in release/
npm run icon       # regenerate build/icon.ico
```

## Distribution

| File | Behaviour | Data location |
| --- | --- | --- |
| `Factooooo-Portable-<version>-x64.exe` | Single file, double-click to run, nothing installed | `Factooooo-Data\` beside the exe |
| `Factooooo-Setup-<version>-x64.exe` | One-click per-user install with desktop shortcut | `%APPDATA%\Factooooo\data` |

Public download page: https://wolfxwxjr.github.io/factooooo-preview/ (binaries only; source is private).

Both builds are unsigned, so Windows SmartScreen warns on first run.

## Parked, not deleted

Factory Overview, SCADA, alarms, production/MES, inventory, energy, quality, reports, digital twin,
AI assistant and settings remain in the navigation as disabled entries with stage numbers. Nothing
about them is stubbed with fake figures — they simply do not navigate anywhere yet.

## Security posture

- `contextIsolation: true`, `nodeIntegration: false`; the renderer never touches Node directly.
- All privileged work sits behind named IPC channels in the main process.
- CSP meta tag restricts script/style/connect origins.
- No credentials stored, requested or transmitted; no telemetry.
