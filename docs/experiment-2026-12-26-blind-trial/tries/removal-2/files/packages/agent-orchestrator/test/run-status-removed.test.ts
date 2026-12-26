/**
 * A world of the status write (`runStatusesWritten`) and the removal of a run (the Run door's `forget`), searched by tsverify's
 * `exploreEffects` over the real store: a pass that writes the runs' statuses writes nothing back for a run that has been removed, and
 * still writes the status of every other run. Both actors run on the one keyspace a process keeps of a file (`keyspaceAt`), whose calls
 * are wrapped in place, since neither takes it as a service. Each order has a store of its own, holding three runs with a row and no
 * status yet, all observed by the pass, the middle one removed by a person. A budget's search is given 25 s, so the four end within the
 * runner's limit.
 */
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { Effect } from 'effect';
import { exploreEffects } from '@emyann/tsverify/lifecycle/effect';
import { scratch } from 'test-kit/scratch';
import { aRun } from './run-walks.ts';
import { doorFrom, done } from './door-walks.ts';
import { StoreRoot } from '../src/config/root.store.ts';
import { keyspaceAt, keyspaceFile } from '../src/keyspace/keyspace.store.ts';
import { RunId } from '../src/record/record.model.ts';
import { RunDoor, runDoorKeyspace } from '../src/runs/runs.store.ts';
import type { StatusDoc } from '../src/run-status/run-status.ts';
import { recordIn, runStatusesWritten } from '../src/run-status/run-status.store.ts';

const REMOVED = 'r-removed';
const OTHERS = ['r-before', 'r-other'];
const IDS = ['r-before', REMOVED, 'r-other'];

/** The status a pass observed of the run `id`. */
const observedOf = (id: string) => {
  const doc = recordIn(
    JSON.stringify({
      metadata: { name: id, namespace: 'default', creationTimestamp: '2026-10-14T09:30:00.000Z', labels: { factory: 'default' } },
      spec: { steps: [] },
      status: { phase: 'running', state: 'inFlight' },
    }),
  );
  assert.ok(doc !== null);
  return doc satisfies StatusDoc;
};

test('a pass writes no status back for a run removed under it, and still writes that of every other run', async () => {
  await exploreEffects(
    ({ through, budgeted }) => {
      const home = scratch('wf-status-world-');
      const door = doorFrom(RunDoor, runDoorKeyspace(home));
      for (const id of IDS) done(door.runs.create(aRun(id)));
      const keyspace = Effect.runSync(keyspaceAt(keyspaceFile(home)));
      const { rows, within } = keyspace;
      const seen = through('keyspace', { rows: { all: rows.all }, within });
      Object.assign(keyspace, { rows: seen.rows, within: seen.within });
      const observed = new Map(IDS.map((id) => [id, observedOf(id)]));
      return {
        actors: {
          pass: () => Effect.runPromise(budgeted(runStatusesWritten(observed).pipe(Effect.provide(StoreRoot.layer(home))))),
          person: () => Effect.runPromise(budgeted(door.runs.forget(RunId.read(REMOVED)))),
        },
        invariant: (ended) => {
          if (!ended('person').ok) return `the removal failed: ${String(ended('person').error)}`;
          const held = Effect.runSync(
            rows.all<{ readonly name: string; readonly status: string | null }>('SELECT name, status FROM runs ORDER BY name'),
          );
          const labelled = Effect.runSync(
            rows.all<{ readonly name: string }>("SELECT name FROM labels WHERE kind = 'runs' AND name = ?", [REMOVED]),
          );
          const pass = ended('pass').ok
            ? `the pass answered ${String(ended('pass').value)}`
            : `the pass failed: ${String(ended('pass').error)}`;
          if (held.some((row) => row.name === REMOVED) || labelled.length > 0) return `${REMOVED} was written back; ${pass}`;
          const unwritten = OTHERS.filter((id) => !held.some((row) => row.name === id && row.status !== null));
          if (unwritten.length > 0) return `no status was written for ${unwritten.join(', ')}; ${pass}`;
          return ended('pass').ok ? null : pass;
        },
      };
    },
    { ms: 25_000 },
  );
});
