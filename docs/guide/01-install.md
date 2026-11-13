# 1. Install and first run

**Time: five minutes. You end with the app running on the demonstration plant.**

## Which file do I want?

Two files are offered on the download page. They are the same application.

| File | Use this if | Where the data goes |
| --- | --- | --- |
| `Factooooo-Portable-…-x64.exe` | You want to try it, or keep it on a USB stick | A folder called `Factooooo-Data` beside the `.exe` |
| `Factooooo-Setup-…-x64.exe` | This is your real, everyday install | `%APPDATA%\Factooooo\data` (your Windows user folder) |

**Recommendation:** start with the portable one. If you then decide to use it daily, install the setup
version and restore your backup into it — chapter 6 explains how.

> If you move the portable `.exe` to another folder, its data folder moves with it *only if you move the
> `Factooooo-Data` folder too*. Copying just the `.exe` gives you an empty app.

## Steps

1. Download the file. It is about 100 MB, so give it a minute.
2. Put it somewhere sensible — `C:\Factooooo\` or your Desktop. Avoid a network drive for the portable
   version; the database file needs to be reachable immediately.
3. Double-click it.

### The Windows warning

Windows will say **"Windows protected your PC"** the first time, because the application is not
code-signed. This is a certificate that costs money per year; the app is honest about not having one.

1. Click **More info**.
2. Click **Run anyway**.

You will see this once per file. If your IT department blocks it entirely, that is a policy decision
they have to make — the file cannot bypass it, and should not try.

## What you should see

The window opens on the **Dashboard**, with a dark sidebar on the left:

```
Dashboard · Tasks · Machines · Calendar · Reports · Settings
```

- The KPI tiles show sample numbers: jobs planned, completed, in progress, pending, overdue, and a
  completion percentage.
- A **SAMPLE DATA** badge is visible. This is deliberate. Nobody should ever mistake the demonstration
  plant for their own record.
- At the bottom of the sidebar, **Signed in as** shows a supervisor's name.

## Check it actually works before you trust it

Thirty seconds of poking, so you know the app is alive:

1. Click **Tasks**. You should see a table of work orders.
2. Click the pencil on any row. A form opens with that job's details.
3. Change the **Remarks** to something like `test` and press **Save**.
4. The row now shows your remark. Changes save immediately — there is no separate "save the page" step.
5. Reopen the task and remove the word again, so you leave the demo tidy.

If any of that does not happen, jump to [chapter 7](07-when-something-goes-wrong.md).

## What happens on first start

- A database is created with the demonstration plant in it.
- A log file is written next to it (`logs\app.log`). It is plain text and only ever read when something
  goes wrong.
- Nothing is downloaded. Nothing is sent anywhere. No account is created or asked for.

## Closing the app

Close the window. There is no "save and exit" step, and closing mid-edit cannot corrupt the database:
writes are committed as they happen.

## Next

Go to [chapter 2](02-set-up-your-plant.md) and replace the sample plant with yours.
