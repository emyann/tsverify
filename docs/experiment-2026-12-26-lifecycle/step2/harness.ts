/**
 * What every world of step 2 shares: a service wrapped so each call of it passes the checker's gate, the cut of a step at a true
 * yield, an actor's operation budget, and the one test body that explores a world and writes what it found. It names nothing of a case.
 */
import fs from 'node:fs';
import { Effect, Scheduler, type Context } from 'effect';
import { explore, told, type Gate, type World } from './pilot-checker.ts';

/** `PILOT_ATOMIC=1`: a call that starts in the synchronous stretch the one before it ended in is the same step. Else every call is one. */
export const ATOMIC = process.env.PILOT_ATOMIC === '1';

/**
 * `service` with `gate` passed before every method of it that answers an Effect, labelled `<part>.<method>`, two levels deep (a door
 * of parts, or a flat service). A true yield is seen by a microtask queued when a call ends: the next call is a new step only if
 * that microtask ran, which is the only moment another fiber of the process can.
 */
export const gated = (service: Record<string, unknown>, gate: Gate) => {
  let unbroken = false;
  const ended = Effect.sync(() => {
    unbroken = true;
    queueMicrotask(() => {
      unbroken = false;
    });
  });
  const before = (label: string) =>
    Effect.suspend(() => (ATOMIC && unbroken ? Effect.sync(() => gate.note(label)) : Effect.promise(() => gate(label))));
  const wrap = (label: string, fn: unknown) =>
    typeof fn !== 'function'
      ? fn
      : (...args: unknown[]) => {
          const answer = (fn as (...a: unknown[]) => unknown)(...args);
          return Effect.isEffect(answer) ? Effect.andThen(before(label), Effect.tap(answer, () => ended)) : answer;
        };
  return Object.fromEntries(
    Object.entries(service).map(([part, methods]) => [
      part,
      typeof methods === 'function'
        ? wrap(part, methods)
        : typeof methods !== 'object' || methods === null
          ? methods
          : Object.fromEntries(Object.entries(methods).map(([name, fn]) => [name, wrap(`${part}.${name}`, fn)])),
    ]),
  );
};

/** `program` with the service `tag` gated by `gate`. */
export const through = <A, E, R, I, S>(tag: Context.Service<I, S>, program: Effect.Effect<A, E, R>, gate: Gate) =>
  Effect.flatMap(tag as never, (service) => Effect.provideService(program, tag as never, gated(service as never, gate) as never)) as Effect.Effect<A, E, R>;

/**
 * `program` on a fiber that gives way every `ops` operations, as every Effect fiber does every 2048 (`Scheduler.MaxOpsBeforeYield`).
 * A request's fiber reaches a verb with a count nobody chose, so its one automatic yield may fall on any operation: a small budget
 * tries them. Undefined leaves the runtime's own.
 */
export const budgeted = <A, E, R>(program: Effect.Effect<A, E, R>, ops: number | undefined) =>
  ops === undefined ? program : Effect.provideService(program, Scheduler.MaxOpsBeforeYield, ops);

/** `PILOT_OPS`: the budget of the actor a world gives it to; unset, the runtime's. */
export const OPS = process.env.PILOT_OPS === undefined ? undefined : Number(process.env.PILOT_OPS);

/** Every schedule of `make`'s world explored, said on stderr and written to `PILOT_OUT`. */
export const checked = async (make: () => Promise<World>) => {
  const bound = process.env.PILOT_BOUND === undefined ? undefined : Number(process.env.PILOT_BOUND);
  const began = performance.now();
  const lines: string[] = [];
  const say = (line: string) => void (lines.push(line), process.stderr.write(`${line}\n`));
  const done = await explore(make, { ...(bound === undefined ? {} : { bound }), all: process.env.PILOT_ALL === '1', say });
  const ms = Math.round(performance.now() - began);
  say(`schedules ${done.schedules}, steps ${done.steps}, skipped past the bound ${done.skipped}, violations ${done.found.length}, ${ms} ms`);
  const kinds = new Map<string, number>();
  for (const ran of done.found) kinds.set(ran.violation ?? '', (kinds.get(ran.violation ?? '') ?? 0) + 1);
  for (const [kind, n] of kinds) say(`${n} x ${kind}`);
  for (const ran of done.found.slice(0, 2)) say([`-- ${ran.violation}`, ...told(ran)].join('\n'));
  fs.writeFileSync(process.env.PILOT_OUT ?? './out.json', JSON.stringify({ schedules: done.schedules, steps: done.steps, skipped: done.skipped, violations: done.found.length, kinds: [...kinds], first: done.found.slice(0, 2).map((r) => ({ violation: r.violation, trace: told(r) })), ms, lines }, null, 1));
  return done;
};
