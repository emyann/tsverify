/**
 * A pass that writes the runs' statuses (`runStatusesWritten`) while a run is removed through the Run door (`runs.forget`): the removed
 * run gets nothing back, no row and no label, and every other run's status is written. A world of tsverify's (`exploreEffects`): the real
 * writer and the real removal over one keyspace file, in the orders their steps can take where their fibers give way.
 * The keyspace is kept by its file, not given as a service, so the one both actors open is wrapped where it is kept.
 */
import { test } from 'vitest';
import { exploreEffects } from '@emyann/tsverify/lifecycle/effect';
import { Cause, Effect } from 'effect';
import { scratch } from 'test-kit/scratch';
import { plantRun } from '../../testing.ts';
import { StoreRoot } from '../config/root.store.ts';
import { keyspaceAt, keyspaceFile } from '../keyspace/keyspace.store.ts';
import { RunId } from '../record/record.model.ts';
import { RunDoor } from '../runs/runs.store.ts';
import type { StatusDoc } from './run-status.ts';
import { runStatusesWritten } from './run-status.store.ts';

/** The run removed, between the two that stay, so a write before it and a write after it are both at stake. */
const REMOVED = 'bbbb';
const STAYING = ['aaaa', 'cccc'];
const ALL = ['aaaa', REMOVED, 'cccc'];

/** What the pass observed of the run `id`, judged while every run was there. */
const observedOf = (id: string) =>
  ({
    metadata: { name: id, namespace: 'default', creationTimestamp: '2026-10-14T09:30:00.000Z', labels: { workflow: 'w' } },
    from: null,
    startedBy: null,
    phase: 'running',
    unjudged: { error: 'a journal does not read', steps: [], state: 'inFlight' },
  }) satisfies StatusDoc;

test('a run removed while a pass writes the statuses gets nothing back, and every other run has its status', async () => {
  await exploreEffects(({ through, budgeted }) => {
    const home = scratch('nemia-run-status-removed-');
    for (const id of ALL) plantRun(home, id, '{}');
    const keyspace = Effect.runSync(keyspaceAt(keyspaceFile(home)));
    const unseen = { ...keyspace };
    Object.assign(keyspace, through('keyspace', unseen));
    const rows = <A extends object>(sql: string) => Effect.runSync(unseen.rows.all<A>(sql));
    return {
      actors: {
        pass: () =>
          Effect.runPromise(
            budgeted(
              runStatusesWritten(new Map(ALL.map((id) => [id, observedOf(id)] as const))).pipe(Effect.provideService(StoreRoot, home)),
            ),
          ),
        removal: () =>
          Effect.runPromise(
            budgeted(Effect.flatMap(RunDoor, (door) => door.runs.forget(RunId.read(REMOVED))).pipe(Effect.provideService(StoreRoot, home))),
          ),
      },
      invariant: (ended) => {
        const removal = ended('removal');
        if (!removal.ok) return `the removal failed: ${Cause.pretty(Cause.die(removal.error))}`;
        const held = new Map(rows<{ name: string; status: string | null }>('SELECT name, status FROM runs').map((r) => [r.name, r.status]));
        if (held.has(REMOVED)) return `${REMOVED} was removed and has a row again, its status ${held.get(REMOVED)}`;
        const labels = rows<{ name: string }>("SELECT name FROM labels WHERE kind = 'runs'").filter((l) => l.name === REMOVED);
        if (labels.length > 0) return `${REMOVED} was removed and has ${labels.length} label(s) again`;
        const pass = ended('pass');
        const unwritten = STAYING.filter((id) => (held.get(id) ?? null) === null);
        if (unwritten.length > 0)
          return `${unwritten.join(' and ')} stayed and got no status; the pass ${pass.ok ? `answered ${String(pass.value)}` : `failed: ${String(pass.error)}`}`;
        return pass.ok ? null : `the pass failed: ${String(pass.error)}`;
      },
    };
  });
});
