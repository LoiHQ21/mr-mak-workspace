# Discussion and decision log

A record of what was asked, which options were on the table, what was chosen and
why. Newest session first. Add to this file in the same session as the
discussion; do not rewrite earlier entries, add a dated correction instead.

## 2026-12-09 (continued): Projects step 1 built

### The owner's answers to the open questions

| Question | Answer |
| --- | --- |
| Reason lists for Pending and Archived | OK as proposed |
| **What did you learn?** when archiving | Yes. The answers can be compiled into a list later |
| Genre | Free text, as tags: once a tag exists it can be picked again |
| File names `game.json` and `GDD.md` | OK |
| Order of work (step 1, then step 2) | OK |

### What was built (step 1)

- **Projects** in the top-left switch of the desktop Workspace (**Workspace |
  Projects**), at `#/projects`. One tile per game; filters by status; **All**
  hides archived projects.
- **Add project** uses the existing recent-folders picker or a typed path. A
  folder with a `game.json` is added as it is; otherwise the details are asked
  and written there.
- The project page: details, **Open folder**, **Change status**, **Edit
  details**, the GDD section and the history.
- User guide and file format: `docs/projects.md`.

### Decisions made while building

| Decision | Why |
| --- | --- |
| The list of project folders is stored on the computer (`.mrmak/game-projects.json`), not in `game.json` or the repository | Folder paths differ between computers; `game.json` and `GDD.md` travel with the folder |
| An existing `game.json` is never rewritten when a folder is added, and an unreadable one is shown as **Cannot read**, never repaired automatically | The file may come from another computer or an agent |
| Every save checks the file did not change since it was read, and is refused if it did | Agents edit the same files; no edit is silently lost |
| The GDD section has its own editor instead of reusing the Workspace Markdown document | It must follow agents' changes on disk while no draft is open, and keep a draft when the file changes underneath it |
| Importing over an existing GDD keeps a backup in `.mrmak/markdown-backups` | A pasted GDD can replace a long document by mistake |
| The drive root, the home folder and the Workspace cannot be projects | A project's files are written into its folder |
| Removing a project only takes it off the list | Folders and files are never deleted from the app |
| Up to 8 genres per project, platforms from a fixed list of 10 | Keeps tiles readable; the list covers the usual targets |
| Projects is desktop-only for now; the phone view does not show it | It reads folders on the computer |

### Not part of step 1

- The list of lessons from archived projects (a roadmap item in **Later**).
- Step 2: chats in the folder, the three guided chats, the staleness warning and
  **Update GDD** (a roadmap item in **Next**).

## 2026-12-09 (continued): Projects design answers

| Question | Owner's answer |
| --- | --- |
| The GDD | A section of the project page |
| Statuses | Idea, Developing, Pending, Released, Archived are right. Pending can mean anything: lost interest, stuck somewhere, gameplay not fun |
| Platform | Pick several from a list |
| Where the overview sits | A separate page |
| Where the details are stored | A small file inside the project's folder |
| What hurts most today | A prototype turns out not to be fun and needs archiving, with no way to do it or to record why. The GDD goes stale and inconsistent. Working between ChatGPT and Claude |

The full proposal built from these answers is in the **Projects design** tab.
It is not built yet. Open points are listed at its end.
(Correction, later the same day: the open points were answered and step 1 was
built; see the entry above.)

## 2026-12-09 (continued): a board of all projects

### Correction

The owner meant **a board of all their projects**, where each project is one
tile. What was built is a board of tasks inside one project. It was built on that
misunderstanding.

Decision: leave the task board as it is and stop working on it. The roadmap items
that built on it (Review gate, Brief to plan) are on hold.

### The owner's answers

| Question | Answer |
| --- | --- |
| What counts as a project | One game is one project |
| Phases | None today. The workflow is: ideation (ChatGPT or Claude), then a game design document (GDD) written with ChatGPT, then implementation and iteration with Claude. The owner thinks this workflow can be improved |
| What the overview shows for each project | Title, genre, description, platform and status (for example developing, pending, archived) |
| Where a project lives | Each project is its own folder, chosen with the existing folder picker |
| The task board already built | Leave as is |

### Proposal under discussion (not decided)

- A Projects overview with one tile per game: title, status, genre, platform,
  description, folder.
- **Add project** uses the existing folder picker, then asks for the details.
- A project's page shows its details, its GDD if there is one, its chats in that
  folder, and a button to start a chat there.
- Open design questions: the list of statuses, whether platform is a fixed list,
  where the overview sits in the app, and whether the details are stored in a
  small file inside the project folder or only in the app.
- Workflow ideas: keep the GDD as a file in the project folder so every agent
  reads the same version; write it inside the app (Codex uses the ChatGPT
  account, so no copying between tools); keep it current as implementation
  changes the design.



### The request

Use this repository (Mr. Mak Workspace 0.6.2, MIT licensed) as the base and
expand it into the owner's own app.

### Direction

