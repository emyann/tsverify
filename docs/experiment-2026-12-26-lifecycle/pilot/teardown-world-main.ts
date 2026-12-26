/**
 * The world of the teardown sweep against a retry: one failed run past its delay, the real `teardownOnce` and the real `retryRun`, each
 * on the real store through a Run door whose every call passes the checker's gate first. Runs as a Vitest file of the clone, on the
 * test's own stage (`makeWorld`, the helpers of `test/teardown.test.ts` wrapped in a function by `gen.sh`, unchanged).
 *
 * The invariant: once both are over, a retry that was accepted has no pruned mark over its run, and the passes that follow put its
 * try at work in a worktree that stands.
 */
import { test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Effect, Logger, Scheduler } from 'effect';
import { explore, told, type Actor, type Gate, type World } from './pilot-checker.ts';
import { makeWorld } from './pilot-prelude.gen.ts';
import { configGiven } from './config-given.ts';
import { clockAt } from './steered.ts';
import { runRecord } from '../testing.ts';
import { RunDoor } from '../src/runs/runs.store.ts';
import { PlaceService } from '../src/place/place.store.ts';
import { retryRun } from '../src/runner.ts';
import { teardownOnce } from '../src/teardown/teardown.verb.ts';

const DAY = 24 * 60 * 60 * 1000;
const OUT = process.env.PILOT_OUT ?? './out.json';

/**
 * The Run door with `gate` passed before every call of it that answers an Effect, labelled `<part>.<method>`. With `PILOT_ATOMIC=1` a
 * call that starts in the same synchronous stretch as the one before it ended passes no gate: no microtask ran between the two, so
 * nothing else of one process could have, and the two are one step. Without it every call is a step, as between two processes.
 */
const ATOMIC = process.env.PILOT_ATOMIC === '1';
const RETRY_OPS = process.env.PILOT_RETRY_OPS === undefined ? undefined : Number(process.env.PILOT_RETRY_OPS);
const gated = (door: Record<string, unknown>, gate: Gate) => {
  let unbroken = false;
  const ended = Effect.sync(() => {
    unbroken = true;
    queueMicrotask(() => {
      unbroken = false;
    });
  });
  const before = (label: string) =>
    Effect.withFiber((fiber) => {
      if (process.env.PILOT_OPS_SAID === '1') process.stderr.write(`OPS ${label} at ${(fiber as unknown as { currentOpCount: number }).currentOpCount}\n`);
      return ATOMIC && unbroken ? Effect.sync(() => gate.note(label)) : Effect.promise(() => gate(label));
    });
  return Object.fromEntries(
    Object.entries(door).map(([part, methods]) => [
      part,
      typeof methods !== 'object' || methods === null
        ? methods
        : Object.fromEntries(
            Object.entries(methods).map(([name, fn]) => [
              name,
              typeof fn !== 'function'
                ? fn
                : (...args: unknown[]) => {
                    const answer = fn(...args);
                    return Effect.isEffect(answer) ? Effect.andThen(before(`${part}.${name}`), Effect.tap(answer, () => ended)) : answer;
                  },
            ]),
          ),
    ]),
  );
};

/** `program` on the door gated by `gate`. */
const through = <A, E, R>(program: Effect.Effect<A, E, R>, gate: Gate) =>
  Effect.flatMap(RunDoor, (door) => Effect.provideService(program, RunDoor, gated(door as never, gate) as never));

const make = async () => {
  const w = makeWorld();
  const { id } = await w.failed();
  // Enough files in the worktree for the sweep's disk walk to end a burst and yield, as it does on a real worktree.
  const lane = runRecord(w.ROOT, id).steps.work.workspace!;
  if (ATOMIC) {
    fs.mkdirSync(path.join(lane, 'many'));
    for (let k = 0; k < 1100; k++) fs.writeFileSync(path.join(lane, 'many', `f${k}`), '');
    w.world().commit(lane, 'many files');
  }
  // The place as it is in production: every question to it waits, so whoever asked gives way. The stage's own answers at once.
  const place = w.stage.place().place;
  const waits = PlaceService.layer({
    declared: place.declared,
    ask: (verb, request, options) => Effect.andThen(Effect.promise(() => Promise.resolve()), place.ask(verb, request, options)),
    askNow: place.askNow,
  } as never);
  await w.tick();
  await w.tick();
  const sweep: Actor = {
    name: 'sweep',
    run: (gate) =>
      w.runEngine(
        w.engine(),
        through(teardownOnce(), gate).pipe(
          Effect.provide(configGiven(w.ROOT, w.ENV)),
          Effect.provide(ATOMIC ? waits : w.counting([], {})),
          Effect.provide(Logger.layer([])),
          Effect.provide(clockAt({ now: w.STARTED + 7.1 * DAY })),
        ) as never,
      ),
  };
  const retry: Actor = {
    name: 'retry',
    // PILOT_RETRY_OPS: the retry's fiber gives way every that many operations, as every Effect fiber does every 2048
    // (effect's Scheduler.MaxOpsBeforeYield; internal/effect.js, the run loop's shouldYield). A request's fiber reaches the verb with a
    // count nobody chose, so the one automatic yield may fall on any operation of it: a small budget tries them.
    run: (gate) =>
      w.stage.runWith(
        w.engine(),
        (RETRY_OPS === undefined
          ? through(retryRun(id, 'work', { mode: 'continue' }), gate)
          : Effect.provideService(through(retryRun(id, 'work', { mode: 'continue' }), gate), Scheduler.MaxOpsBeforeYield, RETRY_OPS)) as never,
      ),
  };
  return {
    actors: [sweep, retry],
    check: async (ended) => {
      if (!ended.sweep.ok) return `the sweep failed: ${String(ended.sweep.value)}`;
      if (!ended.retry.ok) return null;
      const mark = runRecord(w.ROOT, id).pruned;
      const atWork = await w.ticked(() => w.atWork(id), 'tried again').then(
        () => true,
        () => false,
      );
      const lane = runRecord(w.ROOT, id).steps.work.workspace;
      const stands = lane !== undefined && fs.existsSync(lane) && fs.existsSync(path.join(w.ROOT, 'worktrees', id));
      const after = !atWork ? 'twelve passes never put its try at work' : stands ? 'its try is at work in its worktree' : 'its try is at work with no worktree';
      if (mark !== undefined) return `the retry was accepted over a run marked pruned (${mark.worktrees.length} worktree listed); after: ${after}`;
      if (!atWork || !stands) return `the retry was accepted, no mark; after: ${after}`;
      return null;
    },
  } satisfies World;
};

test('the sweep against a retry: every schedule', { timeout: 3_600_000 }, async () => {
  const bound = process.env.PILOT_BOUND === undefined ? undefined : Number(process.env.PILOT_BOUND);
  const began = performance.now();
  const lines: string[] = [];
  const say = (line: string) => void (lines.push(line), process.stderr.write(`${line}\n`));
  const done = await explore(make, { ...(bound === undefined ? {} : { bound }), all: process.env.PILOT_ALL === '1', say, seen: (ran) => say([`== ${ran.violation ?? 'holds'}`, ...told(ran)].join('\n')) });
  const ms = Math.round(performance.now() - began);
  say(`schedules ${done.schedules}, steps ${done.steps}, skipped past the bound ${done.skipped}, violations ${done.found.length}, ${ms} ms`);
  for (const ran of done.found.slice(0, 3)) say([`-- ${ran.violation}`, ...told(ran)].join('\n'));
  fs.writeFileSync(OUT, JSON.stringify({ ...done, ms, lines }, null, 1));
});
