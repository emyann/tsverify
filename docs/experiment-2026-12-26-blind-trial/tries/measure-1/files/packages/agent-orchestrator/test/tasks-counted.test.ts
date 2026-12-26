/**
 * The measure's count of the store's tasks (`tasksIn`, `tools/store-measure/served.ts`) beside the daemon in one process, as
 * `daemonIn` runs them: a world of tsverify's `exploreEffects`, which runs the real count and the daemon's real definition sweep
 * (`indexSweep`, every 2 s in `up`, on a fiber that may give way) over one scratch store, in the orders their steps can take. A
 * clean search says that no order tried breaks it, never that none does.
 */
import { test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { exploreEffects } from '@emyann/tsverify/lifecycle/effect';
import { Effect } from 'effect';
import { Statement } from 'effect/sql';
import { scratch } from 'test-kit/scratch';
import { tasksIn } from '../../../tools/store-measure/served.ts';
import { StoreRoot } from '../src/config/root.store.ts';
import { indexSweep } from '../src/definition-index/definition-index.store.ts';
import { taskEntriesWritten } from '../testing.ts';

/** The tasks the store holds in every order: the sweep files none. */
const HELD = ['a', 'b', 'c'];

/** The agents of the person's library, new to the index in every order, so the sweep has their rows to write. */
const AGENTS = ['reader-a', 'reader-b', 'reader-c'];

/** A store in a scratch folder, its keyspace open as a daemon that answers has it: the tasks filed, the agents on disk and not indexed. */
const stored = () => {
  const root = scratch('wf-tasks-counted-');
  const home = path.join(root, 'wf');
  for (const task of HELD) taskEntriesWritten(home, task, [{ kind: 'filed', at: '2026-12-10T10:00:00.000Z', brief: 'Do it.' }]);
  const agents = path.join(home, 'workflows', 'agents');
  fs.mkdirSync(agents, { recursive: true });
  for (const name of AGENTS) fs.writeFileSync(path.join(agents, `${name}.md`), `---\ndescription: ${name}\n---\nYou read.\n`);
  return { root, home };
};

/** One sweep before the search: what Nemia has built in is read once by the process, so every order then takes the same steps. */
const builtinRead = () => Effect.runPromise(Effect.provideService(indexSweep(), StoreRoot, stored().home));

/**
 * The daemon's sweep of the store `home`, each SQL statement a call the search sees, by Effect's own hook, which hands it on as it is.
 * The search holds a fiber that gave way only where a wrapped call comes next: with no call wrapped inside the sweep's transaction, the
 * sweep gives way there, nobody is let in, and the search is clean having seen nothing.
 * @param home The store's root.
 * @param through The search's wrapper.
 */
const sweepOf = (home: string, through: <S extends object>(name: string, service: S) => S) => {
  const sql = through('sql', { statement: (told: Statement.Statement<unknown>) => Effect.sync(() => told) });
  return indexSweep().pipe(
    Effect.provideService(Statement.CurrentTransformer, (told) => sql.statement(told)),
    Effect.provideService(StoreRoot, home),
  );
};

test("the measure's count of the tasks answers with it while the daemon's definition sweep runs beside it", async () => {
  await builtinRead();
  await exploreEffects(({ through, budgeted }) => {
    const { root, home } = stored();
    return {
      actors: {
        daemon: () => Effect.runPromise(budgeted(sweepOf(home, through))),
        measure: () => tasksIn(root),
      },
      invariant: (ended) => {
        const [daemon, measure] = [ended('daemon'), ended('measure')];
        if (!daemon.ok) return `the sweep failed: ${String(daemon.error)}`;
        if (!measure.ok) return `the count did not answer: ${String(measure.error)}`;
        if (daemon.value === 0) return 'the sweep wrote nothing: the world checks no transaction';
        return measure.value === HELD.length ? null : `the count answered ${String(measure.value)}, and the store holds ${HELD.length}`;
      },
      close: () => fs.rmSync(root, { recursive: true, force: true }),
    };
  });
});
