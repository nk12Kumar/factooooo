# 7. When something goes wrong

Work down this list before asking for help. Nine times out of ten one of the first three items is the
answer.

## The window will not open at all

1. **Check Task Manager** for a `Factooooo` process left over from a crash: Ctrl+Shift+Esc, find it, End
   task, then start the app again. The app allows one copy at a time, and a leftover process blocks the
   next start.
2. **Move the file** to a simple path such as `C:\Factooooo\` and try again. A very long path, or one with
   unusual characters, can defeat the portable build.
3. **Check the log**: open the data folder (see [chapter 6](06-your-data.md)), then `logs\app.log`. The
   last lines name what happened. They are plain text and safe to send to whoever supports you.

## Windows says "Windows protected your PC"

Expected. The application is not code-signed. Click **More info → Run anyway**. If there is no *Run
anyway* button, your organisation's policy is blocking unsigned software; that is a decision for IT, not
something the app can or should work around.

## The app opens but everything is empty

The database is either new or not where the app is looking.

1. **Settings → Your data** shows the exact path. Does that file exist?
2. If you moved the portable `.exe` without moving `Factooooo-Data` with it, the app is looking at an
   empty folder. Move the whole folder, or restore a backup.
3. If the tables are genuinely empty, restore your latest backup
   ([chapter 6](06-your-data.md)).

## It says the task could not be saved, and names a rule

That is the app refusing to write something inconsistent. The message says which rule, and the rules are
deliberate:

| Message | What it means | What to do |
| --- | --- | --- |
| *A completed task needs an actual finish date* | You set the status to completed without a date | Fill in **Actual finish** |
| *A delay must state a reason* | You set delayed and left the reason empty | Write why — one line is enough |
| *The finish date cannot be before the start date* | The dates are backwards | Correct one of them |
| *Enter a number between 1 and 100* | Progress is outside its range | Put in a real percentage |
| *That machine is used by N tasks* | You tried to delete something work still refers to | Mark it inactive instead |

None of these are errors in the app. They are the app stopping you from making a record that cannot be
believed later.

## A dashboard number looks wrong

Check the same figure in **Tasks** with the matching filter. The dashboard is calculated from the same
rows, so if they disagree, one of these is true:

- a filter is active in Tasks and you are comparing a filtered list with an unfiltered total;
- the month in **Reports** is not the month you think it is;
- you are looking at the **Classic workspace**, which is the previous version of the app and has its own
  separate data.

The last one catches people out. The new screens are Dashboard, Tasks, Machines, Calendar, Reports and
Settings. **Classic workspace** is the old application, kept for its parts and photo tools while they are
moved across; it is going away.

## A photo will not open

The picture is stored in the app's `photos` folder. If somebody deleted that folder, the row still exists
but the image is gone. Re-attach a new photo to the task. Nothing else is affected — the photo is the only
thing lost.

## The report is missing a job I know I entered

Reports are built from **planned finish dates**. A job planned to finish on the 3rd appears in that month;
one planned for the 1st of next month does not, even if it was completed this month. Change the planned
finish if the plan was wrong — that is a normal correction, and it keeps the report honest.

## The app feels slow

It should open in under a second and stay responsive with years of work in it. If it is not:

1. Close and reopen it once — that rules out a stuck operation.
2. Check the database size in **Settings → Your data**. A few MB is normal; hundreds of MB means something
   is writing far more than maintenance records.
3. Check free disk space. A full disk makes SQLite fail slowly rather than loudly.
4. Send `logs\app.log` to whoever supports you, with a note of what you were doing.

## Something is genuinely broken

If a button does nothing, a screen stays blank, or the app closes on its own, that is a defect, not a
configuration problem. What helps:

1. The exact steps that led to it — "clicked Export PDF on November, chose a folder on the network drive".
2. A screenshot of what was on screen.
3. The last 50 lines of `logs\app.log`.
4. The version, from the bottom of the Settings screen (`0.13.0`, for example).

With those four things a developer can usually reproduce it in minutes; without them, they are guessing.

## What to do if you cannot work at all

You can still work on paper. Print work orders from another computer with the app, or write the jobs out,
and enter them when the app is working again. Keep the paper until the entries are in — and take a backup
of the database before anything else is attempted.
