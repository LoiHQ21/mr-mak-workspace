// Starts an agent chat for one task of a Workspace board. The task's brief stays
// in the card file; the chat only receives a pointer to it.
import { stageOf } from './card-schema.mjs';

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const startAgents = ['claude', 'codex'];
// Chat and group names accept printable ASCII only.
const plain = (value, max) => String(value || '').replace(/[^\x20-\x7e]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
// The first message is one CLI argument: a single line without double quotes.
const inline = value => String(value || '').replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/"/g, "'").replace(/\s+/g, ' ').trim();

export function taskPrompt({ document, item, file }) {
  const stage = stageOf(document, item);
  return `Work on the task '${inline(item.title)}' from the project board '${inline(document.title)}'${stage ? `, stage '${inline(stage.name)}'` : ''}. `
    + `First read the board file: \`${file}\`. The task has the ID ${item.id}; its notes and prompt there are your brief. `
    + `When the result is ready to review, set that task's status to review in the board file and add a short result note to its notes. `
    + 'Leave every other task unchanged. Ask before paid generations or destructive changes.';
}

export async function startBoardTask({ cards, sessions, id, step, itemId, options, bypass = false }) {
  if (!options || typeof options !== 'object' || Array.isArray(options) || Object.keys(options).some(key => !['agent', 'cwd', 'effort', 'revision'].includes(key))) fail('Choose an agent for this task.');
  const { agent, cwd, effort, revision } = options;
  if (!startAgents.includes(agent)) fail('A board task starts a Claude Code or Codex chat. Open other agents with New chat.');
  if (cwd !== undefined && (typeof cwd !== 'string' || !cwd.trim())) fail('Choose a project folder for this task.');
  const snapshot = await cards.read(id, step);
  if (snapshot.document.template !== 'board') fail('This card is not a project board.', 404);
  if (snapshot.revision !== revision) fail('This board changed on disk. Review the latest version before starting the task.', 409);
  const item = snapshot.document.items.find(entry => entry.id === itemId);
  if (!item) fail('This task is no longer on the board.', 404);
  const target = await cards.resolve(id, step);
  const session = await sessions.create({
    agent, cwd, effort, bypass,
    name: plain(item.title, 100) || 'Board task',
    group: plain(snapshot.document.title, 60) || undefined,
    task: { entityId: id, step, itemId },
    initialPrompt: taskPrompt({ document: snapshot.document, item, file: target.file }),
    readDir: target.root,
  });
  if (item.status && item.status !== 'idea') return { session, card: snapshot };
  try {
    const document = { ...snapshot.document, items: snapshot.document.items.map(entry => entry.id === itemId ? { ...entry, status: 'in-progress' } : entry) };
    return { session, card: await cards.save(id, step, { document, revision }) };
  } catch {
    // The chat is already running; the status is a convenience the user can set by hand.
    return { session, card: null, warning: 'The chat started, but the task status could not be updated. Set it to In progress on the board.' };
  }
}
