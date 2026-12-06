// Pastes tile SVGs into a Pen document, one after another (macOS only: it drives the
// clipboard and Pen's ⌘V through AppleScript).
//
//   node scripts/pen/paste-tiles.mjs --into designs/<stem>.pen <svg>…
//
// Open the board's file first with `open -a Pen designs/<stem>.pen`, then run
// place.js (written by tiles-from-dom.mjs) through the Pencil MCP. Escape twice
// before each paste, so a paste never lands inside the frame the last one selected.
//
// ⌘V goes to whichever document is in front, and Pen keeps several open as tabs, so
// before each paste the same AppleScript reads the front window's name and pastes
// only when it is the --into file. Checking in the script that pastes leaves no
// moment between the check and the paste for the front document to change.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

const USAGE = 'usage: node scripts/pen/paste-tiles.mjs --into <file.pen> <svg>…';

if (process.platform !== 'darwin') {
  console.error(
    'paste-tiles.mjs drives Pen through AppleScript, so it runs on macOS only',
  );
  process.exit(2);
}
const [flag, into, ...files] = process.argv.slice(2);
if (flag !== '--into' || !into?.endsWith('.pen') || files.length === 0) {
  console.error(USAGE);
  process.exit(2);
}
const expected = basename(into);
const PASTE = `
on run argv
  tell application "Pen" to activate
  delay 0.4
  tell application "System Events" to tell process "Pen"
    set shown to name of front window
    if shown is not (item 1 of argv) then return shown
    key code 53
    delay 0.2
    key code 53
    delay 0.2
    keystroke "v" using command down
  end tell
  delay 1.5
  return ""
end run`;
for (const file of files) {
  execFileSync('pbcopy', { input: readFileSync(file) });
  const front = String(
    execFileSync('osascript', ['-e', PASTE, expected], { encoding: 'utf8' }),
  ).trim();
  if (front !== '') {
    console.error(
      `paste-tiles.mjs: Pen's front document is ${front}, not ${expected}; nothing pasted from ${file}`,
    );
    process.exit(2);
  }
  console.log('pasted', file);
}
