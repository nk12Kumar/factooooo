# 5. Reports, printing and exports

**Time: ten minutes. You end with a month's report in Excel and a work order on paper.**

There are three kinds of output, and they answer different questions:

| Output | Question it answers | Where |
| --- | --- | --- |
| **Monthly report** | How did this month go, and why does the number look like that? | Reports screen, PDF, Excel |
| **Work order** | What am I supposed to do on this machine today? | Printer icon on any task |
| **Backup** | Can I get my history back if the computer dies? | Settings → Your data |

## The monthly report

Click **Reports**. Pick a month with the arrows. You get:

- **The headline figures** — planned, completed, completion percentage, overdue, finished on time,
  average slip in days.
- **Planned versus actual per machine** — the same month, machine by machine. This is where the useful
  conversations start: one press with eight jobs planned and one completed is not a reporting problem, it
  is a resourcing problem.
- **Every task planned to finish in that month**, with its state, so the summary can be checked against
  the detail instead of being taken on trust.

### Export as PDF

Click **Export PDF**. Choose where to save. You get a black-on-white A4 document with the summary, the
per-machine table and the task list — the version you print, sign and file, or attach to an email.

### Export as Excel

Click **Export Excel**. You get a workbook with three tabs:

1. **Summary** — the headline figures
2. **By machine** — planned versus actual per machine
3. **Tasks** — the full list for the month, one row per job

The header row is frozen and filters are on, so you can sort and slice without fighting the file. Numbers
are numbers, not text, so they add up in Excel.

> The screen, the PDF and the workbook are built from one calculation, not three. If the screen says nine
> planned and two completed, so does the PDF, and so does the spreadsheet. A report that disagrees with
> itself is worse than no report.

## Printing a work order

In **Tasks**, the printer icon on a row produces a single-page A4 work order:

- machine tag, name, line, category
- the task and its description
- planned and actual dates — with a blank line where the work has not happened, so somebody can write on it
- priority, progress, and an **Overdue** stamp when the job is late
- the parts to collect, with stock on hand and a tick box against each
- work-notes lines, then technician and supervisor signature lines

The footer says it plainly: write the outcome back into the app afterwards. The paper is the working copy;
the app is the record.

### When paper makes sense

- The machine is far from the office.
- The job needs a signature from someone who will not open the app.
- Two people are working the same job and only one computer is free.
- The work is safety-critical and needs a physical checklist.

### When it does not

If the sheet will be filled in and thrown away, do not print it. Print it only when a copy has to end up
in a file or in somebody's hand.

## Reading the numbers honestly

Three figures get misread more than any others:

| Figure | What it does *not* mean |
| --- | --- |
| **Completion %** | It is completed ÷ everything planned, not a grade. Nine jobs planned and nine completed at the end of the month is 100 % only if all nine were finished. |
| **Overdue** | It counts jobs whose planned finish has passed *and* are not completed. A job finished late is no longer overdue — it shows up as a slip instead. |
| **Average slip** | Days late on completed work only. It says nothing about the jobs still open, which are often the late ones. |

If a month looks implausibly good, check that people are recording finish dates. The most common cause of
a beautiful report is a team that stopped entering work.

## What is not in the report, yet

- No cost figures. Parts quantities are recorded, but there is no price list behind them.
- No per-technician productivity. The data is there; a productivity chart invites gaming, and it is
  better to add it when you have asked for it.
- No automatic emailing. The report is a file you send yourself.

Say so if you want any of these — they are a small addition on top of what already exists.
