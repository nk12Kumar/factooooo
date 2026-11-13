# ADR 0001 — Local-first, single-file database with no native modules

**Status:** accepted · **Date:** 2026-11 · **Context:** Factooooo 0.7.0

## Decision

Store all application data in SQLite through Node's built-in `node:sqlite` driver, in a single file
inside the application's data directory, accessed only from the Electron main process.

## Why

- **No toolchain.** `better-sqlite3` is a native module: without a matching prebuilt binary it needs
  Python and MSVC Build Tools (~4 GB) and a rebuild per Electron ABI. `node:sqlite` ships inside
  Electron's Node, so packaging stays deterministic on a machine that has neither.
- **Local-first suits the domain.** A maintenance PC on a shop floor is often offline and frequently
  behind a locked-down network. A file that can be copied, backed up and inspected beats a service.
- **One writer is not a limitation here.** The renderer is single-user by design; a single connection
  in the main process removes a whole class of consistency bugs.
- **Provenance is a column, not a convention.** `source` on every row lets simulated, imported and
  machine-derived data coexist without ambiguity — the constraint that makes a demo safe to ship.

## Consequences

- No concurrent multi-user access. If that is ever needed, the answer is a server, not a second writer
  on a shared file.
- Backup is the user's responsibility today (a dated copy of one file). The schema is plain SQL, so an
  external tool can read it without this application.
- Any future native dependency (a neural embedding runtime, for instance) must be justified against the
  packaging reliability this decision bought.

## Related

- ADR 0002 — derived status rather than stored state
- ADR 0003 — retrieval and question answering stay deterministic and cited
