/**
 * A probe, not a check: does each stretch the retry runs between its read of the run and its write of the ask leave the synchronous
 * stretch (a microtask queued before it has run by the time it ends), in this world and through the production engine (`engine(env)`)?
 */
import { test } from 'vitest';
import { Effect } from 'effect';
import { makeWorld } from './pilot-prelude.gen.ts';
import { runRecord } from '../testing.ts';
import { RunDoor } from '../src/runs/runs.store.ts';
import { RunId } from '../src/record/record.model.ts';
import { engine as realEngine, EngineService } from '../src/runtime-client.ts';
import { taskPhasesRead } from '../src/views/views.verb.ts';
import { broughtBack } from '../src/setup/brought-back.store.ts';

/** `effect`, and whether a microtask ran before it ended: true where it left the synchronous stretch. */
const yielded = <A, E, R>(label: string, effect: Effect.Effect<A, E, R>) =>
  Effect.suspend(() => {
    let ran = false;
    queueMicrotask(() => { ran = true; });
    return Effect.tap(effect, () => Effect.sync(() => process.stderr.write(`PROBE ${label}: ${ran ? 'YIELDED' : 'unbroken'}\n`)));
  });

test('where the retry yields', { timeout: 600_000 }, async () => {
  const w = makeWorld();
  const { id } = await w.failed();
  await w.tick();
  const tasks = Object.values(runRecord(w.ROOT, id).steps).flatMap((s) => [s.taskId, ...(s.tries ?? []).map((t) => t.taskId)]).filter(Boolean);
  process.stderr.write(`PROBE tasks ${tasks.join(', ')}\n`);
  const program = Effect.gen(function* () {
    const run = yield* yielded('runs.read', Effect.flatMap(RunDoor, (d) => d.runs.read(RunId.read(id))));
    yield* yielded('taskPhasesRead (the engine given)', taskPhasesRead(run));
    yield* yielded('broughtBack', broughtBack(run));
    return run;
  });
  const run = await w.stage.runWith(w.engine(), program as never) as never;
  const real = realEngine({ ...w.ENV, WF_ROOT: w.ROOT });
  for (const task of [...tasks, 'no-such-task']) {
    const view = await Effect.runPromise(yielded(`production engine view(${task})`, real.view(task as string)).pipe(Effect.map((v) => v), Effect.catchCause((c) => Effect.succeed(`failed: ${String(c)}`.slice(0, 200)))) as never);
    process.stderr.write(`PROBE   -> ${typeof view === 'string' ? view : JSON.stringify({ phase: (view as { phase?: string }).phase, attempts: (view as { attempts?: unknown[] }).attempts?.length })}\n`);
  }
  await w.stage.runWith(real as never, Effect.provideService(yielded('taskPhasesRead (production engine)', taskPhasesRead(run)), EngineService, real as never) as never).catch((e) => process.stderr.write(`PROBE real taskPhases failed: ${String(e).slice(0, 300)}\n`));
});
