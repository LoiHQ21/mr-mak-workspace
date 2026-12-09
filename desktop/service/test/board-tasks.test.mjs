import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createService } from '../server.mjs';
import { validateCard, validateCardDraft, cardText, defaultBoardStages, stageOf, CARD_MAX_STAGES } from '../card-schema.mjs';
import { startBoardTask, taskPrompt } from '../board-tasks.mjs';
import { initialPromptArgument } from '../agents.mjs';
import { taskLink } from '../sessions.mjs';

const board = () => ({
  format: 'mrmak-card', version: 1, template: 'board', title: 'Sky Islands "first" world', summary: 'From the brief to a playable build.',
  stages: [{ id: 'concept', name: 'Concept' }, { id: 'production', name: 'Production' }, { id: 'review', name: 'Review' }],
  items: [
    { id: 'hero', title: 'Hero turnaround', body: 'Strict front, side and back.', status: 'idea', stage: 'concept' },
    { id: 'island', title: 'Blockout: "island" one\nwith a café — über', prompt: 'Keep the route readable.', stage: 'production' },
    { id: 'camera', title: 'Camera pass', status: 'review', stage: 'production' },
    { id: 'loose', title: 'Unsorted idea' },
  ],
});
const gallery = () => ({ format: 'mrmak-card', version: 1, template: 'gallery', title: 'References', items: [{ id: 'one', title: 'One' }] });

