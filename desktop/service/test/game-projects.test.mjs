import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, writeFile, rm, rename } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createService } from '../server.mjs';
import { validateGame, validateDetails, validateStatusChange, currentStatusEntry, gddTemplate, GAME_MAX_GENRES } from '../game-project-schema.mjs';

const details = (extra = {}) => ({ title: 'Sky Islands', genres: ['3D platformer', 'Cozy'], platforms: ['windows', 'switch'], description: 'A small climb through floating islands.', ...extra });

async function fixture(t) {
  const base = await mkdtemp(path.join(os.tmpdir(), 'mrmak-games-'));
  const repo = path.join(base, 'workspace-repo'), games = path.join(base, 'games');
  await mkdir(path.join(repo, 'workspace'), { recursive: true }); await mkdir(path.join(repo, 'ui'), { recursive: true });
  await writeFile(path.join(repo, 'ui', 'index.html'), '<!doctype html><title>Test</title>');
  await writeFile(path.join(repo, 'workspace', 'workspace.json'), JSON.stringify({ entities: [] }));
  for (const name of ['sky', 'tower', 'moved']) await mkdir(path.join(games, name), { recursive: true });
  const service = await createService({ repo, uiDir: path.join(repo, 'ui') });
  t.after(async () => { await service.close(); assert.equal(path.dirname(base), path.resolve(os.tmpdir())); assert.ok(path.basename(base).startsWith('mrmak-games-')); await rm(base, { recursive: true, force: true }); });
  const request = async (route, body, method) => {
    const response = await fetch(`${service.origin}/api${route}`, { method: method || (body === undefined ? 'GET' : 'POST'), headers: { Authorization: `Bearer ${service.token}`, Origin: service.origin, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  return { base, repo, games, service, request, folder: name => path.join(games, name) };
}

test('game.json is validated strictly, and reasons follow the status', () => {
  const game = { format: 'game-project', version: 1, ...details(), status: 'idea', history: [{ at: '2026-12-01T10:00:00.000Z', status: 'idea' }] };
  assert.equal(validateGame(game).title, 'Sky Islands');
  for (const broken of [{ ...game, version: 2 }, { ...game, extra: 1 }, { ...game, status: 'done' }, { ...game, title: '' }, { ...game, title: 'Two\nlines' }, { ...game, platforms: ['dreamcast'] }, { ...game, platforms: ['web', 'web'] }, { ...game, genres: ['Cozy', 'cozy'] }, { ...game, genres: [' Cozy'] }, { ...game, genres: Array.from({ length: GAME_MAX_GENRES + 1 }, (_, index) => `g${index}`) }, { ...game, history: [{ at: 'yesterday', status: 'idea' }] }, { ...game, history: [{ at: game.history[0].at, status: 'idea', script: 'x' }] }]) assert.throws(() => validateGame(broken));
  assert.throws(() => validateStatusChange({ status: 'pending' }), /why the project is pending/);
  assert.throws(() => validateStatusChange({ status: 'archived', reason: 'stuck' }), /why the project is archived/);
  assert.throws(() => validateStatusChange({ status: 'archived', reason: 'other' }), /note/);
  assert.throws(() => validateStatusChange({ status: 'developing', reason: 'stuck' }), /does not take a reason/);
  assert.throws(() => validateStatusChange({ status: 'pending', reason: 'stuck', lesson: 'x' }), /Only an archived/);
  assert.doesNotThrow(() => validateStatusChange({ status: 'archived', reason: 'other', note: 'Engine licence changed', lesson: 'Check licences first' }));
  assert.doesNotThrow(() => validateDetails({ title: 'No genre yet', genres: [], platforms: [] }));
  const archived = { ...game, status: 'archived', history: [...game.history, { at: '2026-12-02T10:00:00.000Z', status: 'archived', reason: 'not-fun' }, { at: '2026-12-03T10:00:00.000Z', status: 'developing' }, { at: '2026-12-04T10:00:00.000Z', status: 'archived', reason: 'too-big' }] };
  assert.equal(currentStatusEntry(archived).reason, 'too-big');
  const template = gddTemplate(game);
  assert.match(template, /^# Sky Islands: game design document/); assert.match(template, /Windows, Switch/); assert.match(template, /## Change log/);
});

test('adding a project writes game.json into its folder and lists it; the folder rules hold', async t => {
  const { request, folder, repo, base, service } = await fixture(t);
  assert.equal((await fetch(`${service.origin}/api/game-projects`, { headers: { Origin: service.origin } })).status, 401);
  for (const target of [repo, base.split(path.sep)[0] + path.sep, os.homedir(), path.join(base, 'missing'), 'relative/folder', path.join(repo, 'ui', 'index.html')]) assert.equal((await request('/game-projects', { folder: target, details: details() })).status, 400, target);
  assert.equal((await request('/game-projects', { folder: folder('sky'), details: details(), status: 'archived' })).status, 400);
  assert.equal((await request('/game-projects', { folder: folder('sky'), details: { ...details(), platforms: ['n64'] } })).status, 400);
  assert.deepEqual(await readdir(folder('sky')), [], 'A refused request writes nothing');
  const added = await request('/game-projects', { folder: folder('sky'), details: details(), status: 'developing' });
  assert.equal(added.status, 201);
  assert.equal(added.body.state, 'ok'); assert.equal(added.body.game.status, 'developing'); assert.equal(added.body.gdd, null);
  const saved = JSON.parse(await readFile(path.join(folder('sky'), 'game.json'), 'utf8'));
  assert.equal(saved.format, 'game-project'); assert.equal(saved.title, 'Sky Islands'); assert.deepEqual(saved.history.map(entry => entry.status), ['developing']);
  assert.equal((await request('/game-projects', { folder: folder('sky') + path.sep, details: details() })).status, 409, 'The same folder is listed once');
  const list = await request('/game-projects');
  assert.deepEqual(list.body.projects.map(item => item.name), ['sky']); assert.deepEqual(list.body.genres, ['3D platformer', 'Cozy']);
  // The list of folders is local state, never inside the Workspace content.
  const local = JSON.parse(await readFile(path.join(repo, '.mrmak', 'game-projects.json'), 'utf8'));
  assert.deepEqual(local.projects.map(item => item.folder), [folder('sky')]);
});

test('a folder with its own game.json is added as it is, and broken files are reported, not overwritten', async t => {
  const { request, folder } = await fixture(t);
  const existing = { format: 'game-project', version: 1, title: 'Tower Siege', genres: ['Tower defense'], platforms: ['web'], status: 'pending', history: [{ at: '2026-11-01T10:00:00.000Z', status: 'pending', reason: 'not-fun-yet' }] };
  await writeFile(path.join(folder('tower'), 'game.json'), JSON.stringify(existing));
  const probe = await request(`/game-projects/probe?folder=${encodeURIComponent(folder('tower'))}`);
  assert.equal(probe.body.game.title, 'Tower Siege'); assert.equal(probe.body.listedId, null);
  const added = await request('/game-projects', { folder: folder('tower'), details: details({ title: 'Ignored' }) });
  assert.equal(added.status, 201); assert.equal(added.body.game.title, 'Tower Siege');
  assert.deepEqual(JSON.parse(await readFile(path.join(folder('tower'), 'game.json'), 'utf8')), existing);
  await writeFile(path.join(folder('tower'), 'game.json'), '{ not json');
  const listed = (await request('/game-projects')).body.projects[0];
  assert.equal(listed.state, 'invalid'); assert.match(listed.error, /invalid JSON/);
  assert.equal((await request(`/game-projects/${listed.id}/status`, { revision: 'a'.repeat(64), status: 'idea' })).status, 409);
  assert.equal(await readFile(path.join(folder('tower'), 'game.json'), 'utf8'), '{ not json');
});

test('details and status changes need the current revision; Pending and Archived keep their reason in the history', async t => {
  const { request, folder } = await fixture(t);
  const { body: added } = await request('/game-projects', { folder: folder('sky'), details: details() });
  const updated = await request(`/game-projects/${added.id}`, { revision: added.revision, details: details({ title: 'Sky Islands DX', genres: ['Platformer'], platforms: ['web'], description: '' }) }, 'PATCH');
  assert.equal(updated.status, 200); assert.equal(updated.body.game.title, 'Sky Islands DX'); assert.equal('description' in updated.body.game, false);
  assert.equal((await request(`/game-projects/${added.id}`, { revision: added.revision, details: details() }, 'PATCH')).status, 409, 'A stale revision never overwrites');
  assert.equal((await request(`/game-projects/${added.id}/status`, { revision: updated.body.revision, status: 'archived' })).status, 400);
  const pending = await request(`/game-projects/${added.id}/status`, { revision: updated.body.revision, status: 'pending', reason: 'stuck', note: '  Physics jitter on slopes  ', lesson: '' });
  assert.equal(pending.status, 200);
  const archived = await request(`/game-projects/${added.id}/status`, { revision: pending.body.revision, status: 'archived', reason: 'not-fun', lesson: 'Prototype the jump before the islands.' });
  assert.equal(archived.status, 200);
  const history = archived.body.game.history;
  assert.deepEqual(history.map(({ status, reason }) => [status, reason]), [['idea', undefined], ['pending', 'stuck'], ['archived', 'not-fun']]);
  assert.equal(history[1].note, 'Physics jitter on slopes'); assert.equal('lesson' in history[1], false);
  assert.equal(history[2].lesson, 'Prototype the jump before the islands.');
  // An agent edits the file: the app's next write is refused, not merged.
  const file = path.join(folder('sky'), 'game.json'), agent = JSON.parse(await readFile(file, 'utf8')); agent.description = 'Agent note';
  await writeFile(file, JSON.stringify(agent, null, 2));
  assert.equal((await request(`/game-projects/${added.id}/status`, { revision: archived.body.revision, status: 'developing' })).status, 409);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).description, 'Agent note');
});

test('the GDD starts from the template or is imported; replacing it needs its revision and keeps a copy', async t => {
  const { request, folder, repo } = await fixture(t);
  const { body: added } = await request('/game-projects', { folder: folder('sky'), details: details() });
  for (const body of [{}, { mode: 'write' }, { mode: 'import' }, { mode: 'import', text: '   ' }, { mode: 'template', extra: 1 }]) assert.equal((await request(`/game-projects/${added.id}/gdd`, body)).status, 400);
  const started = await request(`/game-projects/${added.id}/gdd`, { mode: 'template' });
  assert.equal(started.status, 200); assert.match(started.body.gddDocument.text, /## Core loop/); assert.ok(started.body.gdd.updatedAt);
  assert.equal(await readFile(path.join(folder('sky'), 'GDD.md'), 'utf8'), started.body.gddDocument.text);
  assert.equal((await request(`/game-projects/${added.id}/gdd`, { mode: 'template' })).status, 409);
  assert.equal((await request(`/game-projects/${added.id}/gdd`, { mode: 'import', text: '# From ChatGPT' })).status, 409, 'No silent replacement');
  const imported = await request(`/game-projects/${added.id}/gdd`, { mode: 'import', text: '# From ChatGPT\n\nA tower defense.', revision: started.body.gddDocument.revision });
  assert.equal(imported.status, 200); assert.equal(imported.body.gddDocument.text, '# From ChatGPT\n\nA tower defense.');
  const backups = await readdir(path.join(repo, '.mrmak', 'markdown-backups'));
  assert.equal(await readFile(path.join(repo, '.mrmak', 'markdown-backups', backups.find(name => name.endsWith('.md'))), 'utf8'), started.body.gddDocument.text);
  // Ordinary edits use the Markdown save with its revision check.
  const saved = await request('/files/markdown', { path: imported.body.gddDocument.path, text: '# Edited', revision: imported.body.gddDocument.revision });
  assert.equal(saved.status, 200);
  assert.equal((await request(`/game-projects/${added.id}`)).body.gddDocument.text, '# Edited');
});

test('a moved folder is located again; removing a project never deletes its files', async t => {
  const { request, folder, games } = await fixture(t);
  const { body: added } = await request('/game-projects', { folder: folder('sky'), details: details() });
  await request(`/game-projects/${added.id}/gdd`, { mode: 'template' });
  await rm(folder('moved'), { recursive: true }); await rename(folder('sky'), path.join(games, 'moved'));
  const missing = await request(`/game-projects/${added.id}`);
  assert.equal(missing.body.state, 'missing');
  assert.equal((await request(`/game-projects/${added.id}/locate`, { folder: folder('tower') })).status, 400, 'A folder without game.json is not the project');
  const located = await request(`/game-projects/${added.id}/locate`, { folder: folder('moved') });
  assert.equal(located.status, 200); assert.equal(located.body.state, 'ok'); assert.equal(located.body.folder, folder('moved'));
  assert.equal((await request(`/game-projects/${added.id}`, undefined, 'DELETE')).status, 200);
  assert.deepEqual((await request('/game-projects')).body.projects, []);
  assert.deepEqual((await readdir(folder('moved'))).sort(), ['GDD.md', 'game.json']);
  assert.equal((await request(`/game-projects/${added.id}`)).status, 404);
});
