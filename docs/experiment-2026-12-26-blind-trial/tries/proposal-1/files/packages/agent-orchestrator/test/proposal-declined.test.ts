/**
 * A proposal the person declined stays declined, and none of its objects is written once it is: held in the orders the real programs'
 * steps can take, by tsverify's `exploreEffects` (a search, never a proof). The person declines (`declineProgram`) while the api approves
 * the proposal and applies it at once (`approveProgram`), and while the tick's pass applies one approved for its run's end
 * (`proposalsPass`): both are fibers of the daemon's one process. Each order has a store of its own, its doors the rooted ones, so a
 * fiber gives way where production's does and nowhere a stand-in made up. `BUDGETS` are the operations a fiber runs before it gives way,
 * Effect's own 2,048 first: a finding there needs no yield moved.
 */
import { test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Effect } from 'effect';
import { exploreEffects, type EffectStage } from '@emyann/tsverify/lifecycle/effect';
import { scratch } from 'test-kit/scratch';
import type { AgentSpec, ProposedObject } from 'objects';
import { testPlace } from '../place/memory/index.ts';
import { plantFactory, writeFactoryLevel } from '../testing.ts';
import { givenPlace } from './placed.ts';
import { proposalHeld } from './proposal-walks.ts';
import { AgentDoor, type AgentDoorShape } from '../src/agents/agent-door.store.ts';
import { approveProgram, declineProgram } from '../src/approval/approve.verb.ts';
import { proposalsPass } from '../src/apply/pass.verb.ts';
import { PERSON } from '../src/caller/caller.ts';
import { ProposalDoor, type ProposalDoorShape } from '../src/proposal/proposal.store.ts';
import { currentOf } from '../src/propose/current.verb.ts';
import { proposeProgram } from '../src/propose/propose.verb.ts';

const BUDGETS = [2048, 1024, 512, 256, 64, 16, 4];
const FACTORY = 'acme';
const AGENTS = ['designer', 'implementer'];
const PROPOSED = 'Proposed words.';

/** A store of its own holding the factory, made from a template, its tree the two agents the proposal changes. */
function storeMade() {
  const home = scratch('wf-declined-');
  plantFactory(
    home,
    FACTORY,
    JSON.stringify({ volumes: [{ path: home, readOnly: false }], template: { source: '/t/team', version: '0.1.0', params: {} } }),
  );
  const tree = path.join(home, 'factories', FACTORY, 'tree');
  const agents = path.join(tree, 'workflows', 'agents');
  fs.mkdirSync(agents, { recursive: true });
  fs.writeFileSync(path.join(tree, 'factory.json'), JSON.stringify({ workflows: [], hires: {} }));
  for (const name of AGENTS) fs.writeFileSync(path.join(agents, `${name}.md`), '---\nrole: Architect\n---\nThe words before.\n');
  writeFactoryLevel(home, FACTORY, { level: 'manual', since: '2026-11-01T00:00:00.000Z' });
  return { home, words: (name: string) => fs.readFileSync(path.join(agents, `${name}.md`), 'utf8') };
}

/** What happened in one order, as the doors saw it: the decline once it is kept, each object's write as it begins. */
type Seen = string[];

/** The Proposal door, noting in `seen` a decline once its write is kept. */
const declinesSeen = (door: ProposalDoorShape, seen: Seen) =>
  ({
    proposals: {
      ...door.proposals,
      write: (proposal) =>
        Effect.tap(door.proposals.write(proposal), (kept) =>
          Effect.sync(() => void (kept.status.phase === 'declined' && seen.push('declined'))),
        ),
    },
  }) satisfies ProposalDoorShape;

/** The Agent door, noting in `seen` each write of an agent as it begins. */
const writesSeen = (door: AgentDoorShape, seen: Seen) =>
  ({
    ...door,
    agents: {
      ...door.agents,
      write: (...args) =>
        Effect.suspend(() => {
          seen.push(`${args[0]} written`);
          return door.agents.write(...args);
        }),
    },
  }) satisfies AgentDoorShape;

/** How an order left things: what the doors saw, the proposal's phase, and the agents whose files hold the proposed words. */
type Left = { readonly seen: Seen; readonly phase: string; readonly changed: readonly string[] };

