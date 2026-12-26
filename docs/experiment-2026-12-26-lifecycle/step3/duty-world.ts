import { test } from 'vitest';
import { dutyAnswered } from '../src/condition/duty.verb.ts';
import { retryRun } from '../src/runner.ts';
import { tickRun } from '../src/tick/tick.verb.ts';
import { checked, driven } from './shared.ts';
import { W } from './pilot-prelude.gen.ts';
const DAY = 24 * 3_600_000;
const WHICH = 'database';
const make = async (stage: any) => {
  const root = W.fresh();
  const { id } = await W.mill(W.SETUP, W.GONE).start();
  await W.pass(id);
  await W.answered(id, 'database', 'True');
  await W.pass(id);
  await W.worked(id, 'failed');
  W.later(8 * DAY);
  await W.swept();
  await W.stage.runWith(W.engine(), retryRun(id, 'implement', { mode: 'continue' }));
  return {
    actors: {
      answer: () => W.stage.runWith(W.engine(), driven(stage, dutyAnswered({ runId: id, duty: WHICH, status: 'True', try: 1, message: 'the first asking, again', caller: W.programOf('preview') } as never))),
      pass: () => W.stage.runWith(W.engine(), driven(stage, tickRun({ repo: root }))),
    },
    invariant: async (e: any) => { const ended = { answer: e('answer'), pass: e('pass') };
      if (!ended.pass.ok) return `the pass failed: ${String(ended.pass.error)}`;
      const row = (await W.rows(id)).find((d) => d.name === WHICH);
      const stands = `${row?.mark} at asking ${row?.tries}`;
      if (!ended.answer.ok) return null;
      const said = ended.answer.value as { state: string; try: number };
      if (row?.mark === 'done' && row.tries !== 1) return `the answer for asking 1 was accepted, and ${WHICH} stands ${stands}: asking ${row.tries} was never answered`;
      if (said.state !== 'done') return `the True for asking 1 was accepted and answered ${said.state} at asking ${said.try}: nothing was written (${WHICH} stands ${stands})`;
      return null;
    },
  };
};
test('duty', { timeout: 3_600_000 }, () => checked(make as never));
