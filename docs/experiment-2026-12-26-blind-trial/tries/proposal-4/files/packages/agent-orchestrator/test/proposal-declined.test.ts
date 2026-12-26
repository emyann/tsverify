/**
 * Two worlds of one sentence: a proposal the person declined stays declined, and none of its objects is written once it is. Each runs the
 * real programs, over the real doors on a store of its own, in the orders their steps can take (tsverify's `exploreEffects`): the
 * person's decline against the tick's pass that applies a proposal approved while its run went, the run now judged succeeded, and
 * against the approval that applies it at once.
 *
 * What came after what is read off the keyspace: every write takes the store's next revision, so an object at a revision past the
 * decline's was written once the proposal was declined. An explored world is no proof: it says no order it tried breaks the sentence.
 */
import { test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Effect, Result } from 'effect';
import { exploreEffects, type EffectStage, type Ended } from '@emyann/tsverify/lifecycle/effect';
import type { Proposal, ProposedObject } from 'objects';
import { testEngine } from 'agent-runtime/testing';
import { scratch } from 'test-kit/scratch';
import { proposalsPass } from '../src/apply/pass.verb.ts';
import { approveProgram, declineProgram, proposalGet } from '../src/approval/approve.verb.ts';
import { PERSON } from '../src/caller/caller.ts';
import type { StoreConfig } from '../src/config/config.store.ts';
import { StoreRoot, storeConfigLayer } from '../src/config/root.store.ts';
import { keyspaceAt, keyspaceFile } from '../src/keyspace/keyspace.store.ts';
import { ProposalDoor } from '../src/proposal/proposal.store.ts';
import { proposeProgram } from '../src/propose/propose.verb.ts';
import type { Refusal } from '../src/refusal/refusal.ts';
import { RoleDoor } from '../src/role/role.store.ts';
import { RunDoor } from '../src/runs/runs.store.ts';
import type { PlaceService } from '../src/place/place.store.ts';
import { EngineService, engineOf } from '../src/runtime-client.ts';
import { testPlace } from '../place/memory/index.ts';
import { plantFactory } from '../testing.ts';

const STORES = scratch('wf-proposal-declined-');
const FACTORY = 'crew';
const RUN = 'r1';
/** Two objects, so a decline can fall before the first is written, or between the two. */
const ROLES = ['first', 'second'];
/** A minute and forty seconds over the four budgets, so a search that runs out says what it left before the runner ends it. */
const LIMITS = { ms: 25_000 };

/** What the programs ask of the process that runs them. */
type Services = EngineService | PlaceService | StoreRoot | StoreConfig;

/** `program` given an engine and a place that hold nothing, and the store `home`. */
const over = <A, E>(home: string, program: Effect.Effect<A, E, Services>) =>
  program.pipe(
    Effect.provide(EngineService.layer(engineOf(testEngine().layer))),
    Effect.provide(testPlace().layer),
    Effect.provide(storeConfigLayer({ ...process.env, WF_ROOT: home })),
  );

/** A store of its own with the factory and its run, and a proposal of the two roles waiting on the person. */
async function proposed(applyAt: 'approval' | 'run-end') {
  const home = fs.mkdtempSync(path.join(STORES, 'store-'));
  const run = <A, E>(program: Effect.Effect<A, E, Services>) => Effect.runPromise(over(home, program));
  plantFactory(home, FACTORY, JSON.stringify({ volumes: [{ path: home, readOnly: false }] }));
  await run(
    Effect.flatMap(RunDoor, (door) =>
      door.runs.create({
        id: RUN,
        workspace: home,
        brief: 'the proposing run',
        createdAt: '2026-11-01T08:00:00.000Z',
        workflowDir: path.join(home, 'no-such-workflow'),
        place: { kind: 'folder' },
        workflow: [{ name: 'design', after: [], body: 'Design it.' }],
        steps: {},
        factory: FACTORY,
      } as never),
    ),
  );
  const objects = ROLES.map(
    (name) =>
      ({
        kind: 'Role',
        metadata: { name },
        spec: { rules: [{ resources: ['workflows'], resourceNames: [], verbs: ['update'] }] },
      }) satisfies ProposedObject,
  );
  const agent = { kind: 'agent', agent: 'implementer', factory: FACTORY, run: RUN, step: 'design' } as const;
  const { metadata } = await run(proposeProgram(agent, FACTORY, { objects, applyAt }, { home }));
  return { home, run, name: metadata.name };
}