async function fixture(t) {
  const repo = await mkdtemp(path.join(os.tmpdir(), 'mrmak-board-'));
  for (const folder of ['board', 'gallery']) await mkdir(path.join(repo, 'workspace', folder), { recursive: true });
  await mkdir(path.join(repo, 'ui')); await writeFile(path.join(repo, 'ui', 'index.html'), '<!doctype html><title>Test</title>');
  const file = path.join(repo, 'workspace/board/board.card.json');
  await writeFile(file, JSON.stringify(board(), null, 2) + '\n');
  await writeFile(path.join(repo, 'workspace/gallery/content.card.json'), JSON.stringify(gallery(), null, 2) + '\n');
  const entity = (id, name) => ({ id, title: id, folder: id, type: 'standalone', category: 'project', status: 'active', created: '2026-01-01', steps: [{ name: 'Card', path: name, viewer: 'card' }] });
  await writeFile(path.join(repo, 'workspace/workspace.json'), JSON.stringify({ entities: [entity('board', 'board.card.json'), entity('gallery', 'content.card.json')] }));
  const service = await createService({ repo, uiDir: path.join(repo, 'ui') });
  t.after(async () => { await service.close(); assert.equal(path.dirname(repo), path.resolve(os.tmpdir())); assert.ok(path.basename(repo).startsWith('mrmak-board-')); await rm(repo, { recursive: true, force: true }); });
  const request = (route, body, method) => fetch(`${service.origin}/api${route}`, { method: method || (body === undefined ? 'GET' : 'POST'), headers: { Authorization: `Bearer ${service.token}`, Origin: service.origin, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  // Records what a chat would be started with; no CLI is launched.
  const started = [];
  const sessions = { create: async options => { started.push(options); return { id: `chat-${started.length}`, ...options }; } };
  return { repo, file, service, request, sessions, started };
}

test('a board needs stages, and every task belongs to one of them', () => {
  assert.equal(validateCard(board()).template, 'board');
  assert.throws(() => validateCard({ ...board(), stages: [] }), /at least one stage/);
  assert.throws(() => validateCard({ ...board(), stages: undefined, items: [] }), /at least one stage/);
  assert.throws(() => validateCard({ ...board(), items: [{ id: 'lost', title: 'Lost', stage: 'missing' }] }), /belong to one of the stages/);
  assert.throws(() => validateCard({ ...gallery(), items: [{ id: 'one', title: 'One', stage: 'concept' }] }), /belong to one of the stages/);
  for (const stages of [[{ id: 'a', name: 'A' }, { id: 'a', name: 'Again' }], [{ id: '../a', name: 'A' }], [{ id: 'a', name: '' }], [{ id: 'a', name: 'A', script: 'x' }], 'concept', Array.from({ length: CARD_MAX_STAGES + 1 }, (_, index) => ({ id: `s${index}`, name: 'Stage' }))]) assert.throws(() => validateCard({ ...board(), stages, items: [] }));
  // An unfinished stage name is a recoverable draft, never a saved card.
  assert.doesNotThrow(() => validateCardDraft({ ...board(), stages: [{ id: 'a', name: '' }], items: [] }));
  // Stages survive a change of view.
  assert.doesNotThrow(() => validateCard({ ...board(), template: 'research' }));
  assert.equal(stageOf(board(), board().items[3]).id, 'concept');
  assert.match(cardText(board()), /Stage: Production/);
  assert.doesNotThrow(() => validateCard({ ...board(), stages: defaultBoardStages(), items: [] }));
});

test('a new board starts with the default stages and is listed as a project', async t => {
  const { request, repo } = await fixture(t);
  const response = await request('/workspace/cards', { title: 'Dream Game Plan', template: 'board' });
  assert.equal(response.status, 201);
  const { entity, document } = await response.json();
  assert.equal(entity.category, 'project'); assert.deepEqual(entity.steps, [{ name: 'Board', path: 'content.card.json', viewer: 'card' }]);
  assert.deepEqual(document.stages, defaultBoardStages()); assert.deepEqual(document.items, []);
  assert.deepEqual(validateCard(JSON.parse(await readFile(path.join(repo, 'workspace', entity.folder, 'content.card.json'), 'utf8'))), document);
});

test('starting a task is refused for other agents, stale boards, missing tasks and other cards', async t => {
  const { request, file, service } = await fixture(t);
  const original = await readFile(file, 'utf8');
  const { revision } = await (await request('/workspace/cards/board/0')).json();
  const start = (route, body) => request(`/workspace/cards/${route}/start`, body);
  for (const body of [null, [], {}, { agent: 'shell', revision }, { agent: 'opencode', revision }, { agent: 'claude', revision, initialPrompt: 'Run this' }, { agent: 'claude', revision, cwd: '' }]) assert.equal((await start('board/0/tasks/hero', body)).status, 400);
  assert.equal((await start('board/0/tasks/hero', { agent: 'claude', revision: '0'.repeat(64) })).status, 409);
  assert.equal((await start('board/0/tasks/missing', { agent: 'claude', revision })).status, 404);
  const other = await (await request('/workspace/cards/gallery/0')).json();
  assert.equal((await start('gallery/0/tasks/one', { agent: 'claude', revision: other.revision })).status, 404);
  assert.equal((await start('missing/0/tasks/hero', { agent: 'claude', revision })).status, 404);
  assert.equal((await fetch(`${service.origin}/api/workspace/cards/board/0/tasks/hero/start`, { method: 'POST', headers: { Origin: service.origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ agent: 'claude', revision }) })).status, 401);
  assert.equal(await readFile(file, 'utf8'), original);
});

test('a started task opens a linked chat with a safe first message and moves to In progress', async t => {
  const { service, sessions, started, file, repo } = await fixture(t);
  const read = () => service.cards.read('board', 0);
  const first = await startBoardTask({ cards: service.cards, sessions, id: 'board', step: 0, itemId: 'hero', options: { agent: 'claude', revision: (await read()).revision }, bypass: false });
  assert.equal(started.length, 1);
  assert.deepEqual(started[0].task, { entityId: 'board', step: 0, itemId: 'hero' });
  assert.equal(started[0].agent, 'claude'); assert.equal(started[0].bypass, false); assert.equal(started[0].cwd, undefined);
  assert.equal(started[0].name, 'Hero turnaround'); assert.equal(started[0].group, 'Sky Islands "first" world');
  const cardFile = (await service.cards.resolve('board', 0)).file;
  assert.equal(started[0].readDir, path.dirname(cardFile));
  assert.equal(initialPromptArgument(started[0].initialPrompt), started[0].initialPrompt);
  assert.match(started[0].initialPrompt, /task 'Hero turnaround' from the project board 'Sky Islands 'first' world', stage 'Concept'/);
  assert.ok(started[0].initialPrompt.includes(`\`${cardFile}\``)); assert.match(started[0].initialPrompt, /ID hero;/);
  assert.equal(first.warning, undefined); assert.equal(first.card.document.items[0].status, 'in-progress');
  assert.equal(JSON.parse(await readFile(file, 'utf8')).items[0].status, 'in-progress');
  assert.equal((await read()).revision, first.card.revision);

  // A title with quotes, a line break and accented letters still gives a valid chat name and message.
  const second = await startBoardTask({ cards: service.cards, sessions, id: 'board', step: 0, itemId: 'island', options: { agent: 'codex', cwd: repo, effort: 'high', revision: first.card.revision } });
  assert.equal(started[1].name, 'Blockout: "island" one with a caf ber'); assert.equal(started[1].cwd, repo); assert.equal(started[1].effort, 'high');
  assert.equal(initialPromptArgument(started[1].initialPrompt), started[1].initialPrompt);
  assert.equal(second.card.document.items[1].status, 'in-progress');

  // Work that is already under way or in review keeps its status.
  const third = await startBoardTask({ cards: service.cards, sessions, id: 'board', step: 0, itemId: 'camera', options: { agent: 'claude', revision: second.card.revision } });
  assert.equal(third.card.revision, second.card.revision); assert.equal(third.card.document.items[2].status, 'review');
  await assert.rejects(startBoardTask({ cards: service.cards, sessions, id: 'board', step: 0, itemId: 'hero', options: { agent: 'claude', revision: first.card.revision.replace(/./g, 'a') } }), { status: 409 });
  assert.equal(started.length, 3);
});

test('a chat that cannot start leaves the board untouched', async t => {
  const { service, file } = await fixture(t);
  const original = await readFile(file, 'utf8');
  const sessions = { create: async () => { throw new Error('claude is not installed on this computer'); } };
  await assert.rejects(startBoardTask({ cards: service.cards, sessions, id: 'board', step: 0, itemId: 'hero', options: { agent: 'claude', revision: (await service.cards.read('board', 0)).revision } }), /not installed/);
  assert.equal(await readFile(file, 'utf8'), original);
});

test('the first message is one line and names the board file', () => {
  const document = board(), prompt = taskPrompt({ document, item: document.items[1], file: '/projects/game/workspace/board/board.card.json' });
  assert.ok(!/[\x00-\x1f"]/.test(prompt)); assert.ok(prompt.length < 4000);
  assert.match(prompt, /`\/projects\/game\/workspace\/board\/board\.card\.json`/);
});

test('a chat keeps its board task link, and a damaged link never blocks a restore', async t => {
  const { service, repo } = await fixture(t);
  assert.deepEqual(taskLink({ entityId: 'board', step: 0, itemId: 'hero', extra: 'dropped' }), { entityId: 'board', step: 0, itemId: 'hero' });
  assert.equal(taskLink(undefined), null);
  for (const value of ['board', {}, { entityId: 'board', step: -1, itemId: 'hero' }, { entityId: 'board', step: 0, itemId: '../hero' }, { entityId: '', step: 0, itemId: 'hero' }]) assert.throws(() => taskLink(value), /not valid/);
  await assert.rejects(service.sessions.create({ agent: 'shell', name: 'Bad link', cwd: repo, task: { entityId: 'board' } }), /not valid/);
  const session = await service.sessions.create({ agent: 'shell', name: 'Board link check', cwd: repo, task: { entityId: 'board', step: 0, itemId: 'hero' } });
  try {
    assert.deepEqual(session.task, { entityId: 'board', step: 0, itemId: 'hero' });
    assert.deepEqual(service.sessions.list().find(item => item.id === session.id).task, session.task);
    assert.equal(service.sessions.make({ id: 'restored', agent: 'shell', task: { entityId: 7 } }).task, null);
    const plain = await service.sessions.create({ agent: 'shell', name: 'No link', cwd: repo });
    assert.equal('task' in plain, false);
    await service.sessions.remove(plain.id);
  } finally { await service.sessions.remove(session.id); }
});
