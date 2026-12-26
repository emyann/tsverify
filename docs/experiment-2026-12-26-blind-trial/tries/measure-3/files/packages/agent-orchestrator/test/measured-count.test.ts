/**
 * The world of one sentence: the store measure's count of the tasks the store holds (`tasksIn`, `tools/store-measure/served.ts`) answers
 * with that count while the daemon runs beside it in the same process, as the measure's daemon child has it.
 *
 * The daemon's actor is its engine's own writes of the tasks (`taskEventRows`: a task filed, its entries appended, the settled marks
 * kept) on the client the process keeps for the store's file, which is the one the count reads. The keyspace is handed to them wrapped,
 * so the search sees where their fiber gives way, inside a transaction too. The count imports its reader when it is called, so it is called
 * once before the search, which would take the load of the module for a lock. The orders are searched by tsverify's `exploreEffects`:
 * a clean search is no proof.
 */
import { beforeAll, test } from 'vitest';
import path from 'node:path';
import { Effect } from 'effect';
import { exploreEffects } from '@emyann/tsverify/lifecycle/effect';
import { scratch } from 'test-kit/scratch';
import { tasksIn } from '../../../tools/store-measure/served.ts';
import { keyspaceAt, keyspaceFile, type Keyspace } from '../src/keyspace/keyspace.store.ts';
import { taskEventRows } from '../src/task-events/task-events.store.ts';

const at = '2026-12-10T10:00:00.000Z';
const filed = { kind: 'filed', at, brief: 'Do it.', cwd: '/code', maxAttempts: 1, harness: 'claude' };
const starting = { kind: 'starting', at, attempt: 1 };

beforeAll(async () => {
  await tasksIn(scratch('wf-measured-count-'));
});

type Through = <T extends object>(name: string, service: T) => T;

/** `keyspace` with its reads, its transactions and the statements inside each seen by the search. */
const seen = (keyspace: Keyspace, through: Through) => {
  const within: Keyspace['within'] = (body) => keyspace.within((tx) => body({ ...tx, rows: through('tx', tx.rows) }));
  return { ...keyspace, within, rows: through('rows', keyspace.rows) } satisfies Keyspace;
};

/**
 * The count beside the daemon's writes, over a store that holds `held` tasks, to which the daemon files one more and then keeps the
 * settled marks of them all, as a pass does.
 * @param held How many tasks the store holds before.
 * @param budgets The operations a fiber runs before it gives way, each searched.
 */
const countedBeside = (held: number, budgets: readonly number[]) =>
  exploreEffects(
    ({ through, budgeted }) => {
      const root = scratch('wf-measured-count-');
      const keyspace = Effect.runSync(keyspaceAt(keyspaceFile(path.join(root, 'wf'))));
      const ids = Array.from({ length: held }, (_, i) => `t${i}`);
      const plain = taskEventRows(Effect.succeed(keyspace));
      for (const id of ids) Effect.runSync(plain.append(id, filed));
      const rows = taskEventRows(Effect.succeed(seen(keyspace, through)));
      const pass = Effect.gen(function* () {
        yield* rows.append('new', filed);
        yield* rows.append('new', starting);
        yield* rows.mark([...ids, 'new'].map((taskId) => ({ taskId, attempts: 1 })));
      });
      return {
        actors: {
          daemon: () => Effect.runPromise(budgeted(pass)),
          measure: () => tasksIn(root),
        },
        invariant: (ended) => {
          const daemon = ended('daemon');
          if (!daemon.ok) return `the daemon's writes failed: ${String(daemon.error)}`;
          const count = ended('measure');
          if (!count.ok) return `the count did not answer: ${String(count.error)}`;
          return count.value === held || count.value === held + 1
            ? null
            : `the count answered ${String(count.value)} of a store that held ${held}, then ${held + 1}`;
        },
      };
    },
    { budgets },
  );

test('the count of the tasks answers with it while the daemon files a task and marks the settled ones', async () => {
  await countedBeside(2, [256, 64, 16, 4]);
});

test("the count of the tasks answers with it at Effect's own budget, while the daemon marks many settled tasks in one transaction", async () => {
  await countedBeside(200, [2048]);
});