/**
 * A stage's actors over the store `home`: a program with the doors the actors share wrapped, the whole of it on the search's budget, a
 * refusal its answer, so an actor that fails is one that died.
 */
const actorsOver =
  ({ through, budgeted }: EffectStage, home: string) =>
  <A, E>(program: Effect.Effect<A, E, Services>) =>
  () =>
    Effect.runPromise(
      budgeted(
        over(
          home,
          Effect.result(program).pipe(
            Effect.updateService(ProposalDoor, (door) => through('proposal door', door)),
            Effect.updateService(RoleDoor, (door) => through('role door', door)),
            Effect.updateService(RunDoor, (door) => through('run door', door)),
          ),
        ),
      ),
    );

/**
 * How the store `home` breaks the sentence for the proposal `name`, or null: it is no longer declined, or one of its roles is at a revision
 * past the decline's. A decline refused as too late (`Conflict`) declined nothing; one refused otherwise is a world gone wrong.
 */
const broken = (home: string, name: string, ended: (actor: string) => Ended, actors: readonly string[]) =>
  Effect.gen(function* () {
    const died = actors.find((actor) => !ended(actor).ok);
    if (died !== undefined) return `${died} died: ${String(ended(died).error)}`;
    const declined = ended('person').value as Result.Result<Proposal, Refusal>;
    if (Result.isFailure(declined)) return declined.failure._tag === 'Conflict' ? null : `the decline failed: ${String(declined.failure)}`;
    const at = Number(declined.success.metadata.resourceVersion);
    const { phase } = (yield* proposalGet(FACTORY, name)).status;
    if (phase !== 'declined') return `the proposal was declined at revision ${at} and is ${phase}`;
    const keyspace = yield* keyspaceAt(keyspaceFile(home));
    for (const role of ROLES) {
      const record = yield* keyspace.get(`/registry/roles/${FACTORY}/${role}`);
      if (record !== undefined && record.revision > at)
        return `the proposal was declined at revision ${at}, and its Role ${role} was written after it, at revision ${record.revision}`;
    }
    return null;
  }).pipe(Effect.provideService(StoreRoot, home), Effect.runPromise);

test('a proposal declined while a tick applies it stays declined, and none of its objects is written once it is', async () => {
  await exploreEffects(async (stage) => {
    const { home, run, name } = await proposed('run-end');
    await run(approveProgram(PERSON, FACTORY, name, { home }));
    const actor = actorsOver(stage, home);
    return {
      actors: {
        tick: actor(proposalsPass({ home }, () => 'succeeded')),
        person: actor(declineProgram(PERSON, FACTORY, name)),
      },
      invariant: (ended) => broken(home, name, ended, ['tick', 'person']),
      close: () => fs.rmSync(home, { recursive: true, force: true }),
    };
  }, LIMITS);
});

test('a proposal declined while its approval applies it stays declined, and none of its objects is written once it is', async () => {
  await exploreEffects(async (stage) => {
    const { home, name } = await proposed('approval');
    const actor = actorsOver(stage, home);
    return {
      actors: {
        approver: actor(approveProgram(PERSON, FACTORY, name, { home })),
        person: actor(declineProgram(PERSON, FACTORY, name)),
      },
      invariant: (ended) => broken(home, name, ended, ['approver', 'person']),
      close: () => fs.rmSync(home, { recursive: true, force: true }),
    };
  }, LIMITS);
});
