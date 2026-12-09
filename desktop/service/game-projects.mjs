// Game projects: folders on this computer, each with its own `game.json` and
// `GDD.md`. The list of folders is local state (paths differ between computers);
// the details and the GDD travel with each project's folder.
import { createHash, randomUUID } from 'node:crypto';
import { readFile, realpath, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { GAME_FILE, GAME_FORMAT, GAME_MAX_BYTES, GAME_MAX_HISTORY, GAME_VERSION, GDD_FILE, gddTemplate, startStatuses, validateDetails, validateGame, validateStatusChange } from './game-project-schema.mjs';
import { projectKey } from './recent-projects.mjs';
import { expandHome, readJson, saveJson } from './util.mjs';

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const hash = source => createHash('sha256').update(source).digest('hex');
const sourceOf = value => JSON.stringify(value, null, 2) + '\n';
const MAX_PROJECTS = 500;
const MAX_GDD_BYTES = 2 * 1024 * 1024;
const conflict = () => fail('game.json changed on disk. Reopen the project to see the latest details, then try again.', 409);
const revisionOf = value => { if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) fail('Reopen the project to get its current revision.'); return value; };
const only = (value, allowed, message) => { if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !allowed.includes(key))) fail(message); return value; };

export class GameProjects {
  constructor({ repo, stateDir, files, changed = () => {} }) {
    this.repo = repo; this.files = files; this.changed = changed;
    this.listFile = path.join(stateDir, 'game-projects.json');
    this.writes = Promise.resolve();
  }
  // One queue for the list and the project files, so two requests never interleave.
  write(operation) {
    const result = this.writes.catch(() => {}).then(operation);
    this.writes = result.catch(() => {});
    return result;
  }
  async entries() {
    const saved = await readJson(this.listFile, { projects: [] });
    return Array.isArray(saved?.projects) ? saved.projects.filter(item => typeof item?.id === 'string' && typeof item?.folder === 'string' && path.isAbsolute(item.folder)) : [];
  }
  saveEntries(projects) { return saveJson(this.listFile, { projects }); }
  async entry(id) {
    const found = (await this.entries()).find(item => item.id === id);
    if (!found) fail('This project is no longer in your list.', 404);
    return found;
  }

  // A project folder is chosen by the user. It must be a real folder, and not a
  // place where a details file would be out of place.
  async folder(value) {
    if (typeof value !== 'string' || !value.trim() || value.length > 1000 || /[\x00-\x1f]/.test(value)) fail('Choose the game\'s folder.');
    const resolved = path.resolve(expandHome(value.trim()));
    if (!path.isAbsolute(expandHome(value.trim()))) fail('Enter the full path of the game\'s folder.');
    const actual = await realpath(resolved).catch(() => fail('That folder does not exist.'));
    if (!(await stat(actual)).isDirectory()) fail('Choose a folder, not a file.');
    if (path.parse(actual).root === actual) fail('Choose the game\'s own folder, not the root of a drive.');
    if (projectKey(actual) === projectKey(os.homedir())) fail('Choose the game\'s own folder, not your home folder.');
    if (projectKey(actual) === projectKey(this.repo)) fail('Choose the game\'s own folder, not the Workspace.');
    return actual;
  }

