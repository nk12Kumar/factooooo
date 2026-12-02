# Factooooo

**Maintenance management for a factory floor, on one Windows computer.**

Factooooo is a Windows desktop application for planning and tracking maintenance work. You write down
the job, say who does it and when, and the app keeps the record: what was done, what was late, why, what
came out of the store, and what the month looked like at the end of it.

It runs offline. It stores everything in one file on your own machine. There is no account, no
subscription and no cloud.

---

## What it does

| Screen | What it is for |
| --- | --- |
| **Dashboard** | The plant at a glance: planned, completed, in progress, pending and overdue, the completion percentage, and the latest activity |
| **Tasks** | The work orders themselves — machine, task, technician, planned and actual dates, priority, progress, remarks, delay reason, spare parts, photo |
| **Machines** | The record of one machine: every job it has ever had, how late work usually runs, and which parts it consumed |
| **Calendar** | The month at a glance, colour-coded, with any day's jobs one click away |
| **Reports** | The month's progress, planned versus actual, machine by machine — exportable as PDF or Excel |
| **Settings** | Your machines, your people, your categories, and where your data lives |

Three things make it useful on a real floor rather than in a demonstration:

- **A work order is more than a due date.** It has planned *and* actual dates, a progress percentage, a
  delay reason, the parts the job consumes, and a photo of the work.
- **Overdue is worked out, never typed.** A job is late when its planned finish has passed and it is not
  completed. The dashboard and the task list cannot disagree, because they read the same rows.
- **Paper still matters.** Any task prints as a one-page A4 work order with the parts to collect and a
  signature line.

## Two roles, no passwords

Pick who is using the app in the sidebar.

| | Supervisor | Technician |
| --- | --- | --- |
| Dashboard | yes | yes |
| Tasks | all of them | their own, pre-filtered |
| Machines, Calendar | yes | yes |
| Create or delete tasks | yes | no |
| Reports, Settings | yes | hidden |

This is a convenience, not a security boundary. There is no password, and the app does not pretend
otherwise: anyone at the computer can switch back to the supervisor.

## Sample data, clearly marked

A new installation contains a demonstration plant: six machines, five people, five categories and
twenty-four work orders spread across recent weeks. Every screen badges it as **sample data**, so nobody
mistakes the demonstration for a real record. Settings is where you replace it with your own.

## Getting it

- **Portable** — one `.exe`, nothing to install, runs from a USB stick if you like.
- **Setup** — a one-click installer with a Start-menu entry.

Both are on the download page: **https://nk12kumar.github.io/factooooo-preview/**

Windows warns that the publisher is unknown, because the application is not code-signed. Click
*More info → Run anyway* — that is expected, not a fault. See [the install guide](docs/guide/01-install.md).

## Where your data lives

One SQLite file, `factooooo.db`, in the application's data folder. Settings shows the exact path and has
**Back up now** and **Restore a backup**. A backup is a single file: copy it to a USB stick and the
maintenance history goes with you. Nothing is transmitted anywhere.

## Where to read next

The step-by-step guide is in [`docs/guide/`](docs/guide/README.md):

1. [Installing and first run](docs/guide/01-install.md)
2. [Setting up your own plant](docs/guide/02-set-up-your-plant.md)
3. [A supervisor's day](docs/guide/03-supervisor-day.md)
4. [A technician's day](docs/guide/04-technician-day.md)
5. [Reports, printing and exports](docs/guide/05-reports-and-printing.md)
6. [Backups, moving computers, and what happens to your data](docs/guide/06-your-data.md)
7. [When something goes wrong](docs/guide/07-when-something-goes-wrong.md)

## What is verified, and what is not

Every release is checked before it is published:

- automated tests of the rules — dates, completion, stock deduction, the printed sheet, report totals
- a run inside the real window that creates a task, validates it, deletes it, exports a real workbook and
  a real PDF, prints a work order, and switches between both roles
- an exploratory pass that tries boundary values, junk input, rapid clicking and destructive buttons

**Honest limits.** The interface is English only (six more languages are written and tested but not yet
connected to the screens). The application is not code-signed. There is no mobile app, no cloud sync and
no connection to machinery — the data is what people type in, and the app says so on every screen.

## For developers

```bash
npm install
npm run dev          # development window with hot reload
npm run verify       # typecheck → unit tests → build
npm run build:win    # portable exe + installer into release/
bash scripts/release.sh 0.17.0   # publish both files to both repos, with retries and size checks
```

`scripts/release.sh` exists because two releases in a row lost their second upload to a DNS blip and left
a draft that looked like success. It retries, publishes the draft, and then compares every asset's size
against the file on disk — a release is not published until those match.

Electron 44, React 19, TypeScript, `node:sqlite`. All database access happens in the main process behind
a validated IPC boundary; the renderer runs with `contextIsolation` and no Node integration.

```
src/main/        window lifecycle, IPC, database, reports, self-test
src/preload/     the only main ⇄ renderer surface
src/renderer/    React screens: Dashboard, Tasks, Machines, Calendar, Reports, Settings
src/shared/      types and message catalogues shared by both processes
docs/guide/      the step-by-step user guide
docs/adr/        why the expensive decisions were made
docs/qa/         exploratory test reports
```

Decisions worth knowing: `node:sqlite` instead of a native module (no MSVC toolchain), overdue derived
rather than stored, master-data deletes refused while rows still reference them, and self-tests running
against a throwaway database so a test can never damage real records.

## Licence

Source-available, not open source: the code is published so the work can be read and evaluated, but no
right is granted to copy, modify, distribute or reuse it. See [LICENSE](LICENSE) for the exact terms.
Third-party components keep their own licences (Electron, React, Vite, Tailwind CSS, Zustand, lucide).
