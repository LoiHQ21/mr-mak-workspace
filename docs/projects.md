# Projects

**Projects** is a page with one tile per game you are working on. Open it from
the switch at the top left of the desktop Workspace: **Workspace | Projects**.
Projects is available in the desktop app and in the browser preview
(`npm run desktop:browser`). It reads folders on your computer, so the phone view
does not show it.

## Add a project

Choose **+ Add project** and pick the game's folder from your recent folders, or
type its full path. Every project is its own folder.

- If the folder is new to Mr. Mak, enter a title, genres, platforms, a short
  description and a starting status (Idea, Developing or Released). Mr. Mak
  writes these details to `game.json` in the folder.
- If the folder already has a `game.json`, for example from another computer or
  an agent, Mr. Mak uses it as it is.

Genres are free-text tags: type one and press Enter, or separate several with
commas. Genres you used in other projects are offered as buttons, so the same tag
keeps the same spelling. A project can have up to eight genres. Pick as many
platforms as apply.

The drive root, your home folder and the Workspace itself cannot be a project.

## The Projects page

Each tile shows the status, title, genres, platforms, description, when the GDD
was last updated and the folder name. **All** shows every project that is not
archived; the status buttons show one status each, with a count.

A tile marked **Folder not found** means the folder was moved, renamed or
deleted. Choose **Locate folder** and enter its new path; the new folder must
contain the project's `game.json`. **Remove from list** takes a project off the
page and leaves its folder and files untouched.

## Status, reasons and history

Choose **Change status** on a project's page. The statuses are Idea, Developing,
Pending, Released and Archived.

Pending and Archived ask why:

| Status | Reasons |
| --- | --- |
| Pending | Lost interest, Stuck, Not fun yet, Waiting on something, Other |
| Archived | Not fun, Lost interest, Too big, Replaced by another project, Finished, Other |

**Other** needs a short note. Any change can carry an optional note. Archiving
also asks **What did you learn?**; the answer is kept with the project so lessons
can be collected later. Archiving keeps the folder and all its files, and an
archived project can be set back to any status.

Every change is added to the project's **History**, newest first, with its date,
reason, note and lesson.

## The GDD

The game design document is `GDD.md` in the project folder. It is the **GDD**
section of the project's page.

- **Start from the template** writes a GDD with the title, genres and platforms,
  the description as the pitch, and sections for the core loop, controls, art
  direction, the scope of the first playable, platforms, open questions and a
  change log.
- **Import a GDD** takes a GDD you wrote elsewhere, for example in ChatGPT: paste
  it, or choose a `.md`, `.markdown` or `.txt` file. Importing over an existing GDD
  replaces it and keeps a copy of the old version in `.mrmak/markdown-backups` in
  the Workspace.
- **Preview** shows the formatted document; **Edit** opens the Markdown. **Save**,
  or Ctrl+S, writes it to disk.

Agents can edit `GDD.md` directly. Without a draft open, the page follows their
changes. If the file changes on disk while you have unsaved edits, your draft is
kept and **Save** is blocked so neither version is overwritten without asking.
**Discard my draft and load the latest** shows the new file.

## Files in the project folder

| File | Contents |
| --- | --- |
| `game.json` | Title, genres, platforms, description, status and history |
| `GDD.md` | The game design document |

These files travel with the folder: copy or commit them with the game. The list
of which folders are projects is kept on this computer, in
`.mrmak/game-projects.json` in the Workspace, because folder paths differ between
computers. Add the same folder on another computer to see the project there.

### `game.json`

```json
{
  "format": "game-project",
  "version": 1,
  "title": "Sky Islands",
  "genres": ["Platformer", "Cozy"],
  "platforms": ["windows", "switch"],
  "description": "Glide between floating islands.",
  "status": "archived",
  "history": [
    { "at": "2026-11-01T10:00:00.000Z", "status": "developing" },
    { "at": "2026-12-09T15:30:00.000Z", "status": "archived", "reason": "not-fun", "lesson": "Prototype the core loop before the art." }
  ]
}
```

- `title`: one line, up to 120 characters.
- `genres`: up to eight tags of up to 40 characters, unique regardless of case.
- `platforms`: any of `windows`, `macos`, `linux`, `web`, `android`, `ios`,
  `switch`, `playstation`, `xbox`, `vr`.
- `description`: optional, up to 4,000 characters.
- `status`: `idea`, `developing`, `pending`, `released` or `archived`.
- `history`: changes in order, oldest first. `reason` is required for `pending`
  (`lost-interest`, `stuck`, `not-fun-yet`, `waiting`, `other`) and `archived`
  (`not-fun`, `lost-interest`, `too-big`, `replaced`, `finished`, `other`).
  `note` is required when the reason is `other`. `lesson` is only for `archived`.

Mr. Mak checks the file before showing it. A file it cannot read is shown as
**Cannot read** with the problem, and it is never rewritten automatically. Edits
from the page are refused if the file changed since it was read, so an agent's
edit is not overwritten.
