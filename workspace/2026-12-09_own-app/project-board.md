# How the project board works

A board is one way to view an editable Workspace card. It shows a project as
stages from left to right, with tasks under each stage. Any task can be handed
to an agent chat, and the board shows what that chat is doing.

## The two things every task has

- **Stage** is where the task sits in the project: Concept, Pre-production,
  Production, Integration, Review or Release by default. Stages are the columns.
- **Status** is the state of the work on it: To do, In progress, Ready for
  review or Done. Status is the menu on the task and the colour on its left edge.

They are independent. Moving a task to another stage does not change its status,
and finishing a task does not move it. The header counts tasks that are Done.

## What you can do on the board

All of this happens in **Preview**, and each change is saved immediately:

| Action | How |
| --- | --- |
| Add a task | Type under a stage in **Add a task…** and press Add or Enter |
| Change status | Use the menu at the top of the task |
| Move to another stage | Arrow buttons, or drag the task onto another column |
| Read the details | Open **Brief** on the task |
| Hand it to an agent | **Start chat** |

**Edit** opens the form for everything else: the title and introduction, the
stage list (rename, reorder, add, remove), and each task's notes, prompt, image
and source link. Form changes are a draft until you press **Save**. While a
draft is open, the controls on the board are disabled, so the two ways of
editing cannot overwrite each other.

Removing a stage does not delete its tasks. They return to the first stage.

## What Start chat does

1. You pick the agent (Claude Code or Codex) and the project folder the work
   happens in. "This Workspace" is the default. The folder you pick is remembered
   for that board on this computer.
2. A new chat opens in that folder. It is named after the task and placed in a
   chat group named after the board.
3. The agent receives one first message. It names the task, the board and the
   stage, gives the path of the board file, and asks the agent to read the
   task's notes and prompt there as its brief.
4. If the task was To do, it becomes In progress.
5. The task now shows the chat's state: the agent is working, it is waiting for
   your answer, it finished and you have an unread reply, or the chat is closed.
   **Open chat** brings the chat forward, or reopens a closed one from History.
   **New chat** starts another chat for the same task.

The chat uses your default permission setting, the same as the **+** button in
Chats. It is a real agent session on your own Claude Code or Codex account.

## How the result comes back

The first message asks the agent to report in the board file when the work is
ready: set the task's status to Ready for review and add a short result note to
its notes. The board rereads the file every few seconds, so the task changes on
screen without a reload.

You decide when a task is Done. Agents are told to stop at Ready for review.

## Where things are stored

- **The board** is one file, for example
  `workspace/2026-12-09_own-app/roadmap.card.json`. It holds the title,
  introduction, stage list and tasks. It is an ordinary project file: it can be
  committed, shared and edited by an agent with its normal file tools.
- **The link between a task and its chats** is stored with the chats, in
  `.mrmak/sessions.json` on this computer. That folder is not committed. The
  board file never contains chat IDs.
- **Earlier versions** of a board saved from the app are kept in
  `.mrmak/card-backups/`.

If the board file changes on disk while you have an unsaved draft, the editor
keeps your draft, stops the save and asks you to review the latest version.

## Limits today

- Only Claude Code and Codex can be started from a task. Other agents cannot
  receive a first message when they open.
- The agent is asked to report back on the board, but nothing forces it to. If it
  does not, set the status yourself.
- There is no accept or send-back step yet. That is the next item on the roadmap.
- Tasks have no due dates, owners or dependencies.
- Changing a task's status does not move it between stages, and the reverse.
- The phone view and the plain browser preview show a board read-only.
- Not yet confirmed on Windows with a signed-in agent: Start chat. It was tested
  with a stand-in command in place of the real CLI.

## For agents and developers

- Format and validation rules: [editable cards](../../docs/editable-cards.md#project-boards).
- Schema and default stages: `desktop/service/card-schema.mjs`.
- Starting a task chat and its first message: `desktop/service/board-tasks.mjs`.
- Board view: `src/components/BoardContent.tsx`. Editor: `src/components/EditableCard.tsx`.
- Checks: `desktop/service/test/board-tasks.test.mjs` and
  `desktop/service/test/board-ui.mjs`.
