// Runs only against an isolated Workspace and temporary game folders.
import { expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createService } from '../server.mjs';
import { localDay } from '../workspace.mjs';
import { launchBrowser, desktopAuth } from './browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
await mkdir(path.join(root, '.cache'), { recursive: true });
const repo = await mkdtemp(path.join(root, '.cache', 'projects-ui-'));
const games = await mkdtemp(path.join(root, '.cache', 'projects-games-'));
await cp(path.join(root, 'dist'), path.join(repo, 'ui'), { recursive: true });
await cp(path.join(root, 'public/assets'), path.join(repo, 'ui/assets'), { recursive: true });
await mkdir(path.join(repo, 'workspace/original'), { recursive: true });
await writeFile(path.join(repo, 'workspace/original/report.html'), '<!doctype html><h1>Original custom report</h1>');
await writeFile(path.join(repo, 'workspace/workspace.json'), JSON.stringify({ entities: [{ id: 'original', title: 'Original report', folder: 'original', type: 'standalone', category: 'dev', status: 'active', created: localDay(), steps: [{ name: 'Original', path: 'report.html' }] }] }));
const sky = path.join(games, 'Sky Islands'), moss = path.join(games, 'Moss Knight');
await mkdir(sky); await mkdir(moss);
// A folder that already has its details, written by another computer or an agent.
await writeFile(path.join(moss, 'game.json'), JSON.stringify({ format: 'game-project', version: 1, title: 'Moss Knight', genres: ['Metroidvania'], platforms: ['windows'], description: 'A knight made of moss.', status: 'developing', history: [{ at: '2026-11-01T10:00:00.000Z', status: 'developing' }] }, null, 2));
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

  // The top bar switches between the Workspace cards and Projects.
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your games', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '+ New card', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'No projects yet' })).toBeVisible();

  // Add a new project: details, genre tags and several platforms.
  await page.getByRole('button', { name: 'Add your first project' }).click();
  let dialog = page.getByRole('dialog', { name: 'Add a project' });
  await dialog.getByLabel('Game folder').fill(sky);
  await expect(dialog.getByLabel('Title')).toHaveValue('Sky Islands');
  await dialog.getByLabel('Title').fill('Sky Islands: Drift');
  await dialog.getByLabel('Add a genre').fill('Platformer, Cozy');
  await dialog.getByLabel('Add a genre').press('Enter');
  await expect(dialog.locator('.genre-chip')).toHaveText(['Platformer×', 'Cozy×']);
  await dialog.getByText('Windows', { exact: true }).click();
  await dialog.getByText('Switch', { exact: true }).click();
  await dialog.getByLabel('Description').fill('Glide between floating islands.');
  await dialog.getByLabel('Status').selectOption('developing');
  await page.screenshot({ path: path.join(repo, 'add-dialog.png') });
  await dialog.getByRole('button', { name: 'Add project', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sky Islands: Drift', level: 1 })).toBeVisible();
  const skyGame = async () => JSON.parse(await readFile(path.join(sky, 'game.json'), 'utf8'));
  let game = await skyGame();
  assert.deepEqual({ title: game.title, genres: game.genres, platforms: game.platforms, status: game.status }, { title: 'Sky Islands: Drift', genres: ['Platformer', 'Cozy'], platforms: ['windows', 'switch'], status: 'developing' });
  await expect(page.locator('.project-meta')).toContainText('Windows · Switch');

  // A folder that already has a game.json is added as it is, without asking for details.
  await page.getByRole('link', { name: '← Projects' }).click();
  await page.getByRole('button', { name: '+ Add project' }).click();
  dialog = page.getByRole('dialog', { name: 'Add a project' });
  await dialog.getByLabel('Game folder').fill(moss);
  await expect(dialog).toContainText('already has a game.json for Moss Knight');
  await expect(dialog.getByLabel('Title')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Add project', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Moss Knight', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: '← Projects' }).click();
  // Adding the same folder again points to the listed project.
  await page.getByRole('button', { name: '+ Add project' }).click();
  dialog = page.getByRole('dialog', { name: 'Add a project' });
  await dialog.getByLabel('Game folder').fill(sky);
  await expect(dialog).toContainText('already in your projects');
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  // Tiles show the overview; genres used before are offered as tags.
  const tile = title => page.locator('a.project-tile', { has: page.getByRole('heading', { name: title, exact: true }) });
  await expect(page.locator('a.project-tile')).toHaveCount(2);
  await expect(tile('Sky Islands: Drift')).toContainText('Developing');
  await expect(tile('Sky Islands: Drift')).toContainText('No GDD yet');
  await expect(tile('Moss Knight')).toContainText('Metroidvania');
  await tile('Moss Knight').click();
  await page.getByRole('button', { name: 'Edit details' }).click();
  dialog = page.getByRole('dialog', { name: 'Edit details' });
  await dialog.getByRole('button', { name: '+ Cozy' }).click();
  await dialog.getByLabel('Add a genre').fill('cozy');
  await dialog.getByLabel('Add a genre').press('Enter');
  await expect(dialog.locator('.genre-chip')).toHaveText(['Metroidvania×', 'Cozy×']);
  await dialog.getByRole('button', { name: 'Save details' }).click();
  await expect(page.locator('.project-genres')).toContainText('Cozy');

  // Pending needs a reason; Other needs a note; the history keeps both.
  await page.getByRole('button', { name: 'Change status' }).click();
  dialog = page.getByRole('dialog', { name: 'Change status' });
  await dialog.getByText('Pending', { exact: true }).click();
  const submit = dialog.getByRole('button', { name: 'Change status', exact: true });
  await expect(submit).toBeDisabled();
  await dialog.getByText('Other', { exact: true }).click();
  await expect(submit).toBeDisabled();
  await dialog.getByLabel(/^Note/).fill('Waiting for the art pass from a friend.');
  await submit.click();
  await expect(page.locator('.project-title-row')).toContainText('PendingOther');
  await expect(page.locator('.project-history li').first()).toContainText('Waiting for the art pass from a friend.');

  // Archive with a reason and a lesson.
  await page.getByRole('button', { name: 'Change status' }).click();
  dialog = page.getByRole('dialog', { name: 'Change status' });
  await dialog.getByText('Archived', { exact: true }).click();
  await dialog.getByText('Not fun', { exact: true }).click();
  await dialog.getByLabel(/What did you learn/).fill('Prototype the core loop before the art.');
  await page.screenshot({ path: path.join(repo, 'status-dialog.png') });
  await dialog.getByRole('button', { name: 'Archive project' }).click();
  await expect(page.locator('.project-history-lesson').first()).toHaveText('Learned: Prototype the core loop before the art.');
  game = JSON.parse(await readFile(path.join(moss, 'game.json'), 'utf8'));
  assert.equal(game.status, 'archived');
  assert.deepEqual(game.history.map(({ status, reason }) => [status, reason]), [['developing', undefined], ['pending', 'other'], ['archived', 'not-fun']]);
  assert.equal(game.history.at(-1).lesson, 'Prototype the core loop before the art.');

  // All hides archived projects; the Archived filter shows them.
  await page.getByRole('link', { name: '← Projects' }).click();
  await expect(page.locator('a.project-tile')).toHaveCount(1);
  await page.getByRole('button', { name: /^Archived/ }).click();
  await expect(tile('Moss Knight')).toContainText('Not fun');
  await page.getByRole('button', { name: /^All/ }).click();

  // GDD: start from the template, edit and save.
  await tile('Sky Islands: Drift').click();
  await page.getByRole('button', { name: 'Start from the template' }).click();
  const editor = page.getByLabel('Edit the GDD');
  await expect(editor).toHaveValue(/# Sky Islands: Drift: game design document/);
  await expect(editor).toHaveValue(/Glide between floating islands\./);
  await editor.fill('# Sky Islands\n\n## Core loop\n\nJump, glide, land.\n');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.project-gdd-status')).toHaveText('Saved');
  const gddFile = path.join(sky, 'GDD.md');
  assert.equal(await readFile(gddFile, 'utf8'), '# Sky Islands\n\n## Core loop\n\nJump, glide, land.\n');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.locator('.project-gdd-reader h2')).toHaveText('Core loop');

  // An agent edits the file: without a draft the page follows it.
  await writeFile(gddFile, '# Sky Islands\n\n## Core loop\n\nJump, glide, land, repeat.\n');
  await expect(page.locator('.project-gdd-reader')).toContainText('land, repeat.', { timeout: 15000 });
  // With a draft, a change on disk keeps the draft and blocks saving over it.
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await editor.fill('# Sky Islands\n\nMy draft.\n');
  await writeFile(gddFile, '# Sky Islands\n\nAgent version.\n');
  await expect(page.locator('.project-conflict')).toContainText('changed on disk', { timeout: 15000 });
  await expect(editor).toHaveValue('# Sky Islands\n\nMy draft.\n');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Discard my draft and load the latest' }).click();
  await expect(editor).toHaveValue('# Sky Islands\n\nAgent version.\n');

  // Import replaces the GDD and keeps a backup of the old one.
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Import a GDD' });
  await expect(dialog).toContainText('This replaces the current GDD');
  await dialog.locator('input[type=file]').setInputFiles({ name: 'chatgpt-gdd.md', mimeType: 'text/markdown', buffer: Buffer.from('# Sky Islands\n\n## Pitch\n\nFrom ChatGPT.\n') });
  await expect(dialog.getByLabel('GDD text')).toHaveValue(/From ChatGPT/);
  await dialog.getByRole('button', { name: 'Replace GDD' }).click();
  await expect(editor).toHaveValue(/From ChatGPT/);
  assert.match(await readFile(gddFile, 'utf8'), /From ChatGPT/);
  const backups = await readdir(path.join(repo, '.mrmak', 'markdown-backups'));
  assert.ok(backups.some(name => name.endsWith('.md')), 'The replaced GDD is backed up');
  await page.getByRole('link', { name: '← Projects' }).click();
  await expect(tile('Sky Islands: Drift')).toContainText(/GDD updated (just now|1 minute ago)/);

  // A moved folder can be located again; removing keeps the files.
  await rename(sky, path.join(games, 'Sky Islands moved'));
  await expect(page.locator('.project-tile-problem')).toContainText('Folder not found', { timeout: 15000 });
  await page.getByRole('button', { name: 'Locate folder' }).click();
  dialog = page.getByRole('dialog', { name: 'Locate folder' });
  await dialog.getByLabel('New folder').fill(path.join(games, 'Sky Islands moved'));
  await dialog.getByRole('button', { name: 'Use this folder' }).click();
  await expect(tile('Sky Islands: Drift')).toBeVisible();
  await expect(page.locator('.project-tile-problem')).toHaveCount(0);

  for (const width of [1440, 820, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('heading', { name: 'Your games' })).toBeVisible();
    assert.equal(await page.locator('.projects-page').evaluate(node => node.scrollWidth <= node.clientWidth + 1), true, `No sideways overflow on the list at ${width}px`);
    await page.screenshot({ path: path.join(repo, `projects-${width}.png`) });
    await tile('Sky Islands: Drift').click();
    await expect(page.getByRole('heading', { name: 'Sky Islands: Drift', level: 1 })).toBeVisible();
    assert.equal(await page.locator('.project-page').evaluate(node => node.scrollWidth <= node.clientWidth + 1), true, `No sideways overflow on a project at ${width}px`);
    await page.screenshot({ path: path.join(repo, `project-${width}.png`), fullPage: true });
    await page.getByRole('link', { name: '← Projects' }).click();
  }

  await tile('Sky Islands: Drift').click();
  await page.getByRole('button', { name: 'Remove from list' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your games' })).toBeVisible();
  await expect(tile('Sky Islands: Drift')).toHaveCount(0);
  assert.equal((await readFile(path.join(games, 'Sky Islands moved', 'game.json'), 'utf8')).includes('Sky Islands: Drift'), true);

  // The Workspace button returns to the cards.
  await page.getByRole('button', { name: 'Workspace', exact: true }).click();
  await expect(page.getByRole('button', { name: '+ New card', exact: true })).toBeVisible();
  assert.deepEqual(errors, []);
  console.log(`Projects UI passed. Screenshots: ${repo}`);
} finally {
  await browser?.close();
  await service.close();
}