  async readGame(folder) {
    const file = path.join(folder, GAME_FILE);
    const info = await stat(file).catch(() => null);
    if (!info) return null;
    if (!info.isFile() || info.size > GAME_MAX_BYTES) fail(`${GAME_FILE} must be a file of up to 256 KB.`);
    const source = await readFile(file, 'utf8');
    let game; try { game = JSON.parse(source); } catch { fail(`${GAME_FILE} contains invalid JSON. The file has been kept as it is.`); }
    return { game: validateGame(game), revision: hash(source), file, modifiedAt: info.mtime.toISOString() };
  }
  async gddInfo(folder) {
    const info = await stat(path.join(folder, GDD_FILE)).catch(() => null);
    return info?.isFile() ? { file: path.join(folder, GDD_FILE), updatedAt: info.mtime.toISOString(), size: info.size } : null;
  }
  // What a tile needs: the details if they can be read, otherwise why not.
  async inspect(entry) {
    const base = { id: entry.id, folder: entry.folder, name: path.basename(entry.folder), addedAt: entry.addedAt || null };
    const info = await stat(entry.folder).catch(() => null);
    if (!info?.isDirectory()) return { ...base, state: 'missing' };
    try {
      const read = await this.readGame(entry.folder);
      if (!read) return { ...base, state: 'invalid', error: `${GAME_FILE} is missing from this folder.` };
      const gdd = await this.gddInfo(entry.folder);
      const updatedAt = [read.modifiedAt, gdd?.updatedAt].filter(Boolean).sort().pop();
      return { ...base, state: 'ok', game: read.game, revision: read.revision, gdd: gdd ? { updatedAt: gdd.updatedAt } : null, updatedAt };
    } catch (error) { return { ...base, state: 'invalid', error: error.message }; }
  }
  async list() {
    const projects = await Promise.all((await this.entries()).map(entry => this.inspect(entry)));
    const genres = new Map();
    for (const project of projects) for (const genre of project.game?.genres || []) if (!genres.has(genre.toLowerCase())) genres.set(genre.toLowerCase(), genre);
    return { projects, genres: [...genres.values()].sort((a, b) => a.localeCompare(b)) };
  }
  async get(id) {
    const project = await this.inspect(await this.entry(id));
    if (project.state !== 'ok' || !project.gdd) return { ...project, gddDocument: null };
    return { ...project, gddDocument: await this.files.preview(path.join(project.folder, GDD_FILE)) };
  }
  // Before adding: does the folder already have a game.json?
  async probe(value) {
    const folder = await this.folder(value);
    const listed = (await this.entries()).find(item => projectKey(item.folder) === projectKey(folder));
    try {
      const read = await this.readGame(folder);
      return { folder, name: path.basename(folder), listedId: listed?.id || null, game: read?.game || null, gdd: !!(await this.gddInfo(folder)) };
    } catch (error) { return { folder, name: path.basename(folder), listedId: listed?.id || null, game: null, error: error.message }; }
  }

