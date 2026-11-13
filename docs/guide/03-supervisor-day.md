# 3. A supervisor's day

**Time: ten minutes to read. You end knowing how to write work, assign it, and deal with the two things
that always happen — late jobs and jobs that cannot be done yet.**

## Morning: read the dashboard

Open the app. The **Dashboard** answers, in one screen:

| Figure | What it means |
| --- | --- |
| **Total tasks** | Everything in the system for the current view |
| **Completed** | Jobs with a finish date |
| **In progress** | Someone is on it, progress above zero but not finished |
| **Pending** | Not started, and not yet late |
| **Overdue** | Planned finish has passed, not completed. Worked out by the app, never typed by anyone |
| **Completion %** | Completed as a share of everything |

Below that, **recent activity** lists the last jobs touched, newest first — the fastest way to see what
your team did since yesterday without asking anyone.

Read it in this order: **overdue first, then in progress, then pending**. A dashboard where everything is
green usually means nobody is entering work, not that everything is fine.

## Writing a work order

**Tasks** → **New task**. What each field is for:

| Field | Guidance |
| --- | --- |
| **Task** | What to do, in the words the technician will read: "Replace intake filter and check housing seal" |
| **Machine** | Which machine. This is what makes the history possible later |
| **Category** | The type of work, used for colour and grouping |
| **Assigned technician** | Who does it. Leave empty only if you genuinely do not know yet |
| **Priority** | Low, medium, high |
| **Planned start / finish** | When it should happen. The finish date is what "overdue" is measured against |
| **Actual start / finish** | Leave empty. These get filled when the work actually happens |
| **Status** | Not started, in progress, completed, delayed |
| **Progress** | A percentage, your honest estimate |
| **Spare parts used** | What the job consumes from the store. Deducted when the job is completed |
| **Description** | The longer instruction, if the task line is not enough |
| **Photo** | Attach a picture if you have one — of the part, the fault, or the access |
| **Remarks** | Anything else |

Rules the app enforces, and why each exists:

- **A completed task needs an actual finish date.** "Done" without a date cannot be reported on, and is
  usually "nearly done".
- **A completed task reads 100 %.** Anything else is a contradiction.
- **A delayed task must state a reason.** A delay with no reason is a delay nobody can fix. The reason is
  the useful part.
- **Dates cannot run backwards.** A finish before its start is always a typing mistake.
- **Progress is clamped between 0 and 100.** Saves you from a slip of the finger.

## Assigning and re-assigning

Open the task, change **Assigned technician**, save. That is all — there is no notification step and no
acceptance flow. Tell the person; the app is the record, not the messenger.

## When a job is late

Late is not a status you set. A job becomes **Overdue** the moment its planned finish passes while it is
not completed, and it stops being overdue when it is completed.

That means two things worth knowing:

1. You cannot accidentally hide a late job by leaving the status on "in progress". The overdue marker
   appears beside the status, so the row says both things at once.
2. If the date was simply wrong, **change the planned finish date**. Do not complete the job to make the
   red go away — that turns your maintenance record into fiction, and next month's report will be built
   on it.

## When a job cannot be done yet

Set **Status: delayed**, and write the reason. Then choose one of these, in this order of preference:

1. **Waiting for a part** — order it, and consider recording the expected date in the remarks.
2. **Machine in production** — agree a window with production, then move the planned dates.
3. **No technician available** — re-assign, or move the dates honestly.

The app has no "snooze" button, on purpose. Moving a date is a deliberate act that shows up in the record;
a snooze button teaches people to hide work from themselves.

## Following up

Use **Tasks** with the filters:

- **Status** — see everything delayed, or everything in progress
- **Technician** — one person's workload
- **Machine** — everything due on one machine
- **Search** — type part of a task, machine or person

And **Machines** for the longer view: click a machine and you get every job it has ever had, how late work
on it usually runs, and which parts it has consumed. That screen is the one to open when somebody asks
"has this press ever been looked after properly?"

## End of the month

Go to **Reports**, pick the month, and export. Chapter 5 covers it.
