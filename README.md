# Factooooo

Industrial monitoring and management desktop application for Windows 11.
Electron + React + TypeScript, local SQLite storage, built for Industry 4.0 plant floors.

> **Data provenance policy.** Factooooo never presents simulated values as machine data.
> Every stored reading carries a `source` tag (`sim` | `csv` | `opcua` | `mqtt` | `s7`) and the UI
> surfaces it. Until a real connector is configured, everything is simulated and labelled as such.

---

## Current status

**Stage 0 — Foundation: complete and verified.**

| Verified item | Evidence |
| --- | --- |
| App launches, window renders | 1920×1020 capture of the running app |
| 12 module routes registered | self-test: 12 nav links, 11/11 secondary routes rendered |
| IPC bridge (main ⇄ renderer) | self-test: renderer read Electron 44.9.3 through the preload bridge |
| SQLite engine works | self-test: `node:sqlite` 3.53.4 write + read round-trip |
| Collapsible sidebar | self-test: 258 px → 68 px → 258 px |
| Windows builds produced | `release/Factooooo-Portable-0.1.1-x64.exe` (portable) and `release/Factooooo-Setup-0.1.1-x64.exe` (one-click installer) |
| Packaged app runs | packaged `Factooooo.exe` launches with DB in `%APPDATA%\Factooooo\data` |

Module features themselves are **not** built yet — see the roadmap.

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Shell | Electron 44 | Mature Windows desktop packaging, no external runtime |
| UI | React 19 + TypeScript 5.9 | Typed UI at scale |
| Bundler | electron-vite 6 (Vite 8) | Fast HMR for main/preload/renderer |
| Styling | Tailwind CSS 4 + design tokens | Consistent Industry 4.0 theme |
| State | Zustand | Minimal, no boilerplate |
| Charts | Apache ECharts 6 | Gauges, heatmaps, large time series |
| Database | `node:sqlite` (built into Electron's Node) | No native compile, no MSVC toolchain |
| Packaging | electron-builder 26 → portable exe + NSIS | Run instantly, or install |

### Why `node:sqlite` instead of `better-sqlite3`

`better-sqlite3` is a native module: when no prebuilt binary matches the Electron ABI it needs
Python + MSVC Build Tools (~4 GB) and a full rebuild. `node:sqlite` ships inside Electron's
Node runtime and was proven working on this machine (SQLite 3.53.4, write + read OK).
Zero compilation, zero extra disk.

### Disk footprint on this machine

| Path | Size |
| --- | --- |
| `node_modules/` | ~320 MB + 373 MB Electron binary |
| `release/` (unpacked + installer) | ~485 MB |

Free space on C: is tight (~9 GB). `release/` can be deleted at any time; it is rebuilt by
`npm run build:win`.

## Layout

```
src/
  main/                 Electron main process (Node side)
    index.ts            window lifecycle, frameless shell, IPC handlers
    db/probe.ts         SQLite capability probe
    selftest.ts         automated UI regression test
  preload/              contextBridge — the only main⇄renderer surface
  renderer/             React application
    src/components/     Sidebar, TitleBar, StatusStrip, ModuleShell
    src/pages/          Factory Overview (+ module placeholders)
    src/lib/modules.ts  single registry of all 12 modules
    src/styles/         design tokens and base theme
  shared/types.ts       IPC contract types shared by both sides
scripts/make-icon.py    generates build/icon.ico from code (no binary assets in git)
```

Adding a module = one entry in `src/lib/modules.ts` + one page component. Navigation, routing
and the roadmap view all derive from that registry.

## Commands

```bash
npm run dev        # development with hot reload
npm run typecheck  # TypeScript across main, preload, renderer
npm run verify     # typecheck + build + automated UI self-test (exit code 1 on failure)
npm run build:win  # produce the portable exe and the one-click installer in release/
npm run icon       # regenerate build/icon.ico
```

`npm run verify` is the acceptance gate for every stage: it launches the real application,
drives the real renderer and writes screenshots to `.selftest-out/`.

## Roadmap

| # | Module | Stage | Status |
| --- | --- | --- | --- |
| 1 | Factory Overview | 1 | KPI pipeline next |
| 2 | SCADA & Machine Monitoring | 2 | not started |
| 3 | Production Management (MES) | 4 | not started |
| 4 | Predictive Maintenance | 7 | not started |
| 5 | Energy Management | 5 | not started |
| 6 | Quality Management | 5 | not started |
| 7 | Inventory & Logistics | 6 | not started |
| 8 | Alarms & Events | 3 | not started |
| 9 | AI Industrial Assistant | 9 | not started |
| 10 | Reports & Analytics | 8 | not started |
| 11 | Digital Twin | 8 | not started |
| 12 | Settings & Connectivity | 10 | not started |

### Connector abstraction (future)

`IDataSource` implementations share one interface: `connect`, `disconnect`, `subscribe`,
`health`. Stage 1 ships `SimulatedSource`; Stage 10 adds `CsvImportSource` and configuration
stubs for OPC UA, MQTT and Siemens S7 so real hardware can be added without refactoring.

## Security posture

- `contextIsolation: true`, `nodeIntegration: false` — the renderer cannot touch Node directly.
- All privileged work happens behind named IPC channels in the main process.
- CSP meta tag restricts script/style/connect origins.
- No credentials are stored, requested or transmitted.
- Installer is unsigned (no code-signing certificate). Windows SmartScreen will warn on first run.

## Which file do I run?

| File | Behaviour | Data location |
| --- | --- | --- |
| `Factooooo-Portable-<version>-x64.exe` | Single file. Double-click to run — nothing is installed, no shortcuts written, delete the file to remove it. Cold start takes a few seconds because it unpacks to a temp folder each launch. | `Factooooo-Data\` next to the exe, so it travels with a USB stick |
| `Factooooo-Setup-<version>-x64.exe` | One-click installer: installs per-user, launches itself, creates a desktop shortcut. Subsequent launches start immediately (no unpacking). | `%APPDATA%\Factooooo\data` |

Both builds are the same application; only packaging differs.
