/**
 * Case 1, a duty's answer against a pass. A run whose setup duty `database` was answered at its first asking has failed, its teardown
 * duty was asked, and it was retried: the next pass opens every duty again and asks the setup duty a second time. Beside that pass,
 * the program answers the first asking once more (a late or repeated True).
 *
 * The invariant, from the finding's sentence: an answer given for asking N never settles another asking, and an answer the verb
 * accepts as True leaves the duty done when it answers.
 *
 * The actors are the real `dutyAnswered` and the real `tickRun`, on the real store, through the Run door gated.
 */
import { test } from 'vitest';
import { RunDoor } from '../src/runs/runs.store.ts';
import { dutyAnswered } from '../src/condition/duty.verb.ts';
import { retryRun } from '../src/runner.ts';
import { tickRun } from '../src/tick/tick.verb.ts';
import type { Actor, World } from './pilot-checker.ts';
import { budgeted, checked, OPS, through } from './pilot-harness.ts';
import { W } from './pilot-prelude.gen.ts';

const DAY = 24 * 3_600_000;
/** `teardown`: the answer is for the teardown duty's first asking instead, which the pass opens again and does not ask. */
const WHICH = process.env.PILOT_DUTY === 'teardown' ? 'preview-gone' : 'database';

const make = async () => {
  const root = W.fresh();
  const { id } = await W.mill(W.SETUP, W.GONE).start();
  await W.pass(id);
  await W.answered(id, 'database', 'True');
  await W.pass(id);
  await W.worked(id, 'failed');
  W.later(8 * DAY);
  await W.swept();
  await W.stage.runWith(W.engine(), retryRun(id, 'implement', { mode: 'continue' }));
  const answer: Actor = {
    name: 'answer',
    run: (gate) =>
      W.stage.runWith(
        W.engine(),
        budgeted(
          through(RunDoor, dutyAnswered({ runId: id, duty: WHICH, status: 'True', try: 1, message: 'the first asking, again', caller: W.programOf('preview') }), gate),
          OPS,
        ) as never,
      ),
  };
  const pass: Actor = { name: 'pass', run: (gate) => W.stage.runWith(W.engine(), through(RunDoor, tickRun({ repo: root }), gate) as never) };
  return {
    actors: [answer, pass],
    check: async (ended) => {
      if (!ended.pass.ok) return `the pass failed: ${String(ended.pass.value)}`;
      const row = (await W.rows(id)).find((d) => d.name === WHICH);
      const stands = `${row?.mark} at asking ${row?.tries}`;
      if (!ended.answer.ok) return null;
      const said = ended.answer.value as { state: string; try: number };
      if (row?.mark === 'done' && row.tries !== 1) return `the answer for asking 1 was accepted, and ${WHICH} stands ${stands}: asking ${row.tries} was never answered`;
      if (said.state !== 'done') return `the True for asking 1 was accepted and answered ${said.state} at asking ${said.try}: nothing was written (${WHICH} stands ${stands})`;
      return null;
    },
  } satisfies World;
};

test('a duty answered against a pass: every schedule', { timeout: 3_600_000 }, async () => void (await checked(make)));
