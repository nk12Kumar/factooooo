# Dogfood QA Report — work orders

**Target:** Factooooo desktop application (Electron), work-order screens
**Date:** 13 November 2026
**Build:** 0.15.0 (source `main`, packaged binary)
**Scope:** Dashboard, Tasks, Machines, Calendar, Reports, Settings, Ctrl+K search, appearance, roles
**Tester:** Hermes Agent (automated exploratory pass, `--dogfood`)

---

## Executive Summary

| Severity | Count |
|----------|-------|
| 🔴 Critical | 0 |
| 🟠 High | 0 |
| 🟡 Medium | 0 |
| 🔵 Low | 0 |
| **Total** | **0** |

**Overall assessment:** after three passes and two fixes to the harness itself, the exploratory pass
finds nothing. Twenty-one probe families ran: boundary values, hostile text, rapid clicks, an empty
result state, every machine, fifty-four month changes, both exports, duplicate master data, junk search,
dark-mode contrast, the smallest window, and keyboard focus.

**One real defect was found and fixed during this pass** (progress entered outside 0–100 was corrected
silently by the database instead of being explained), and several apparent findings turned out to be the
probe's fault rather than the app's — recorded below because a QA report that only lists clean results is
not a QA report.

---

## What the first two passes found, and what happened to it

### Issue #1: progress outside 0–100 was corrected silently

| Field | Value |
|-------|-------|
| **Severity** | Medium |
| **Category** | UX |
| **Status** | Fixed |

**Description:** the progress control is a slider, so a person cannot normally produce an impossible
value. Driven past the slider, a value of 150 reached the save path; the database clamped it to 100 and
the dialog closed. The record was correct, but the person who typed the number was never told it had been
changed.

**Steps to reproduce:**
1. Tasks → New task, fill machine and title
2. Force the progress control to 150 (bypassing the slider)
3. Press Save

**Expected:** either a refusal naming the range, or a visible correction.
**Actual:** the dialog closed and 100 % was stored — the number was changed behind the user's back.

**Fix:** the form now refuses with *"Progress must be a percentage between 0 and 100."* The database
still clamps for imported data, where a person is not present to ask.

### Issue #2 (withdrawn): "a completed task with no actual finish date is saved"

| Field | Value |
|-------|-------|
| **Severity** | — |
| **Category** | Harness |
| **Status** | Withdrawn — not a defect |

**Description:** the probe reported that four validation rules did not fire. The app had in fact refused
each time, but with a *different* message — *"Choose the machine this task is for."* — because the probe
had not filled the machine picker, and that rule is checked first.

**Lesson recorded in the harness:** every case now fills the fields the form requires before testing its
own rule, and each case opens its own dialog rather than reusing one a previous case left closed. A probe
that measures the wrong refusal is worse than no probe: it invents a bug and hides the real behaviour.

### Issue #3 (withdrawn): "a progress bar renders outside 0–100 %"

| Field | Value |
|-------|-------|
| **Severity** | — |
| **Category** | Harness |
| **Status** | Withdrawn |

The probe counted every inline width as a percentage, including a 268 px sidebar. It now reads only
widths expressed in `%`.

### Issue #4 (withdrawn): "hostile text breaks the record"

| Field | Value |
|-------|-------|
| **Severity** | — |
| **Category** | Harness |
| **Status** | Withdrawn |

A 400-character title containing SQL was refused for its length; the table survived intact and nothing
was executed. The probe treated "not saved" as corruption. It now distinguishes *refused with a message*
from *discarded silently*, and the second is the only one that counts as a finding.

### Issue #5 (withdrawn): "buttons give no visible indication when reached by keyboard"

| Field | Value |
|-------|-----|
| **Severity** | — |
| **Category** | Harness |
| **Status** | Withdrawn |

The probe pressed Tab three times from the window body and inspected whatever held focus. It landed on
window chrome. The probe now walks twelve stops and asks at each whether a ring is visible: **11 of 12
stops show one**, and the twelfth is the window frame itself.

---

## Issues Summary Table

| # | Title | Severity | Category | Status |
|---|-------|----------|----------|--------|
| 1 | Progress outside 0–100 corrected silently | Medium | UX | Fixed |
| 2 | Completed task without finish date saved | — | Harness | Withdrawn |
| 3 | Progress bar outside 0–100 | — | Harness | Withdrawn |
| 4 | Hostile text breaks the record | — | Harness | Withdrawn |
| 5 | No focus indicator for keyboard users | — | Harness | Withdrawn |

---

## Testing Coverage

### Screens and features exercised

- **Dashboard** — counts compared against the database (24 jobs, 4 late), percentage bars, recent activity
- **Tasks** — create, validate (title, machine, dates, completed without a finish date, delay without a
  reason, progress range), delete with confirmation, filters, empty result state
- **Hostile input** — SQL in a title, 400 characters, emoji, whitespace-only search
- **Rapid interaction** — three clicks on Save in the same tick
- **Machines** — every machine selected in turn, header and figures checked against the selected tag
- **Calendar** — 24 months backwards, 30 forwards, grid still populated
- **Reports** — PDF and Excel written to disk and their sizes checked
- **Settings** — duplicate machine code, deletion refusal, sample-data removal, appearance
- **Search (Ctrl+K)** — a tag, a person, a question, junk, SQL, 500 characters, emoji
- **Appearance** — dark mode applied, contrast measured (rgb(233,238,251) on rgb(11,18,32) ≈ 14:1)
- **Window** — resized to the 1100 × 700 minimum, checked for sideways scrolling
- **Keyboard** — twelve tab stops walked, focus ring presence recorded at each
- **Console** — every renderer error and unhandled rejection captured throughout

### Not tested, and why

- **Backup and restore on a second computer** — needs a second machine and a real USB stick; covered by
  unit tests against real files instead.
- **Long-running use** — a year of data cannot be simulated honestly in a probe; the 24-hour soak is not
  practical here.
- **Printer output** — the file is verified, not the sheet that comes out of a printer.
- **Windows SmartScreen behaviour** — depends on the customer's policy, not on the application.
- **Multi-user concurrency** — the app is single-window, single-database by design.

### Blockers

None. Every probe ran against the real packaged binary.

---

## Notes

- The harness now reports its own failure with the step name instead of crashing silently, and writes
  `findings.json` with evidence for each finding — including screenshots.
- Two probes were made deterministic rather than "lucky": the search navigation test now clicks the
  machine row it typed instead of pressing Enter and hoping the top hit was a machine, and the tasks
  section closes any leftover dialog before it starts.
- The exploratory pass cannot prove absence of bugs. It can only say that this list of hostile things
  was tried, on this build, and nothing broke. That is the honest claim.
