// Runs only against an isolated Workspace. A stand-in `claude` command receives
// the task chat, so no agent account or network is used.
import { expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createService } from '../server.mjs';
import { localDay } from '../workspace.mjs';
import { launchBrowser, desktopAuth } from './browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
await mkdir(path.join(root, '.cache'), { recursive: true });
const repo = await mkdtemp(path.join(root, '.cache', 'board-ui-'));
await cp(path.join(root, 'dist'), path.join(repo, 'ui'), { recursive: true });
await cp(path.join(root, 'public/assets'), path.join(repo, 'ui/assets'), { recursive: true });
await mkdir(path.join(repo, 'workspace/original'), { recursive: true });
await writeFile(path.join(repo, 'workspace/original/report.html'), '<!doctype html><h1>Original custom report</h1>');
await writeFile(path.join(repo, 'workspace/workspace.json'), JSON.stringify({ entities: [{ id: 'original', title: 'Original report', folder: 'original', type: 'standalone', category: 'dev', status: 'active', created: localDay(), steps: [{ name: 'Original', path: 'report.html' }] }] }));
const bin = path.join(repo, 'bin'), home = path.join(repo, 'home');
await mkdir(bin); await mkdir(home);
if (process.platform === 'win32') await writeFile(path.join(bin, 'claude.cmd'), '@echo STAND-IN-AGENT %*\r\n@pause >nul\r\n');
else { await writeFile(path.join(bin, 'claude'), '#!/bin/sh\nprintf \'%s\\n\' "STAND-IN-AGENT $*"\nexec cat\n'); await chmod(path.join(bin, 'claude'), 0o755); }
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH || ''}`;
process.env.CLAUDE_CONFIG_DIR = home; process.env.CODEX_HOME = path.join(home, 'codex');
const transport = { probe: async () => ({ installed: true, ready: true }), enable: async origin => ({ origin }), disable: async () => {} };
const service = await createService({ repo, uiDir: path.join(repo, 'ui'), mobileOptions: { transport }, mcpOptions: { home: repo, env: {} } });
let browser;
try {
  browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await desktopAuth(context, service.urls.workspace);
  const page = await context.newPage(); page.setDefaultTimeout(12000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(service.urls.workspace);
  await page.getByRole('button', { name: '+ New card', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'New Workspace card' });
  await dialog.getByLabel('Card title').fill('Sky Islands plan');
  await dialog.getByRole('radio', { name: /^Board/ }).check();
  await dialog.getByRole('button', { name: 'Create card', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sky Islands plan', exact: true })).toBeVisible();
  const id = new URL(page.url()).hash.slice(2).split('/')[0];
  const entity = JSON.parse(await readFile(path.join(repo, 'workspace/workspace.json'), 'utf8')).entities.find(item => item.id === id);
  assert.equal(entity.category, 'project');
  const cardFile = path.join(repo, 'workspace', entity.folder, 'content.card.json');
  const disk = async () => JSON.parse(await readFile(cardFile, 'utf8'));
  const saved = () => expect(page.locator('.card-save-status')).toHaveText('Saved');
  const column = name => page.getByRole('region', { name: `Stage: ${name}`, exact: true });
  for (const name of ['Concept', 'Pre-production', 'Production', 'Integration', 'Review', 'Release']) await expect(column(name)).toBeVisible();

  // Tasks are added, finished and moved on the board itself; each change is saved at once.
  await column('Concept').getByLabel('New task in Concept').fill('Hero concept');
  await column('Concept').getByRole('button', { name: 'Add', exact: true }).click(); await saved();
  await column('Production').getByLabel('New task in Production').fill('Island blockout');
  await column('Production').getByLabel('New task in Production').press('Enter'); await saved();
  assert.deepEqual((await disk()).items.map(({ title, status, stage }) => ({ title, status, stage })), [{ title: 'Hero concept', status: 'idea', stage: 'concept' }, { title: 'Island blockout', status: 'idea', stage: 'production' }]);
  await page.getByLabel('Status of Hero concept').selectOption('done'); await saved();
  await expect(page.locator('.card-kicker')).toContainText('1 done');
  await expect(page.getByRole('progressbar', { name: 'Tasks done' })).toHaveAttribute('aria-valuenow', '1');
  await page.getByRole('button', { name: 'Move Island blockout to Integration', exact: true }).click(); await saved();
  await expect(column('Integration').getByRole('heading', { name: 'Island blockout' })).toBeVisible();
  assert.equal((await disk()).items[1].stage, 'integration');
  // Dragging a task onto another column moves it there.
  const tile = column('Integration').locator('.board-task'), target = column('Production');
  await tile.dragTo(target); await saved();
  await expect(column('Production').getByRole('heading', { name: 'Island blockout' })).toBeVisible();
  assert.equal((await disk()).items[1].stage, 'production');

  // Start a chat for a task: the stand-in CLI receives a pointer to the board.
  const task = column('Production').locator('.board-task');
  await task.getByRole('button', { name: 'Start chat', exact: true }).click();
  await expect(task.getByLabel('Agent', { exact: true })).toHaveValue('claude');
  await expect(task.getByLabel('Project folder', { exact: true })).toHaveValue('');
  await task.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('.card-save-status')).toHaveText('Chat started');
  await expect(task.locator('.board-chat-state')).toBeVisible();
  await expect(task.getByRole('button', { name: 'Open chat', exact: true })).toBeVisible();
  await expect(page.getByLabel('Status of Island blockout')).toHaveValue('in-progress');
  assert.equal((await disk()).items[1].status, 'in-progress');
  const chat = service.sessions.list().find(item => item.task);
  assert.deepEqual(chat.task, { entityId: id, step: 0, itemId: (await disk()).items[1].id });
  assert.equal(chat.name, 'Island blockout'); assert.equal(chat.group, 'Sky Islands plan'); assert.equal(chat.agent, 'claude');
  // The terminal wraps long lines, so compare without whitespace.
  const screen = async () => (await service.sessions.read(chat.id)).screen.replace(/\s+/g, '');
  await expect.poll(screen, { timeout: 15000 }).toContain("STAND-IN-AGENTWorkonthetask'Islandblockout'fromtheprojectboard'SkyIslandsplan',stage'Production'.");
  assert.ok((await screen()).includes(`\`${cardFile}\``.replace(/\s+/g, '')), 'The first message names the board file');
  assert.ok((await screen()).includes(`--add-dir${path.dirname(cardFile)}`.replace(/\s+/g, '')), 'The agent may read and update the board folder');
  assert.ok(!JSON.stringify(await disk()).includes(chat.id), 'A card never stores chat IDs');
  await page.screenshot({ path: path.join(repo, 'board-1440.png') });

  // An agent reports back by editing the board file; the board follows without a reload.
  const agent = await disk(); agent.items[1].status = 'review'; agent.items[1].body = 'Blockout is ready: **three islands** and one landmark.';
  await writeFile(cardFile, JSON.stringify(agent, null, 2) + '\n');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByLabel('Status of Island blockout')).toHaveValue('review', { timeout: 10000 });
  await task.getByText('Brief', { exact: true }).click();
  await expect(task.locator('.board-task-brief')).toContainText('three islands');

  // Stages are edited in the form. A task of a removed stage returns to the first stage.
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByLabel('Stage 1 name').fill('Brief and concept');
  await page.getByRole('button', { name: 'Remove stage Production', exact: true }).click();
  await page.getByRole('button', { name: '+ Add stage', exact: true }).click();
  await page.getByLabel('Stage 6 name').fill('Post-launch');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  // While a draft is open the board waits: nothing is saved behind the editor's back.
  await expect(page.getByLabel('Status of Hero concept')).toBeDisabled();
  await page.getByRole('button', { name: 'Save', exact: true }).click(); await saved();
  await expect(column('Brief and concept').locator('.board-task')).toHaveCount(2);
  await expect(column('Post-launch')).toBeVisible();
  const final = await disk();
  assert.deepEqual(final.stages.map(stage => stage.name), ['Brief and concept', 'Pre-production', 'Integration', 'Review', 'Release', 'Post-launch']);
  assert.equal(final.items[1].stage, undefined);

  // Narrow windows scroll the columns, never the whole card.
  for (const width of [1280, 820, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('heading', { name: 'Sky Islands plan', exact: true })).toBeVisible();
    assert.equal(await page.locator('.editable-card').evaluate(node => node.scrollWidth <= node.clientWidth + 1), true, `No sideways overflow at ${width}px`);
    await page.screenshot({ path: path.join(repo, `board-${width}.png`) });
  }
  assert.deepEqual(errors, []);
  console.log(`Board UI passed. Screenshots: ${repo}`);
} finally {
  await browser?.close();
  for (const session of service.sessions.list()) await service.sessions.remove(session.id).catch(() => {});
  await service.close();
}
