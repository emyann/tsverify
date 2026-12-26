/**
 * Case 3, a take-up cut short by a kill. A held session's config folder holds the only copy of its conversation. The host makes the
 * folder anew before the session starts again (`claudeFolderReady`); the process is killed before one of its writes; the next take-up
 * runs whole.
 *
 * The invariant, from the finding's sentence: after a take-up cut short at any point and the next one, the session's folder holds the
 * conversation whole.
 *
 * The program is the real `claudeFolderReady` on real files. No actor shares anything with it: the other party is the kill.
 */
import { test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { everyKill, type CrashWorld } from './pilot-crash.ts';
import { W } from './pilot-prelude.gen.ts';

const WORDS = 'words\nmore\n';
const BESIDE = 'beside\n';

const make = () => {
  const { harnessFolder, sessionFolder } = W.folders();
  const request = { name: 'ae/t/1', brief: '', cwd: '/', sessionFolder, config: { harnessFolder } };
  const beside = W.at(sessionFolder).replace('.jsonl', '/subagents/a.jsonl');
  W.plant(W.at(sessionFolder), WORDS);
  W.plant(beside, BESIDE);
  const read = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined);
  return {
    run: () => W.claudeFolderReady(request as never, W.ID),
    recover: () => W.claudeFolderReady(request as never, W.ID),
    check: () => {
      const [words, kept] = [read(W.at(sessionFolder)), read(beside)];
      if (words === WORDS && kept === BESIDE) return null;
      return `the session's folder holds ${words === undefined ? 'no transcript' : words === WORDS ? 'the transcript' : 'part of the transcript'} and ${kept === undefined ? 'nothing' : 'the file'} beside it`;
    },
  } satisfies CrashWorld;
};

test('a take-up killed before each of its writes: every kill', { timeout: 600_000 }, () => {
  const began = performance.now();
  const done = everyKill(make);
  const lines = [
    `kills ${done.points}, violations ${done.found.length}, recoveries that failed ${done.failed}, ${Math.round(performance.now() - began)} ms`,
    `uncut: ${done.unbroken ?? 'holds'}`,
    ...done.found.map((f) => `-- killed before write ${f.at + 1} (${f.before}): ${f.violation}`),
    'the writes of one whole take-up:',
    ...done.writes.map((w, k) => `${String(k + 1).padStart(3)}  ${w}`),
  ];
  process.stderr.write(`${lines.join('\n')}\n`);
  fs.writeFileSync(process.env.PILOT_OUT ?? path.join('.', 'out.json'), JSON.stringify({ ...done, lines }, null, 1));
});
