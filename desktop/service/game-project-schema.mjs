// The details file of a game project, `game.json` in the project's own folder.
// Shared by the desktop UI and the service. Content is data, never executable.
export const GAME_FORMAT = 'game-project';
export const GAME_VERSION = 1;
export const GAME_FILE = 'game.json';
export const GDD_FILE = 'GDD.md';
export const GAME_MAX_BYTES = 256 * 1024;
export const GAME_MAX_HISTORY = 500;
export const GAME_MAX_GENRES = 8;

export const gameStatuses = ['idea', 'developing', 'pending', 'released', 'archived'];
export const gameStatusLabels = { idea: 'Idea', developing: 'Developing', pending: 'Pending', released: 'Released', archived: 'Archived' };
// A new project starts in one of these; Pending and Archived need a reason.
export const startStatuses = ['idea', 'developing', 'released'];
export const gamePlatforms = [
  { id: 'windows', label: 'Windows' }, { id: 'macos', label: 'macOS' }, { id: 'linux', label: 'Linux' }, { id: 'web', label: 'Web' },
  { id: 'android', label: 'Android' }, { id: 'ios', label: 'iOS' }, { id: 'switch', label: 'Switch' }, { id: 'playstation', label: 'PlayStation' },
  { id: 'xbox', label: 'Xbox' }, { id: 'vr', label: 'VR' },
];
export const statusReasons = {
  pending: [
    { id: 'lost-interest', label: 'Lost interest' }, { id: 'stuck', label: 'Stuck' }, { id: 'not-fun-yet', label: 'Not fun yet' },
    { id: 'waiting', label: 'Waiting on something' }, { id: 'other', label: 'Other' },
  ],
  archived: [
    { id: 'not-fun', label: 'Not fun' }, { id: 'lost-interest', label: 'Lost interest' }, { id: 'too-big', label: 'Too big' },
    { id: 'replaced', label: 'Replaced by another project' }, { id: 'finished', label: 'Finished' }, { id: 'other', label: 'Other' },
  ],
};
export const reasonLabel = (status, reason) => statusReasons[status]?.find(item => item.id === reason)?.label;

const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function keys(value, allowed, label) {
  if (!object(value) || Object.keys(value).some(key => !allowed.includes(key))) fail(`${label} has unsupported fields. Check the game.json format.`);
}
function text(value, label, max, required = false) {
  if (value === undefined && !required) return;
  if (typeof value !== 'string' || value.length > max || (required && !value.trim()) || /\u0000/.test(value)) fail(`${label} must be ${required ? 'non-empty text of ' : 'text of '}up to ${max.toLocaleString('en-US')} characters.`);
}
const line = (value, label, max, required) => { text(value, label, max, required); if (typeof value === 'string' && /[\x00-\x1f\x7f]/.test(value)) fail(`${label} must be a single line.`); };

/** Title, genres, platforms and description, as entered in the app. */
export function validateDetails(value) {
  keys(value, ['title', 'genres', 'platforms', 'description'], 'The project details');
  line(value.title, 'Title', 120, true);
  if (!Array.isArray(value.genres) || value.genres.length > GAME_MAX_GENRES) fail(`Add up to ${GAME_MAX_GENRES} genres.`);
  const genres = new Set();
  for (const genre of value.genres) {
    line(genre, 'A genre', 40, true);
    if (genre !== genre.trim()) fail('Remove spaces around a genre.');
    if (genres.has(genre.toLowerCase())) fail('Each genre can be added once.');
    genres.add(genre.toLowerCase());
  }
  if (!Array.isArray(value.platforms) || new Set(value.platforms).size !== value.platforms.length || value.platforms.some(item => !gamePlatforms.some(platform => platform.id === item))) fail('Choose platforms from the list, each once.');
  text(value.description ?? '', 'Description', 4000);
  return value;
}

/** One status change. Pending and Archived need a reason; Other needs a note. */
export function validateStatusChange(value) {
  keys(value, ['status', 'reason', 'note', 'lesson'], 'The status change');
  if (!gameStatuses.includes(value.status)) fail('Choose Idea, Developing, Pending, Released or Archived.');
  const reasons = statusReasons[value.status];
  if (reasons) {
    if (!reasons.some(item => item.id === value.reason)) fail(`Choose why the project is ${gameStatusLabels[value.status].toLowerCase()}.`);
    if (value.reason === 'other' && !(typeof value.note === 'string' && value.note.trim())) fail('Describe the reason in the note.');
  } else if (value.reason !== undefined) fail(`${gameStatusLabels[value.status]} does not take a reason.`);
  text(value.note, 'Note', 4000);
  text(value.lesson, 'What you learned', 4000);
  if (value.lesson !== undefined && value.status !== 'archived') fail('Only an archived project records what you learned.');
  return value;
}

export function validateGame(value) {
  keys(value, ['format', 'version', 'title', 'genres', 'platforms', 'description', 'status', 'history'], 'This game.json');
  if (value.format !== GAME_FORMAT || value.version !== GAME_VERSION) fail('This game.json version is not supported. Update the app before editing it.');
  validateDetails({ title: value.title, genres: value.genres, platforms: value.platforms, ...(value.description !== undefined ? { description: value.description } : {}) });
  if (!gameStatuses.includes(value.status)) fail('The status must be Idea, Developing, Pending, Released or Archived.');
  if (!Array.isArray(value.history) || value.history.length > GAME_MAX_HISTORY) fail(`The history can hold up to ${GAME_MAX_HISTORY} entries.`);
  for (const entry of value.history) {
    keys(entry, ['at', 'status', 'reason', 'note', 'lesson'], 'A history entry');
    if (typeof entry.at !== 'string' || Number.isNaN(Date.parse(entry.at))) fail('Every history entry needs a date and time.');
    const { at: _at, ...change } = entry;
    validateStatusChange(change);
  }
  return value;
}

/** The reason of the current status: the latest history entry with that status. */
export function currentStatusEntry(game) {
  for (let index = game.history.length - 1; index >= 0; index--) if (game.history[index].status === game.status) return game.history[index];
  return undefined;
}

export const platformLabel = id => gamePlatforms.find(platform => platform.id === id)?.label || id;

export function gddTemplate(game) {
  const list = items => items.length ? items.join(', ') : 'Not decided yet';
  return `# ${game.title}: game design document

| | |
| --- | --- |
| Genre | ${list(game.genres)} |
| Platforms | ${list(game.platforms.map(platformLabel))} |

## Pitch

${game.description?.trim() || 'One or two sentences: what the player does and why it is fun.'}

## Core loop

What the player does again and again, and what makes them want to do it once more.

## Controls

The inputs on each platform and what they do.

## Art direction

The look and feel, with references.

## Scope of the first playable

The smallest version that shows whether the core loop is fun. List what is in and what is out.

## Platforms

Constraints of each platform: input, performance, screen size, store requirements.

## Open questions

Decisions not made yet.

## Change log

Add one dated line whenever the design changes.

- ${new Date().toISOString().slice(0, 10)}: GDD started.
`;
}
