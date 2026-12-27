/**
 * A pass that writes the runs' statuses beside a removal of one of them, in the orders their steps can take: nothing is written back for
 * the run removed, and every other run's status is written. The real writer (`runStatusesWritten`) and the real removal (the Run door's
 * `forget`) over one SQLite store, which `exploreEffects` makes again for each order; a clean search is no proof.
 *
 * The scenario is three runs whose status is recorded, each observed since in another phase, so the pass owes each a write.
 *
 * The keyspace is no service: it is kept by file in the process, so its own methods are wrapped in place on the one object both read.
 */
import { test } from 'vitest';
import { scratch } from 'test-kit/scratch';
import assert from 'node:assert/strict';
import { exploreEffects } from '@emyann/tsverify/lifecycle/effect';
import { Effect } from 'effect';
import { plantRun } from '../testing.ts';
import { StoreRoot } from '../src/config/root.store.ts';
import { keyspaceAt, keyspaceFile } from '../src/keyspace/keyspace.store.ts';
import { RunId } from '../src/record/record.model.ts';
import { RunDoor } from '../src/runs/runs.store.ts';
import { recordIn, runStatusesWritten } from '../src/run-status/run-status.store.ts';

const RUNS = ['first', 'removed', 'last'];

/** The record of the run `name` in `phase`. */
const recordOf = (name: string, phase: string) => {
  const metadata = { name, namespace: 'default', creationTimestamp: '2026-10-14T09:30:00.000Z', labels: { workflow: 'w' } };
  const read = recordIn(JSON.stringify({ metadata, spec: { steps: [] }, status: { phase, state: 'inFlight' } }));
  assert.ok(read !== null);
  return read;
};

/** What a pass observed: every run in `phase`. */
const observedIn = (phase: string) => new Map(RUNS.map((name) => [name, recordOf(name, phase)]));

test('a pass writes nothing back for a run removed beside it, and writes the status of every other run', async () => {
  await exploreEffects(async ({ through, budgeted }) => {
    const home = scratch('nemia-run-status-world-');
    const rooted = <A, E>(program: Effect.Effect<A, E, StoreRoot>) => program.pipe(Effect.provide(StoreRoot.layer(home)));
    for (const name of RUNS) plantRun(home, name, '{}');
    await Effect.runPromise(rooted(runStatusesWritten(observedIn('queued'))));
    const keyspace = await Effect.runPromise(keyspaceAt(keyspaceFile(home)));
    const plain = { ...keyspace };
    Object.assign(keyspace, through('keyspace', plain));
    const removal = Effect.gen(function* () {
      return yield* (yield* RunDoor).runs.forget(RunId.read('removed'));
    });
    return {
      actors: {
        pass: () => Effect.runPromise(budgeted(rooted(runStatusesWritten(observedIn('running'))))),
        remover: () => Effect.runPromise(budgeted(rooted(removal))),
      },
      invariant: (ended) => {
        const rows = Effect.runSync(plain.rows.all<{ name: string; phase: string | null }>('SELECT name, phase FROM runs ORDER BY name'));
        const labels = Effect.runSync(plain.rows.all<{ name: string }>("SELECT name FROM labels WHERE kind = 'runs' AND name = 'removed'"));
        const pass = ended('pass');
        const how = pass.ok ? `the pass wrote ${String(pass.value)}` : `the pass failed: ${String(pass.error)}`;
        if (!ended('remover').ok) return `the removal failed: ${String(ended('remover').error)}`;
        if (labels.length > 0 || rows.some((row) => row.name === 'removed')) return `the removed run was written back; ${how}`;
        const unwritten = RUNS.filter((name) => name !== 'removed' && !rows.some((row) => row.name === name && row.phase === 'running'));
        if (unwritten.length > 0) return `the status of ${unwritten.join(', ')} was not written; ${how}`;
        return pass.ok ? null : how;
      },
    };
  });
});
