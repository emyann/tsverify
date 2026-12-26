import { test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Effect, Logger } from 'effect';
import { makeWorld } from './pilot-prelude.gen.ts';
import { configGiven } from './config-given.ts';
import { clockAt } from './steered.ts';
import { runRecord } from '../testing.ts';
import { PlaceService } from '../src/place/place.store.ts';
import { retryRun } from '../src/runner.ts';
import { teardownOnce } from '../src/teardown/teardown.verb.ts';
import { checked, driven } from './shared.ts';
const DAY = 24 * 60 * 60 * 1000;

const make = async (stage: any) => {
  const w = makeWorld();
  const { id } = await w.failed();
  // Enough files in the worktree for the sweep's disk walk to end a burst and yield, as it does on a real worktree.
  const lane = runRecord(w.ROOT, id).steps.work.workspace!;
  {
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
  return {
    actors: {
      sweep: () => w.runEngine(w.engine(), driven(stage, teardownOnce()).pipe(
        Effect.provide(configGiven(w.ROOT, w.ENV)), Effect.provide(waits), Effect.provide(Logger.layer([])), Effect.provide(clockAt({ now: w.STARTED + 7.1 * DAY })))),
      retry: () => w.stage.runWith(w.engine(), driven(stage, retryRun(id, 'work', { mode: 'continue' }))),
    },
    invariant: async (ended: any) => {
      if (!ended('sweep').ok) return `the sweep failed: ${String(ended('sweep').error)}`;
      if (!ended('retry').ok) return null;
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
  };
};
test('teardown', { timeout: 3_600_000 }, () => checked(make as never));
