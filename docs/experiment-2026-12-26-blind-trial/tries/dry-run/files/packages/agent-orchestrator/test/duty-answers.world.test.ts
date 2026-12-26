/**
 * An answer to a duty beside what else moves it, in the orders their steps can take (`exploreEffects`): an answer to one asking never
 * settles another, and one accepted as True leaves the duty done. The real verb of an answer (`dutyAnswered`) and the real setup of a
 * pass (`setUp`, which opens a run's duties again once its teardown was asked, and asks its setup's anew) run over one Run door of a
 * keyspace in memory, new for each order. What one actor decides alone is held by `duties.test.ts` and proved by
 * `contracts/run-duty.contract.ts`.
 *
 * The door answers with no promise, as the store's own does (`node:sqlite`): a fiber gives way in it only where Effect makes it, which is
 * the place the search moves, or where it waits for the other's transaction.
 */
import { beforeEach, test, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { exploreEffects, type EffectSetup, type Ended } from '@emyann/tsverify/lifecycle/effect';
import { testEngine } from 'agent-runtime/testing';
import { Effect } from 'effect';
import { scratch } from 'test-kit/scratch';
import { testPlace } from '../place/memory/index.ts';
import { addFactoryAt, factoryText, plantFactory } from '../testing.ts';
import { dutyAnswered } from '../src/condition/duty.verb.ts';
import type { RunDuty } from '../src/duty/duty.model.ts';
import { treeDir, writeTreeWiring } from '../src/factory/applied/applied.store.ts';
import { RunId } from '../src/record/record.model.ts';
import { thawed } from '../src/runs/kept-runs.store.ts';
import { runDoorMemory } from '../src/runs/memory.store.ts';
import { RunDoor } from '../src/runs/runs.store.ts';
import { engineOf, EngineService } from '../src/runtime-client.ts';
import { setUp } from '../src/setup/setup.verb.ts';
import { mayFileOf } from '../src/tick/advance.verb.ts';
import { readRun } from '../src/tick/told.verb.ts';
import { configGiven } from './config-given.ts';
import { doorFrom } from './door-walks.ts';
import { aRun } from './run-walks.ts';

const ID = 'r-1';
const AT = Date.parse('2026-12-01T09:00:00.000Z');
const PREVIEW = { kind: 'agent', agent: 'preview', holds: 'program', factory: 'mill', run: null, step: null } as const;
const CACHE = { condition: 'cache', phase: 'setup', optional: true } as const;
const GONE = { condition: 'preview-gone', phase: 'teardown', optional: false } as const;

let ROOT = '';

/** The factory `mill` planted, whose program `preview` holds both duties: read by every actor, written by none. */
const millPlanted = () => {
  vi.useFakeTimers({ toFake: ['Date'], now: AT });
  ROOT = scratch('wf-duty-world-');
  const repo = path.join(ROOT, 'repo');
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
  addFactoryAt(ROOT, { name: 'mill', volumes: [`${repo}:rw`] });
  const { workflows: _w, hires: _h, ...rest } = JSON.parse(factoryText(ROOT, 'mill') ?? '{}') as Record<string, unknown>;
  fs.mkdirSync(treeDir(ROOT, 'mill'), { recursive: true });
  const preview = { run: 'node preview.ts', writes: [CACHE.condition, GONE.condition], duties: [CACHE, GONE] };
  writeTreeWiring(ROOT, 'mill', { workflows: [], hires: {}, programs: { preview } });
  plantFactory(ROOT, 'mill', JSON.stringify({ ...rest, template: { source: path.join(ROOT, 'template'), version: '1.0.0', params: {} } }));
};

beforeEach(millPlanted);

/** A duty of `preview` asked once and not answered. */
const asked = ({ condition, phase, optional }: typeof CACHE | typeof GONE) =>
  ({
    name: condition,
    phase,
    required: !optional,
    program: 'preview',
    held: true,
    mark: 'asked',
    tries: 1,
    askedAt: AT,
    answer: null,
  }) satisfies RunDuty;

type Answer = { readonly duty: string; readonly status: 'True' | 'False' | 'Unknown' };

/**
 * What an answer to the first asking broke, in words, or null: it settled a later asking, or it was accepted as True and its duty was not
 * left done, in what it was told or, unless a pass that goes on (`goesOn`) opened the duty again since, in what the run holds. An answer
 * refused for its asking came late, which is a right end.
 */
const brokenBy = (name: string, { duty, status }: Answer, end: Ended, duties: readonly RunDuty[], goesOn: boolean) => {
  if (!end.ok) return /asking|has asked for/.test(String(end.error)) ? null : `${name} failed: ${String(end.error)}`;
  const kept = duties.find((d) => d.name === duty);
  const stands = `${duty} is ${kept?.mark} on asking ${kept?.tries}`;
  if (kept !== undefined && kept.tries > 1 && kept.answer !== null) return `${name} answered asking 1, and ${stands}`;
  if (status !== 'True') return null;
  const told = end.value as { readonly state: string; readonly reason: string | null };
  if (told.state !== 'done') return `${name} was accepted as True and told ${told.state} (${told.reason}): ${stands}`;
  if (goesOn && (kept?.mark === 'idle' || kept?.tries !== 1)) return null;
  return kept?.mark === 'done' ? null : `${name} was accepted as True, and ${stands}`;
};

/**
 * A run whose two duties were asked once, `answers` each given to that asking by `preview`, and, where `goesOn`, the pass of the run
 * retried after its teardown was asked, whose setup opens both duties and asks its own again.
 */
const world = (answers: Readonly<Record<string, Answer>>, goesOn: boolean) =>
  (async ({ through, budgeted }) => {
    const door = doorFrom(RunDoor, runDoorMemory(ROOT));
    const runs = through('door', door);
    const engine = engineOf(testEngine().layer);
    const id = RunId.read(ID);
    const place = testPlace();
    const { made, reads } = await Effect.runPromise(
      Effect.gen(function* () {
        yield* door.runs.create({ ...aRun(ID), isolate: false, factory: 'mill', duties: [asked(CACHE), asked(GONE)] });
        const made = yield* door.runs.read(id);
        return { made, reads: (yield* readRun(engine, made, { steps: [] })).read };
      }).pipe(Effect.provideService(RunDoor, door), Effect.provide(configGiven(ROOT))),
    );
    const run = thawed(made);
    const answering =
      ({ duty, status }: Answer) =>
      () =>
        Effect.runPromise(
          budgeted(
            dutyAnswered({ runId: ID, duty, status, try: 1, message: 'of asking 1', caller: PREVIEW }).pipe(
              Effect.provideService(RunDoor, runs),
              Effect.provideService(EngineService, engine),
              Effect.provide(configGiven(ROOT)),
            ),
          ),
        );
    const pass = () =>
      Effect.runPromise(
        budgeted(
          setUp(
            { run, reads, home: ROOT, notes: [], mayFile: mayFileOf(run) },
            { tries: [], rounds: [], checks: [], ready: ['implement'] },
          ).pipe(Effect.provideService(RunDoor, runs), Effect.provide(place.layer), Effect.provide(configGiven(ROOT))),
        ),
      );
    return {
      actors: { ...Object.fromEntries(Object.entries(answers).map(([name, one]) => [name, answering(one)])), ...(goesOn ? { pass } : {}) },
      invariant: async (ended) => {
        if (goesOn && !ended('pass').ok) return `the pass failed: ${String(ended('pass').error)}`;
        const duties = await Effect.runPromise(door.duties.of(id));
        const broken = Object.entries(answers).flatMap(([name, one]) => brokenBy(name, one, ended(name), duties, goesOn) ?? []);
        return broken.length > 0 ? broken.join('; ') : null;
      },
    };
  }) satisfies EffectSetup;

test('an answer to a setup duty never settles the asking after it, and one accepted as True leaves it done, beside a pass that asks again', async () => {
  await exploreEffects(world({ program: { duty: CACHE.condition, status: 'True' } }, true));
});

test('an answer to a teardown duty accepted as True leaves it done, beside a pass that opens it again', async () => {
  await exploreEffects(world({ program: { duty: GONE.condition, status: 'True' } }, true));
});

test('an answer accepted as True leaves the duty done beside another answer to the same asking', async () => {
  await exploreEffects(
    world({ done: { duty: CACHE.condition, status: 'True' }, failed: { duty: CACHE.condition, status: 'False' } }, false),
  );
});
