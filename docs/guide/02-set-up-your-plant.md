# 2. Set up your own plant

**Time: twenty minutes, or as long as it takes to type your machine list. You end with your plant in the
app and the demonstration cleared out.**

Do this before you write any real work orders. Everything else in the app — the filters, the calendar,
the reports — is built out of these three lists.

## Step 1 — Open Settings

Click **Settings** at the bottom of the dark sidebar. You will see:

- **Signed by** — the name written into every completion, delay and remark
- **Your data** — where the database is, plus backup and restore
- **Machines**
- **Technicians and supervisors**
- **Maintenance categories**

Every list is edited in place. There is no "edit page" to open, and no page-level save button: each row
saves when you click its tick.

## Step 2 — Write down your machines

A **machine** is anything maintenance works on: a press, a compressor, a conveyor, a forklift.

For each one you give:

| Field | What it is | Example |
| --- | --- | --- |
| **Code** | A short tag, unique. This is what the floor calls it | `MC-03`, `PRS-01` |
| **Name** | What it is | `Hydraulic press 400 t` |
| **Line** | Where it is | `Line B`, `Service yard` |

Rules the app enforces, and why:

- **Two machines cannot share a code.** The tag is how people and reports refer to the machine; two
  `MC-03`s make every record ambiguous.
- **A machine with work on it cannot be deleted.** The app refuses and tells you how many jobs still
  point at it. Deleting it would leave maintenance history belonging to nothing — the worst possible
  outcome for a maintenance record. Mark it inactive instead if it has been scrapped.

To start: delete the six demonstration machines (they have no real work attached once you clear the
sample tasks), then add yours.

## Step 3 — Add your people

Two kinds of person:

- **Supervisor** — sees everything, including Reports and Settings, and can create and delete work.
- **Technician** — sees the dashboard, their own tasks, machines and the calendar. No reports, no
  settings, no creating or deleting.

For each person: name, role, and whether they are **active**. Marking somebody inactive keeps their name
on the work they did — their history stays intact — while removing them from the list you pick from when
assigning new jobs. That is what you want for someone who has left the company.

There is no password. The role is chosen in the sidebar by whoever is at the computer. It shapes the app;
it is not a lock. If two people share this computer, the name they pick decides what gets written into
the record, so pick it before you start, not after.

## Step 4 — Add your maintenance categories

Categories are the types of work: *Inspection*, *Lubrication*, *Electrical*, *Hydraulics*, *Safety*. They
carry a colour, which is what the calendar and the task list use to make a month readable at a glance.

Five good categories beat twenty. If everything is a category, nothing is.

## Step 5 — Clear the demonstration work

The twenty-four sample work orders are the last thing to remove. Do it **after** your machines exist, so
you are replacing them with real work rather than an empty screen.

**Settings → Your data → Remove them.** It asks first, tells you how many will go, and deletes only the
demonstration rows: work you typed stays, and your machines, people and categories are untouched.

If you would rather remove them one at a time, the bin icon in **Tasks** does the same job by hand.

> A database created before 0.15 marks its rows differently, and the button will say so rather than guess.
> In that case delete the sample rows by hand once; the marking is correct from then on.

## Step 6 — Check your setup

Before writing real work, confirm three things:

1. **Settings** lists exactly your machines and people, with no leftovers.
2. **Tasks** shows an empty table (after the sample rows are gone).
3. **Dashboard** shows zeroes rather than stale sample numbers.

If the dashboard still shows the demonstration figures after you deleted the rows, you deleted from the
old workspace instead of the new Tasks screen — they are different tables. Use **Tasks**.

## Step 7 — Back up before you start for real

Settings → **Your data** → **Back up now**. Save the file somewhere that is not this computer: a USB
stick, a network share, OneDrive. That file is your entire maintenance history, and it is now the only
copy that matters until you write the next one.

Then go to [chapter 3](03-supervisor-day.md) and write your first real work order.
