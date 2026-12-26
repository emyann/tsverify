/**
 * A proposal the person declined stays declined, and none of its objects is written once it is: held as a world, the real programs run by
 * tsverify's search of orders (`exploreEffects`, the skill's `worlds.md`) in the orders their fibers' steps can take. Two worlds, one per
 * program that applies: the tick's pass on an approved run-end proposal whose run succeeded (`applyProgram`, as `proposalsPass` calls it),
 * and an approval of a waiting one (`approveProgram`), each against the person's `declineProgram`. The api serves requests in the daemon's
 * process, so the two are fibers of one event loop. The store is the real one, on a scratch root: every record is at a revision of one
 * keyspace, so an object at a revision past the decline's was written after it. Both programs run once before any search, so what a
 * process does the first time alone (the store opened, say) is in no order.
 */
import { beforeAll, describe, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { exploreEffects } from '@emyann/tsverify/lifecycle/effect';
import { Effect } from 'effect';
import { testEngine } from 'agent-runtime/testing';
import type { Proposal, ProposedObject } from 'objects';
import { scratch } from 'test-kit/scratch';
import { testPlace } from '../place/memory/index.ts';
import { eachTest, givenPlace } from './placed.ts';
import { engineOf, EngineService } from '../src/runtime-client.ts';
import { proposeProgram } from '../src/propose/propose.verb.ts';
import { approveProgram, declineProgram, proposalGet } from '../src/approval/approve.verb.ts';
import { applyProgram } from '../src/apply/apply.verb.ts';
import { ProposalDoor } from '../src/proposal/proposal.store.ts';
import { RoleDoor } from '../src/role/role.store.ts';
import { roleGet } from '../src/role/role.verb.ts';
import { RunDoor } from '../src/runs/runs.store.ts';
import { PERSON, type ProposalCaller } from '../src/caller/caller.ts';
import { plantFactory } from '../testing.ts';
import type { Env } from '../src/config/config.store.ts';

const ROOT = scratch('wf-proposal-declined-');
const ENV: Env = { ...process.env, WF_ROOT: ROOT };
const PLACE = { home: ROOT };
const FACTORY = 'declined';
const RUN = 'r1';
/** The roles each proposal creates: two, so the search can step in between the first's write and the second's. */
const ROLES = ['first', 'second'] as const;

const stand = eachTest(testPlace);
const engine = eachTest(testEngine);

/** `program` whole, its layers inside, so an actor's budget is on all of it. */
const whole = <A, E>(program: Effect.Effect<A, E, any>) =>
  givenPlace(() => stand().layer, ENV)(Effect.provide(program, EngineService.layer(engineOf(engine().layer)))) as Effect.Effect<A, E>;
const run = <A, E>(program: Effect.Effect<A, E, any>) => Effect.runPromise(whole(program));

/** The agent whose run proposes: a run-end proposal is a run's. */
const PROPOSER: ProposalCaller = {
  kind: 'agent',
  agent: 'implementer',
  holds: 'agent',
  factory: FACTORY,
  run: RUN,
  workflow: null,
  step: 'design',
  token: null,
  roles: null,
  asks: false,
};

const objects: ProposedObject[] = ROLES.map((name) => ({
  kind: 'Role',
  metadata: { name },
  spec: { rules: [{ resources: ['workflows'], resourceNames: [], verbs: ['update'] }] },
}));

/** A new waiting proposal of both roles, neither there: a role an earlier order wrote is removed. */
const proposed = async (applyAt: 'approval' | 'run-end') => {
  await run(Effect.flatMap(RoleDoor, (door) => Effect.forEach(ROLES, (name) => door.roles.remove(FACTORY, name, 'user'))));
  return (await run(proposeProgram(PROPOSER, FACTORY, { objects, applyAt }, PLACE))).metadata.name;
};

/** The revision the role `name` is at, or undefined where there is none. */
const roleRevision = async (name: string) => {
  const read = await run(Effect.result(roleGet(FACTORY, name)));
  if (read._tag === 'Success') return Number(read.success.metadata.resourceVersion);
  if (read.failure._tag === 'Missing') return undefined;
  throw read.failure;
};

/** The words of a refusal's kind, or of anything else an actor ended with. */
const kindOf = (error: unknown) => (typeof error === 'object' && error !== null && '_tag' in error ? String(error._tag) : String(error));

type Applied = { readonly applyAt: 'approval' | 'run-end'; readonly program: (name: string) => Effect.Effect<unknown, unknown, any> };

/** The tick's pass on the proposal, its run judged succeeded: what `proposalsPass` runs for each approved proposal. */
const PASS: Applied = {
  applyAt: 'run-end',
  program: (name) => applyProgram(FACTORY, name, PLACE, () => Effect.succeed('succeeded')),
};

/** The person's approval from another request. */
const APPROVAL: Applied = { applyAt: 'approval', program: (name) => approveProgram(PERSON, FACTORY, name, PLACE) };

/** Each budget's time in ms: the four fit in the runner's 120 s, and a search cut short fails. */
const LIMITS = { ms: 25_000 };

/**
 * `applier` against the person's decline, searched. Either may lose to the other, refused `Conflict`, or `Forbidden` for an approval of
 * what waits no more; any other refusal is the world's own fault, and is named.
 */
const explored = (applier: Applied) =>
  exploreEffects(async ({ through, budgeted }) => {
    const name = await proposed(applier.applyAt);
    if (applier.applyAt === 'run-end') await run(approveProgram(PERSON, FACTORY, name, PLACE));
    const actor = (program: Effect.Effect<unknown, unknown, any>) => () =>
      Effect.runPromise(
        budgeted(
          whole(
            program.pipe(
              Effect.updateService(ProposalDoor, (door) => through('proposals', door)),
              Effect.updateService(RoleDoor, (door) => through('roles', door)),
            ),
          ),
        ),
      );
    return {
      actors: { applier: actor(applier.program(name)), person: actor(declineProgram(PERSON, FACTORY, name)) },
      invariant: async (ended) => {
        for (const who of ['applier', 'person'] as const) {
          const { ok, error } = ended(who);
          if (!ok && !['Conflict', 'Forbidden'].includes(kindOf(error))) return `${who} failed: ${kindOf(error)}`;
        }
        if (!ended('person').ok) return null;
        const declinedAt = Number((ended('person').value as Proposal).metadata.resourceVersion);
        const { phase } = (await run(proposalGet(FACTORY, name))).status;
        const after: string[] = [];
        for (const role of ROLES) if (((await roleRevision(role)) ?? 0) > declinedAt) after.push(role);
        if (phase !== 'declined') return `the person declined it, and it is ${phase}`;
        return after.length > 0 ? `declined, and then written: ${after.map((role) => `Role ${role}`).join(', ')}` : null;
      },
    };
  }, LIMITS);

describe('a proposal the person declined stays declined, and none of its objects is written once it is', () => {
  beforeAll(async () => {
    fs.mkdirSync(path.join(ROOT, 'factories'), { recursive: true });
    plantFactory(ROOT, FACTORY, JSON.stringify({ volumes: [{ path: scratch('wf-proposal-declined-repo-'), readOnly: false }] }));
    await run(
      Effect.flatMap(RunDoor, (door) =>
        door.runs.create({
          id: RUN,
          workspace: ROOT,
          brief: 'Propose two roles.',
          createdAt: '2026-11-01T08:00:00.000Z',
          workflowDir: path.join(ROOT, 'no-such-workflow'),
          place: { kind: 'folder' },
          workflow: [{ name: 'design', after: [], body: 'Design it.' }],
          steps: {},
          factory: FACTORY,
        } as never),
      ),
    );
    await run(PASS.program(await proposed('approval')));
    await run(APPROVAL.program(await proposed('approval')));
  });
  test('while the pass applies it', () => explored(PASS));
  test('while an approval applies it', () => explored(APPROVAL));
});