| Question | Options offered | Chosen |
| --- | --- | --- |
| How to build on the base | Fork into an own product; keep it as Mr. Mak and add features; build a separate app inside it under `projects/` | **Fork into an own product** |
| What it should add | Agent chat and orchestration; Workspace and content; a different domain; not decided | **All three**, plus the owner's own words: features that let them control a project from start to end |
| First platform | Windows, macOS, Linux, web or phone first | **Windows desktop** |
| Domain | Software and apps; games and 3D; content and media; any kind of project | **Games and 3D** |
| First thing to build | Project board; rebrand first; hands-off pipeline | **Project board** |
| App name | Not decided yet; ask for suggestions | **Not decided yet** |

Why the board came first: start-to-end control needs one place that holds the
stages and tasks of a project. The review gate, the brief-to-plan step and any
automated pipeline all need that place to exist. A hands-off pipeline without it
was judged larger and riskier. The rebrand was deferred because it needs the
name, and it is a mechanical change that can be done in one pass later.

### Baseline before any change

- Install, build and lint passed.
- Service tests: 195 passed, 8 skipped, 1 failed. The failure is
  "POSIX process-tree termination also stops children of a non-leader launcher"
  in `desktop/service/test/platform.test.mjs`. It failed in the Linux container
  the work was done in, before and after the changes. Whether it fails on
  Windows is unknown.

### Design decisions for the board

| Decision | Reason |
| --- | --- |
| A board is a third view of the existing editable card, not a new system | It reuses saving, conflict checks, backups, the phone preview and the rule that agents edit the same file |
| Stages are stored in the card file and stay there when the view changes | Switching between Gallery, Research and Board must not lose content |
| Stage and status are separate | Stage is where the task sits in the project; status is the state of the work |
| Default stages: Concept, Pre-production, Production, Integration, Review, Release | They match the game and 3D production skills already in the repository |
| The link between a task and its chats lives in local chat state, not in the card | Card files are shared content; chat IDs are runtime data of one computer, and the repository rules keep runtime state out of Git |
| The first message points to the board file instead of carrying the brief | A first message is one command-line argument: one line, 4,000 characters, no double quotes. The file has no such limits and stays the single source |
| Only Claude Code and Codex can be started from a task | The other agents cannot receive a first message at launch |
| Starting a chat moves a To do task to In progress; the agent sets Ready for review; only the owner sets Done | Acceptance stays a human decision |
| Board controls save at once, and are disabled while a form draft is unsaved | Nothing is written behind the editor |
| A task chat uses the default permission setting | Same as the **+** button; bypass stays a deliberate per-chat choice |

### How to try a change without the desktop build

The released installer of the original project does not contain these changes,
and building the desktop shell needs Rust and Microsoft C++ Build Tools. Running
`npm run desktop:service` and opening its printed link by hand led to the screen
"Open Mr. Mak from its desktop launcher".

Cause: the service rejected the page's access key. The key is the last part of
the link and is kept only in memory. Three things were reproduced that give
exactly that screen: refreshing the tab, a link whose end was cut off when
copied, and a link cut at an `&` by a command prompt. Which one happened was not
determined.

Outcome: `npm run desktop:browser` was added. It builds the interface, starts
the service and opens Workspace and Chats in the default browser with complete
links. Pressing Enter in its terminal opens fresh tabs after a refresh. The owner
confirmed on Windows that the tabs open and the project board is shown.

Found afterwards: the build leaves out the logo files in `public/assets`, so the
preview showed a broken logo image. The launcher now copies them into the build
folder, the same way the desktop bundle does.

Option not taken: keeping the key in browser storage or in the address bar so a
refresh would survive. The original project moved the key to memory on purpose in
0.6.1, and a preview convenience was not judged worth weakening that.

### Documentation

The owner asked how the project board works and asked that everything
brainstormed and discussed be documented for future reference.

Outcome: the Workspace card **Own App** was created and pinned, with three tabs:
a roadmap kept as a project board, a guide to how the board works, and this log.
`projects/own-app/README.md` stays the short specification and points here.
The standing request is recorded in `context/preferences.md`, which agents read
before working.

Why a Workspace card: it is readable and editable in the app itself, and the
roadmap is a real board the owner can use while trying the feature.

### State at the end of the session

- Done: project board, task chats, example board in My Dream Game, format
  documentation, agent authoring guidance, browser preview launcher.
- Confirmed by the owner on Windows: the browser preview opens and shows the board.
- Not yet confirmed: Start chat on Windows with a signed-in Claude Code or
  Codex; the built desktop app.
- Standing request from the owner: everything brainstormed and discussed is
  documented for future reference. Recorded in `context/preferences.md`.

### Open questions

- The product name. The rebrand waits on it.
- Whether tasks should also start Antigravity, OpenCode and Kimi chats. It needs
  another way to deliver the first message.
- Whether the next step is the review gate, as proposed, or something the owner
  finds missing after using the board.
