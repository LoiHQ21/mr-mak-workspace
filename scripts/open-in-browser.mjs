// Browser preview of the desktop app: starts the local service and opens the
// Workspace and Chats in the default browser. No Rust build is needed. Native
// window features (bringing a window forward, file pickers, drag-out) are absent.
import { spawn } from 'node:child_process';
import { cp, readFile, stat } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createService } from '../desktop/service/server.mjs';
import { browserCommand } from '../desktop/service/platform.mjs';
import { saveJson } from '../desktop/service/util.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = name => { const index = args.indexOf(name); return index < 0 ? null : args[index + 1]; };
const repo = path.resolve(option('--repo') || process.env.MRMAK_REPO || root);
const uiDir = path.join(root, 'dist'), stateDir = path.join(repo, '.mrmak');
const stop = message => { console.error(message); process.exit(1); };

if (!await stat(path.join(uiDir, 'index.html')).catch(() => null)) stop('The app is not built yet. Run: npm run build');
// The build leaves out public/; the desktop bundle adds these UI assets the same way.
await cp(path.join(root, 'public', 'assets'), path.join(uiDir, 'assets'), { recursive: true }).catch(() => {});
// Two services on one folder would overwrite each other's saved chats.
const running = await readFile(path.join(stateDir, 'runtime.json'), 'utf8').then(JSON.parse).catch(() => null);
const answers = typeof running?.origin === 'string' && /^http:\/\/127\.0\.0\.1:\d+$/.test(running.origin)
  && await fetch(`${running.origin}/health`, { signal: AbortSignal.timeout(1500) }).then(response => response.json()).then(value => value.service === 'mrmak', () => false);
if (answers) stop('Mr. Mak is already running on this folder. Quit it first (tray menu, or stop the other terminal), then try again.');

const service = await createService({ repo, uiDir, stateDir, restoreSessions: true });
await saveJson(path.join(stateDir, 'runtime.json'), { pid: process.pid, origin: service.origin });
const pages = [['Workspace', service.urls.workspace], ['Chats', service.urls.chats]];
function open() {
  for (const [, url] of pages) {
    const command = browserCommand(url);
    spawn(command.file, command.args, { stdio: 'ignore', detached: true }).on('error', () => console.log('Could not open your browser. Open the links above by hand.')).unref();
  }
}
console.log('\nMr. Mak is running as a browser preview.\n');
for (const [name, url] of pages) console.log(`  ${`${name}:`.padEnd(11)}${url}`);
console.log('\nEach link carries a private access key for this run. Open the whole link and do not share it.');
console.log('Refreshing a tab signs it out. Press Enter here to open fresh tabs. Press Ctrl+C to stop.\n');
if (!args.includes('--no-open')) open();

let closing = false;
async function close() {
  if (closing) return; closing = true;
  setTimeout(() => process.exit(1), 8000).unref();
  await service.close(); process.exit(0);
}
process.on('SIGINT', close); process.on('SIGTERM', close);
if (process.stdin.isTTY) createInterface({ input: process.stdin }).on('line', open).on('SIGINT', close);
