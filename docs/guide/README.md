# Factooooo — the step-by-step guide

This guide is written for the person who has to run maintenance, not for a programmer. Every chapter
takes about ten minutes and leaves you with something working.

Read them in order the first time. After that, use them as reference.

| Chapter | What you get out of it |
| --- | --- |
| [1. Install and first run](01-install.md) | The app open on your screen, with the demonstration plant loaded |
| [2. Set up your own plant](02-set-up-your-plant.md) | Your machines, your people, your categories — and the sample work cleared out |
| [3. A supervisor's day](03-supervisor-day.md) | Writing work orders, assigning them, dealing with delays, reading the dashboard |
| [4. A technician's day](04-technician-day.md) | Finding your jobs, recording progress, adding a photo, completing a job |
| [5. Reports, printing and exports](05-reports-and-printing.md) | A month-end report as PDF and Excel, and a work order on paper |
| [6. Your data](06-your-data.md) | Where the database is, how to back it up, how to move to a new computer |
| [7. When something goes wrong](07-when-something-goes-wrong.md) | What to try before asking for help |

## The five-minute version

1. Double-click the file you downloaded. Windows may warn about the publisher — click **More info**,
   then **Run anyway**.
2. You land on the **Dashboard**. Everything you see is sample data and says so.
3. Click **Tasks** in the dark sidebar. You see twenty-four work orders from a demonstration plant.
4. Click any row's pencil to open it. Change something, press **Save**. It is saved immediately — there
   is no save button on the page and no unsaved state.
5. Click **Settings** at the bottom of the sidebar. This is where your real machines and people go.
6. Click **Back up now** in Settings and save the file somewhere safe. That file is your entire
   maintenance history.

That is the whole application. The rest of this guide is detail.

## Words this guide uses

| Word | What it means here |
| --- | --- |
| **Work order** / **task** | One maintenance job on one machine, with dates and a person responsible |
| **Planned start / finish** | When the job is *supposed* to happen |
| **Actual start / finish** | When it *did* happen |
| **Overdue** | The planned finish has passed and the job is not completed. The app works this out; nobody types it |
| **Delayed** | A job that is not finished and has a stated reason — waiting for a part, machine in production, and so on |
| **Sample data** | The demonstration plant that ships with the app. Clearly badged. Yours to delete |
| **Backup** | A copy of the single database file. Restoring replaces everything with that copy |
