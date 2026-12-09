# Own app: a project control desk for game and 3D work

Outcome: turn this repository into the owner's own Windows desktop product, where
one game or 3D project is run from its first brief to a release: planned on a
board, worked on by agent chats and reviewed in the Workspace.

## Decisions

- Base: fork of Mr. Mak Workspace 0.6.2 (MIT). Keep its license notice.
- Domain: games and 3D. The existing production skills stay the working method.
- First platform: Windows desktop.
- Name: not chosen yet. Keep the current name and identifiers until it is; the
  rename is one separate pass (see stage 4).

## Stages

1. **Project board. Done.** A third editable card view with ordered stages and
   tasks. A task starts a Claude Code or Codex chat in a chosen project folder
   and shows that chat's state. Format and behavior:
   [docs/editable-cards.md](../../docs/editable-cards.md#project-boards).
   Checks: `desktop/service/test/board-tasks.test.mjs` and
   `desktop/service/test/board-ui.mjs`. Not yet checked on Windows or with a
   signed-in Claude Code or Codex.
2. **Review gate.** A task in Ready for review shows what the agent delivered
   (result note, linked Workspace tab, captures) with Accept and Send back.
   Send back returns the note to the task's chat. Works when a task can be
   accepted or returned without opening the chat.
3. **Brief to plan.** From a project brief, an agent proposes the stages and
   tasks of a board, each with the production skill it needs; the owner approves
   the plan before anything is written. Works when a one-page brief becomes a
   usable board in one approved step.
4. **Rebrand.** Product name, icons, window titles, installer identity
   (`src-tauri/tauri.conf.json`), storage keys, docs and sample content. About
   130 files mention the current name. Needs the chosen name first. Existing
   installs keep their data only if the storage keys and `.mrmak/` folder are
   migrated rather than renamed blindly.
5. **Pipeline run (optional).** An orchestrator moves a project through its
   stages, starting task chats and stopping at each review gate for approval.
   Depends on stages 2 and 3.

## Open questions

- The product name, for stage 4.
- Whether the board should also start chats for Antigravity, OpenCode and Kimi.
  They cannot receive a first message at launch today, so a task chat is limited
  to Claude Code and Codex.