/** The sentence's first half turned round: a proposal declined and no longer so, in words, or null. */
const moved = ({ seen, phase }: Left) =>
  seen.includes('declined') && phase !== 'declined' ? `the proposal was declined and is now ${phase} (${seen.join(', ')})` : null;

/** The sentence's second half turned round: an object whose write began once the decline was kept, in words, or null. */
const writtenAfter = ({ seen, phase, changed }: Left) => {
  const after = seen.includes('declined') ? seen.slice(seen.indexOf('declined') + 1) : [];
  return after.length === 0
    ? null
    : `the proposal is ${phase}, and after it was declined: ${after.join(', ')}; the files now hold the proposed words of: ${changed.join(', ') || 'none'}`;
};

/** The world of one order: the proposal of both agents, `applyAt`, declined while `applying` acts on it, `broken` asked at its end. */
const world = async (
  { through, budgeted }: EffectStage,
  applyAt: 'approval' | 'run-end',
  applying: (name: string, home: string) => Effect.Effect<unknown, unknown, any>,
  broken: (left: Left) => string | null,
) => {
  const { home, words } = storeMade();
  const place = { home };
  const layer = testPlace().layer;
  const given = givenPlace(layer, { ...process.env, WF_ROOT: home });
  const run = <A, E>(program: Effect.Effect<A, E, any>) => Effect.runPromise(given(program) as Effect.Effect<A, E>);

  const objects: ProposedObject[] = [];
  for (const name of AGENTS) {
    const now = await run(currentOf(place, FACTORY, 'Agent', name));
    const spec = { ...(now.spec as AgentSpec), instructions: PROPOSED };
    objects.push({ kind: 'Agent', metadata: { name, resourceVersion: now.version ?? undefined }, spec });
  }
  const caller = {
    kind: 'agent',
    agent: 'implementer',
    factory: FACTORY,
    run: applyAt === 'run-end' ? 'a-run' : null,
    step: null,
  } as const;
  const made = await run(proposeProgram(caller, FACTORY, { objects, applyAt }, place));
  const name = made.metadata.name;
  if (applyAt === 'run-end')
    await run(
      Effect.flatMap(ProposalDoor, (door) =>
        door.proposals.write({
          ...made,
          status: { ...made.status, phase: 'approved', approvedBy: { by: 'person', at: '2026-11-02T00:00:00.000Z' } },
        }),
      ),
    );

  const seen: Seen = [];
  const actor = (program: Effect.Effect<unknown, unknown, any>) => () =>
    Effect.runPromise(
      budgeted(
        given(
          program.pipe(
            Effect.updateService(ProposalDoor, (door) => through('proposalDoor', declinesSeen(door, seen))),
            Effect.updateService(AgentDoor, (door) => through('agentDoor', writesSeen(door, seen))),
          ),
        ) as Effect.Effect<unknown, unknown>,
      ),
    );
  const applier = actor(applying(name, home));
  const person = actor(declineProgram(PERSON, FACTORY, name));
  return {
    actors: { applier, person },
    invariant: async () =>
      broken({
        seen,
        phase: (await proposalHeld(home, FACTORY, name)).status.phase,
        changed: AGENTS.filter((agent) => words(agent).includes(PROPOSED)),
      }),
  };
};

const approving = (name: string, home: string) => approveProgram(PERSON, FACTORY, name, { home });
const passing = (_name: string, home: string) => proposalsPass({ home }, () => 'succeeded');

const SEARCHED = { budgets: BUDGETS };

test('a proposal declined while the person approves it stays declined', async () => {
  await exploreEffects((stage) => world(stage, 'approval', approving, moved), SEARCHED);
});

test("a proposal declined while the tick's pass applies it stays declined", async () => {
  await exploreEffects((stage) => world(stage, 'run-end', passing, moved), SEARCHED);
});

test('none of the objects of a proposal is written once it is declined, while the person approves it', async () => {
  await exploreEffects((stage) => world(stage, 'approval', approving, writtenAfter), SEARCHED);
});

test("none of the objects of a proposal is written once it is declined, while the tick's pass applies it", async () => {
  await exploreEffects((stage) => world(stage, 'run-end', passing, writtenAfter), SEARCHED);
});
