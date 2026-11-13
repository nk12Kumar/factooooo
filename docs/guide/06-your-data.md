# 6. Your data: where it is, how to keep it, how to move it

**Time: ten minutes. You end knowing exactly where your maintenance history lives and how to survive a
dead computer.**

## One file

Everything — machines, people, work orders, parts, photos, the lot — is in a single file:

```
factooooo.db
```

Its folder depends on how you installed the app:

| Version | Data folder |
| --- | --- |
| Portable | a `Factooooo-Data` folder **beside the `.exe`** |
| Setup (installed) | `%APPDATA%\Factooooo\data` |
| Development build | a `data` folder inside the project |

You do not have to remember that: **Settings → Your data** shows the full path and the file's size, in a
box you can click and copy.

Next to the database are two things worth knowing about:

- `photos\` — the pictures attached to jobs, stored as ordinary image files
- `logs\app.log` — a plain-text log, only ever read when something goes wrong

## Backing up

**Settings → Your data → Back up now.** Choose where to save. You get one file with a date in its name.

What a good backup habit looks like:

- **Weekly**, at the end of the week, to a USB stick or a network folder — not to the same disk.
- **Before** anything risky: restoring, moving computers, letting somebody else use the machine.
- **Keep several.** One backup is one mistake away from being no backup. Rotate three monthly files.

The backup is exactly the database, taken in a way that cannot catch it mid-write, so it is always
internally consistent.

## Restoring

**Settings → Your data → Restore a backup.** Pick the file.

What happens, in order:

1. Your current database is copied to a dated file first — a restore is itself undoable.
2. The backup is checked for the tables the app expects. A wrong file is refused rather than half-loaded.
3. The app restarts and opens on the restored data.

Restoring **replaces everything**. Work entered after the backup was taken is gone — which is what a
restore means, and why the automatic safety copy exists.

## Moving to a new computer

1. On the old computer: **Back up now**, and put the file on a USB stick.
2. On the new computer: run the installer (or copy the portable `.exe`).
3. Open the app once, so it creates its own empty database.
4. **Settings → Your data → Restore a backup** → pick the file from the USB stick.
5. Check the **Dashboard** and one machine's history. Then take a fresh backup on the new machine.

Do not skip step 3. Restoring into a folder the app has never opened is the one case where the button
cannot help you.

## Handing the computer to somebody else

There is no password, so there is nothing to hand over. Two sensible options:

- **Switch the signed-in name** in the sidebar to the new person. Every write from then on carries their
  name; the old records keep the old name.
- **Mark the previous person inactive** in Settings, so they stop appearing in the assignment list while
  their history stays intact.

If the computer is being handed over permanently and the history should not go with it, take a backup and
restore an empty one — but taking a backup first is not optional if the record has any value.

## What the app will never do with your data

- It never connects to the internet in normal use. There is no sync, no telemetry, no account, no licence
  check.
- It never phones home for updates. New versions are downloaded by you, from the download page.
- It never deletes work on its own. Deletions are always a person pressing a button, and deleting a
  machine or a person that work still refers to is refused.

## The one risk worth naming

The database is a file. Files can be deleted by mistake, lost with a laptop, or encrypted by ransomware.
The app cannot protect against any of those — a backup on a different device can. Take one now if you have
entered real work and have not yet done so.
