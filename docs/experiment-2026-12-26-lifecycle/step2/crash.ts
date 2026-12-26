/**
 * A crash explorer for synchronous code that writes files: the program is run once whole to count its writes, then once for each
 * write with the process "killed" just before it, then the recovery is run and the world's check asked. A kill is a throw from the
 * write, and from every write after it, so nothing the program catches lets it go on.
 *
 * The scheduler of `checker.ts` cannot do this: synchronous code cannot be parked at a gate, and nothing of one process runs inside it
 * anyway. What can happen inside it is that the process dies. A recursive removal is one call that is many writes on disk, so it is
 * replaced by the walk it stands for, one entry a write (`PILOT_RM=atomic` leaves it one call, to see what that hides).
 */
import fs from 'node:fs';
import path from 'node:path';

class Killed extends Error {}

const SPLIT = process.env.PILOT_RM !== 'atomic';
const WRITES = ['mkdirSync', 'renameSync', 'rmdirSync', 'unlinkSync', 'writeFileSync', 'writeSync', 'chmodSync', 'copyFileSync', 'symlinkSync', 'rmSync'] as const;

/** `run` with the process killed before its write number `at` (none where it makes fewer): the writes it made, and whether it was killed. */
export const killedAt = (at: number, run: () => unknown) => {
  const real = { ...fs };
  const made: string[] = [];
  let dead = false;
  const point = (label: string) => {
    if (dead || made.length === at) {
      dead = true;
      throw new Killed(label);
    }
    made.push(label);
  };
  const short = (target: unknown) => String(target).split(path.sep).slice(-3).join('/');
  /** A recursive removal as the walk it is: every entry under `target`, deepest first, each one write. */
  const removed = (target: string) => {
    const stat = real.lstatSync(target, { throwIfNoEntry: false });
    if (stat === undefined) return;
    if (stat.isDirectory()) {
      for (const entry of real.readdirSync(target)) removed(path.join(target, entry));
      point(`rmdir ${short(target)}`);
      real.rmdirSync(target);
    } else {
      point(`unlink ${short(target)}`);
      real.unlinkSync(target);
    }
  };
  const patched = fs as unknown as Record<string, (...args: never[]) => unknown>;
  for (const name of WRITES)
    patched[name] = ((...args: unknown[]) => {
      const recursive = name === 'rmSync' && (args[1] as { recursive?: boolean } | undefined)?.recursive === true;
      if (recursive && SPLIT) return removed(String(args[0]));
      point(`${name.replace('Sync', '')} ${typeof args[0] === 'number' ? 'fd' : short(args[0])}`);
      return (real[name] as (...a: unknown[]) => unknown)(...args);
    }) as never;
  try {
    run();
    return { made, killed: null };
  } catch (err) {
    if (!(err instanceof Killed) && !dead) throw err;
    return { made, killed: err instanceof Killed ? err.message : `after ${made.at(-1) ?? 'nothing'}` };
  } finally {
    for (const name of WRITES) patched[name] = real[name] as never;
  }
};

export type CrashWorld = {
  /** The program a kill may cut short. */
  readonly run: () => unknown;
  /** What runs after the restart, whole. */
  readonly recover: () => unknown;
  /** The invariant's violation in words once the recovery is over, or null. */
  readonly check: () => string | null;
};

/** Every kill of `make`'s program, each in a fresh world: the points tried and those whose recovery breaks the invariant. */
export const everyKill = (make: () => CrashWorld) => {
  const whole = make();
  const { made } = killedAt(Number.POSITIVE_INFINITY, whole.run);
  const found: { at: number; before: string; violation: string }[] = [];
  let failed = 0;
  for (let at = 0; at < made.length; at++) {
    const world = make();
    const cut = killedAt(at, world.run);
    let violation: string | null;
    try {
      world.recover();
      violation = world.check();
    } catch (err) {
      failed += 1;
      violation = `the recovery failed: ${err instanceof Error ? err.message.split('\n')[0] : String(err)}`;
    }
    if (violation !== null) found.push({ at, before: cut.killed ?? made[at] ?? '', violation });
  }
  return { points: made.length, writes: made, found, failed, unbroken: whole.check() };
};
