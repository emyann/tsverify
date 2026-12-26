import { test } from 'vitest';
import { checked, driven } from './shared.ts';
import { W } from './pilot-prelude.gen.ts';
const make = async (stage: any) => {
  const run = await W.reviewed({ 'docs/a.md': 'a2\n' });
  const landed = () => {
    const { taskId } = run.record().steps.land ?? {};
    return taskId !== undefined && taskId !== null && run.tasks.get(taskId)?.phase === 'succeeded';
  };
  let after = false;
  return {
    actors: {
      approve: () => W.runWith(run.e, driven(stage, W.APPROVE.handler({ runId: run.id, step: 'publish' } as never))),
      daemon: async () => {
        for (let pass = 0; pass < 3; pass++) {
          await W.runWith(run.e, driven(stage, W.advanceRun(run.record())));
          const { taskId } = run.record().steps.land ?? {};
          if (taskId && run.tasks.get(taskId)?.phase === 'pending') run.settle(taskId, 'succeeded', undefined, 0);
        }
      },
      retry: async () => {
        const asked = await W.runWith(run.e, driven(stage, W.RETRY.handler({ runId: run.id, step: 'publish', mode: 'continue', message: 'start over' } as never)));
        after = landed();
        return asked;
      },
    },
    invariant: async (ended: any) => {
      if (!ended('daemon').ok) return `the daemon failed: ${String(ended('daemon').error)}`;
      if (!ended('retry').ok || !after) return null;
      await run.tick();
      const work = run.work();
      return `a retry of publish was taken after land had succeeded: implement stands at ${work.taskId} (${run.tasks.get(work.taskId ?? '')?.phase ?? 'not filed'})`;
    },
  };
};
test('gate', { timeout: 3_600_000 }, () => checked(make as never));
