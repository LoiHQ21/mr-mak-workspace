# Projects: design

Status: **step 1 built on 2026-12-09, waiting for the owner to try it; step 2
not started.** Every point below was agreed on 2026-12-09. How the built part
works: `docs/projects.md`. Decisions made while building are in the
**Decisions** tab.

## The problem it solves

The owner's games go from an idea, through a game design document (GDD), to
implementation with agents. Three things go wrong today:

1. **A prototype turns out not to be fun, and there is nowhere to put that.**
   The project needs to be archived with the reason, and there is no way to do
   that or to remember why later.
2. **The GDD goes stale.** It is written once and stops matching the game as
   implementation changes the design.
3. **The work is split between ChatGPT and Claude.** The GDD is written in one
   tool and implemented in the other, so it is copied by hand.

## Agreed

| Point | Decision |
| --- | --- |
| What a project is | One game |
| Where it lives | Its own folder, chosen with the existing folder picker |
| Where it is shown | A separate **Projects** page, not the Workspace home |
| What each project shows | Title, genre, description, platforms, status |
| Platforms | Several can be picked from a fixed list |
| Statuses | Idea, Developing, Pending, Released, Archived |
| Pending | Can mean anything: lost interest, stuck, not fun, and so on |
| Where the details are stored | A small file inside the project's folder |
| The GDD | A section of the project page |
| The task board built earlier | Left as is, not part of this |
| Genre | Free-text tags; a tag used before can be picked again |
| Reasons, **What did you learn?**, file names, order of work | As proposed below |

## The Projects page

```
 Projects                                               + Add project
 All · Idea · Developing · Pending · Released · Archived

 ┌─────────────────────────────┐  ┌─────────────────────────────┐
 │ Sky Islands      DEVELOPING │  │ Tower Siege         PENDING │
 │ 3D platformer               │  │ Tower defense    Not fun    │
 │ Windows · Switch            │  │ Web · Android               │
 │ A small third-person climb  │  │ Waves of knights against a  │
 │ through floating islands…   │  │ single castle…              │
 │ GDD updated 2 days ago      │  │ GDD updated 3 months ago    │
 └─────────────────────────────┘  └─────────────────────────────┘
```

- One tile per project: title, status, genre, platforms, description, and when
  the GDD was last updated. A Pending or Archived tile also shows its reason.
- Filter by status. Archived is hidden under **All** and shown with
  its own filter, as archived Workspace cards are today.
- **Add project:** choose the folder with the existing picker, then enter the
  details. If the folder already has a project file, its details are read from
  it instead.
- If a folder is moved or deleted, its tile says so and offers
  **Locate folder** or **Remove from list**. Removing never deletes files.

## The project page

```
 ← Projects
 Sky Islands                                      DEVELOPING ▾  Edit details
 3D platformer · Windows · Switch · D:\Games\SkyIslands  (open folder)

 A small third-person climb through floating islands…

 ── GDD ───────────────────────────────── updated 2 days ago · Edit · Import
 ! The project changed 9 days after the GDD was last updated.   Update GDD
 1. Pitch
 2. Core loop
 …

 ── Chats in this folder ──────────────────────────────────────────────────
 Island blockout · Claude Code · working
 + Brainstorm   + Write the GDD   + Build from the GDD

 ── History ───────────────────────────────────────────────────────────────
 2026-12-09  Developing
 2026-11-20  Idea → created
```

### Details and status

- **Edit details** changes title, genre, platforms and description.
- Changing the status to **Pending** or **Archived** asks for a reason and an
  optional note. Reasons:
  - Pending: Lost interest, Stuck, Not fun yet, Waiting on something, Other.
  - Archived: Not fun, Lost interest, Too big, Replaced by another project,
    Finished, Other.
- Archived projects can be restored. Archiving never deletes the folder.
- Archived asks one more optional question, **What did you learn?**,
  so the reason a prototype failed is not lost. Lessons from all archived
  projects can be shown together on the Projects page later (not in step 1).
- Every status change is kept in the project's **History** with its date,
  reason and note.

### GDD section

- The GDD is a Markdown file in the project folder, shown formatted on the page
  and edited with the existing Markdown editor.
- **Import** takes a GDD written elsewhere, such as in ChatGPT, pasted as text
  or chosen as a file. It becomes the project's GDD file.
- A new project's GDD starts from a template with fixed sections, so every
  game's GDD has the same shape. Sections: Pitch, Core loop,
  Controls, Art direction, Scope of the first playable, Platforms, Open
  questions, Change log.
- **Staying current.** The page warns when files in the project folder changed
  after the GDD was last updated. **Update GDD** starts a chat that compares the
  game with the GDD and proposes changes for the owner to approve, then adds a
  line to the GDD's Change log.

### Chats in this folder

- Lists the chats working in the project's folder. Chats already record their
  folder, so nothing new is stored to link them.
- Three ways to start a chat in the folder, with a first message suited to each
  step:
  - **Brainstorm:** explore the idea; ends with a short summary of what to keep.
  - **Write the GDD:** writes or revises the GDD from the template.
  - **Build from the GDD:** implements, reads the GDD first, and updates its
    Change log when the design changes.
- Each lets the owner choose Claude Code or Codex. Codex runs on the owner's
  ChatGPT account, so the GDD can be written with ChatGPT's model without
  copying it between tools.

## Files

Names, in the root of each project folder:

| File | Contents |
| --- | --- |
| `game.json` | Title, genre, platforms, description, status, status history |
| `GDD.md` | The game design document |

The list of which folders are projects is kept on the computer, not in the
Workspace repository, because folder paths differ between computers.

## Order of work

1. **Built.** **Projects page and project page:** add a project, its details file, the
   status with reasons and history, the GDD section with view, edit, import
   and template.
2. **Workflow:** chats in this folder, the three guided chats, the GDD
   staleness warning and **Update GDD**.

## Open questions

None for step 1. All four earlier questions were answered on 2026-12-09:
the reason lists, the file names and **What did you learn?** as proposed, and
genre as free-text tags.
