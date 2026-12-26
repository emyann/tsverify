/**
 * The store measure's count of the tasks (`tasksIn`, `tools/store-measure/served.ts`) beside the daemon in one process, as the daemon
 * measure runs them: the real count and the daemon's real writes of the tasks' rows (`taskEventRows`), over the one client the process
 * keeps of the store's file, run in the orders their steps can take (tsverify's `exploreEffects`, experimental). The writes' transaction
 * is seen statement by statement, so the other actor can step in wherever the daemon's fiber gives way inside it.
 */
import { test } from 'vitest';
import path from 'node:path';
import { exploreEffects, type EffectStage } from '@emyann/tsverify/lifecycle/effect';
import { Effect } from 'effect';
import { scratch } from 'test-kit/scratch';
import { tasksIn } from '../../../tools/store-measure/served.ts';
import { keyspaceAt, keyspaceFile, type Keyspace } from '../src/keyspace/keyspace.store.ts';
import { taskEventRows } from '../src/task-events/task-events.store.ts';
import { taskEntriesWritten } from '../testing.ts';

const FILED = { kind: 'filed', at: '2026-12-10T10:00:00.000Z', brief: 'Do it.' };

/** `keyspace` with each statement of its transactions a call the search sees: the transaction, its lock and its rows are the real ones. */
const seen = (keyspace: Keyspace, through: EffectStage['through']) =>
  ({
    ...keyspace,
    within: (body) => keyspace.within((tx) => body({ ...tx, rows: through('tx.rows', tx.rows) })),
  }) satisfies Keyspace;

/**
 * The world: a store holding `held` settled tasks, the daemon that marks them settled and files one more (what a pass writes), and the
 * measure that counts the tasks. The count is `held` before the filing commits and one more after it, and nothing else.
 */
const world =
  (held: number) =>
  ({ through, budgeted }: EffectStage) => {
    const root = scratch('wf-measure-tasks-');
    const wf = path.join(root, 'wf');
    const ids = Array.from({ length: held }, (_, i) => `task-${i}`);
    for (const id of ids) taskEntriesWritten(wf, id, [FILED]);
    const keyspace = Effect.runSync(keyspaceAt(keyspaceFile(wf)));
    const rows = taskEventRows(Effect.succeed(seen(keyspace, through)));
    const pass = Effect.andThen(rows.mark(ids.map((taskId) => ({ taskId, attempts: 1 }))), rows.append('task-new', FILED));
    return {
      actors: {
        daemon: () => Effect.runPromise(budgeted(pass)),
        measure: () => tasksIn(root),
      },
      invariant: (ended: (actor: 'daemon' | 'measure') => { ok: boolean; value?: unknown; error?: unknown }) => {
        if (!ended('daemon').ok) return `the daemon failed: ${String(ended('daemon').error)}`;
        const count = ended('measure');
        if (!count.ok) return `the count answered no number, it threw: ${String(count.error)}`;
        return count.value === held || count.value === held + 1 ? null : `the count was ${String(count.value)} of ${held} or ${held + 1}`;
      },
    };
  };

test('the count of the tasks answers while the daemon writes beside it, wherever its fiber gives way', async () => {
  await exploreEffects(world(2));
});

test("the count of the tasks answers while the daemon marks many settled tasks, at Effect's own 2,048 operations", async () => {
  await exploreEffects(world(200), { budgets: [2048] });
});
