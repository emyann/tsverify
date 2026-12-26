/**
 * Case 2, a retry at a gate of files against the yes that passes it. A run stands at `publish`, a gate that lists one file. Three
 * actors: a person approves the gate; the daemon passes over the run three times, ending `land` once it is filed; another person
 * retries `publish` with words, which at this gate sends the work back to the step that made it.
 *
 * The invariant, from the finding's sentence: a retry at a gate of files is taken only while the step waits at its gate. Once what
 * follows the gate has succeeded, a retry is refused and nothing is run again.
 *
 * The actors are the real `APPROVE` and `RETRY` commands and the real `advanceRun`, on the real store and the real git place, through
 * the Run door gated.
 */
import { test } from 'vitest';
import { RunDoor } from '../src/runs/runs.store.ts';
import type { Actor, World } from './pilot-checker.ts';
import { budgeted, checked, OPS, through } from './pilot-harness.ts';
import { W } from './pilot-prelude.gen.ts';

const make = async () => {
  const run = await W.reviewed({ 'docs/a.md': 'a2\n' });
  const landed = () => {
    const { taskId } = run.record().steps.land ?? {};
    return taskId !== undefined && taskId !== null && run.tasks.get(taskId)?.phase === 'succeeded';
  };
  const approve: Actor = {
    name: 'approve',
    run: (gate) => W.runWith(run.e, through(RunDoor, W.APPROVE.handler({ runId: run.id, step: 'publish' }), gate) as never),
  };
  const daemon: Actor = {
    name: 'daemon',
    run: async (gate) => {
      for (let pass = 0; pass < 3; pass++) {
        await W.runWith(run.e, through(RunDoor, W.advanceRun(run.record()), gate) as never);
        const { taskId } = run.record().steps.land ?? {};
        if (taskId && run.tasks.get(taskId)?.phase === 'pending') run.settle(taskId, 'succeeded', undefined, 0);
      }
    },
  };
  let after = false;
  const retry: Actor = {
    name: 'retry',
    run: async (gate) => {
      const asked = await W.runWith(
        run.e,
        budgeted(through(RunDoor, W.RETRY.handler({ runId: run.id, step: 'publish', mode: 'continue', message: 'start over' }), gate), OPS) as never,
      );
      after = landed();
      return asked;
    },
  };
  return {
    actors: [approve, daemon, retry],
    check: async (ended) => {
      if (!ended.daemon.ok) return `the daemon failed: ${String(ended.daemon.value)}`;
      if (!ended.retry.ok || !after) return null;
      await run.tick();
      const work = run.work();
      return `a retry of publish was taken after land had succeeded: implement stands at ${work.taskId} (${run.tasks.get(work.taskId ?? '')?.phase ?? 'not filed'})`;
    },
  } satisfies World;
};

test('a retry at a gate of files against its yes: every schedule', { timeout: 3_600_000 }, async () => void (await checked(make)));