  add(options) {
    const { folder: requested, details, status = 'idea' } = only(options, ['folder', 'details', 'status'], 'Choose a folder and enter the project details.');
    return this.write(async () => {
      const folder = await this.folder(requested);
      const entries = await this.entries();
      if (entries.some(item => projectKey(item.folder) === projectKey(folder))) fail('This folder is already in your projects.', 409);
      if (entries.length >= MAX_PROJECTS) fail(`The list can hold up to ${MAX_PROJECTS} projects.`);
      // A folder with its own game.json keeps it; nothing in the folder is written.
      if (!(await this.readGame(folder))) {
        if (!startStatuses.includes(status)) fail('A new project starts as Idea, Developing or Released.');
        const game = { format: GAME_FORMAT, version: GAME_VERSION, ...validateDetails(details), status, history: [{ at: new Date().toISOString(), status }] };
        validateGame(game);
        await writeFile(path.join(folder, GAME_FILE), sourceOf(game), { flag: 'wx' }).catch(error => { if (error.code === 'EEXIST') fail(`${GAME_FILE} appeared in this folder while adding. Add the folder again to read it.`, 409); throw error; });
      }
      const entry = { id: randomUUID().slice(0, 12), folder, addedAt: new Date().toISOString() };
      await this.saveEntries([...entries, entry]);
      this.changed();
      return this.inspect(entry);
    });
  }
  // Rewrite game.json only if it is still the version the user saw.
  change(id, revision, update) {
    revisionOf(revision);
    return this.write(async () => {
      const entry = await this.entry(id);
      const read = await this.readGame(entry.folder).catch(error => fail(error.message, 409));
      if (!read) fail(`${GAME_FILE} is missing from this folder.`, 409);
      if (read.revision !== revision) conflict();
      const game = validateGame(update(structuredClone(read.game)));
      await saveJson(read.file, game, { beforeReplace: async () => { if (hash(await readFile(read.file)) !== revision) conflict(); } });
      this.changed();
      return this.inspect(entry);
    });
  }
  update(id, options) {
    const { revision, details } = only(options, ['revision', 'details'], 'Send the details and the current revision.');
    const valid = validateDetails(details);
    return this.change(id, revision, game => {
      const next = { ...game, title: valid.title.trim(), genres: valid.genres, platforms: valid.platforms, description: valid.description ?? '' };
      if (!next.description) delete next.description;
      return next;
    });
  }
  setStatus(id, options) {
    const { revision, ...change } = only(options, ['revision', 'status', 'reason', 'note', 'lesson'], 'Choose a status.');
    for (const key of ['note', 'lesson']) if (typeof change[key] === 'string' && !change[key].trim()) delete change[key];
    validateStatusChange(change);
    return this.change(id, revision, game => {
      if (game.history.length >= GAME_MAX_HISTORY) fail('The history of this project is full.');
      const entry = { at: new Date().toISOString(), status: change.status };
      for (const key of ['reason', 'note', 'lesson']) if (change[key] !== undefined) entry[key] = change[key].trim();
      return { ...game, status: change.status, history: [...game.history, entry] };
    });
  }
  // Only the list entry goes; the folder and its files stay.
  remove(id) {
    return this.write(async () => {
      const entries = await this.entries();
      if (!entries.some(item => item.id === id)) fail('This project is no longer in your list.', 404);
      await this.saveEntries(entries.filter(item => item.id !== id));
      this.changed();
      return { removed: true };
    });
  }
  // A moved folder: point the entry at its new place.
  locate(id, options) {
    const { folder: requested } = only(options, ['folder'], 'Choose the project\'s new folder.');
    return this.write(async () => {
      const entries = await this.entries(), entry = entries.find(item => item.id === id);
      if (!entry) fail('This project is no longer in your list.', 404);
      const folder = await this.folder(requested);
      if (entries.some(item => item.id !== id && projectKey(item.folder) === projectKey(folder))) fail('That folder is already another project in your list.', 409);
      if (!(await this.readGame(folder))) fail(`That folder has no ${GAME_FILE}. Choose the folder the project moved to.`);
      entry.folder = folder;
      await this.saveEntries(entries);
      this.changed();
      return this.inspect(entry);
    });
  }
  // Start the GDD from the template, or import one written elsewhere. Replacing an
  // existing GDD needs its revision and keeps a recovery copy.
  async gdd(id, options) {
    const { mode, text, revision } = only(options, ['mode', 'text', 'revision'], 'Choose to start from the template or import a GDD.');
    if (!['template', 'import'].includes(mode)) fail('Choose to start from the template or import a GDD.');
    if (mode === 'import' && (typeof text !== 'string' || !text.trim() || Buffer.byteLength(text) > MAX_GDD_BYTES || /\u0000/.test(text))) fail('Paste or choose a GDD of up to 2 MB.');
    const entry = await this.entry(id);
    const read = await this.readGame(entry.folder);
    if (!read) fail(`${GAME_FILE} is missing from this folder.`, 409);
    const file = path.join(entry.folder, GDD_FILE), content = mode === 'template' ? gddTemplate(read.game) : text;
    if (await this.gddInfo(entry.folder)) {
      if (revision === undefined) fail('This project already has a GDD. Reopen it to see the current version.', 409);
      if (mode === 'template') fail('This project already has a GDD.', 409);
      await this.files.saveMarkdown({ path: file, text: content, revision: revisionOf(revision) });
    } else {
      await writeFile(file, content, { flag: 'wx' }).catch(error => { if (error.code === 'EEXIST') fail('A GDD appeared in this folder while saving. Reopen the project to see it.', 409); throw error; });
    }
    this.changed();
    return this.get(id);
  }
}
