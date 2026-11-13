# About this project

## What it is

Factooooo is a maintenance management application for small and mid-sized factories. It runs on one
Windows computer, works offline, and keeps its entire record in a single file that belongs to whoever
runs it.

It exists because the alternative is usually worse in one of two ways. Either a spreadsheet, which cannot
say who did what, when, or why a job slipped — or a commercial maintenance system priced per user per
month, that stores the factory's history on somebody else's server, and that a small plant will never get
budget approval for.

## Who it is for

A maintenance supervisor with a few technicians and a few dozen machines. The person who currently keeps
the plan in their head, a whiteboard, and a spreadsheet that only they can read.

The application is deliberately small. It does maintenance work orders — planning, assigning, recording,
reporting — and it does not try to be a production system, an inventory system, or an ERP. Every feature
that is not in it was left out on purpose, and the list of what was left out is in the README.

## How it is built, and why that matters

- **Offline, local, single file.** Your data is yours. No account, no sync, no telemetry, no licence
  server that can stop working.
- **No subscription.** One application, however many people use the computer. Nothing expires.
- **Honest about its limits.** Sample data is labelled as sample data. The interface says when something
  is not code-signed, when a rule is being enforced and why, and what a number does *not* mean.
- **Built to be maintained.** Automated tests of the business rules, a UI test that runs inside the real
  window before every release, and written records of why the expensive decisions were made
  ([`docs/adr/`](../adr/)).

## Project history, briefly

The project began as a much wider industrial monitoring suite — twelve modules, from SCADA to a digital
twin. Almost all of it was cut. What survived is the part that a small plant actually uses every day:
planning maintenance and proving it happened. The cut modules are not stubbed with fake figures; they are
simply not there.

That narrowing is the most useful thing that happened to the product.

## Who makes it

Factooooo is developed and maintained by **[Neeraj Kumar N](https://github.com/wolfxwxjr)**, as an
independent project.

- Source code: private repository, shared with collaborators and with anyone who needs to read it for their
  own assurance.
- Downloads: [wolfxwxjr.github.io/factooooo-preview](https://wolfxwxjr.github.io/factooooo-preview/)
- Questions, bugs and feature requests: open an issue on the download repository, or use the contact
  address supplied with your copy.

## What "supported" means here

Plainly, so nobody is surprised:

- **The record is yours.** You can copy the database file anywhere, read it with any SQLite tool, and keep
  working if this project ever stopped.
- **There is no support contract.** The application is provided as it is, with a documented guide, a log
  file, and reproducible steps for reporting a defect.
- **There is no cloud.** Nothing can be switched off from the outside, and nothing needs to be paid for
  every month to keep working.

If you need a support agreement, an on-site installation, or a signed build for IT approval, that is a
conversation to have — not something to assume is included.
