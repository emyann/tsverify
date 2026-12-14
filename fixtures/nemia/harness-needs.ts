// Nemia's harness needs (packages/agent-orchestrator/contracts/harness-needs.contract.ts, packages/agent-orchestrator/src/needs/harness.ts
// and packages/agent-orchestrator/src/release/carry.ts, emyann/nemia main at 5e936db01367f5a95939f28de512960adcdd470e), made
// self-contained: the whole contract word for word ('@emyann/tsverify' read as '../../src/contract.ts'), and the three functions of it
// this pins, `harnessesOfRun`, `runsHoldingRemoval` and `upgradeCarries`. `harnessVersionWord`'s spec is kept with the contract; its
// function is not one of the three and is left out. Every `eachOnce` reads `noneTwice`'s prefix `.slice(0, i).includes`. 0.9.2 proves
// every law; 0.10.1 leaves every law of `harnessesOfRun` and `runsHoldingRemoval`, and `upgradeCarries`' `eachOnce`, bounded.
// `test/nemia.test.ts` pins every verdict.
import { type Implementation, spec } from '../../src/contract.ts';

/** A step of a run's frozen workflow, as far as its harness goes: the harness it names, and whether it runs a session at all. */
export type StepHarness = { readonly harness: string | undefined; readonly runsSession: boolean };

/** The harness `step` runs on: the one it names, else `defaultHarness`. */
const harnessOfStep = (step: StepHarness, defaultHarness: string) => step.harness ?? defaultHarness;

/** Whether `list` holds no name twice. */
const noneTwice = (list: readonly string[]) => list.every((name, i) => !list.slice(0, i).includes(name));

const harnessesOfRunSpec = spec<(steps: readonly StepHarness[], defaultHarness: string, withNeeds: readonly string[]) => readonly string[]>(
  {
    ensures: {
      aSessionStepsHarnessIsNeeded: {
        description: 'Each step that runs a session needs the harness it runs on, where that harness declares needs',
        condition: ({ input: [steps, defaultHarness, withNeeds], output }) =>
          steps.every(
            (s) =>
              !s.runsSession || !withNeeds.includes(harnessOfStep(s, defaultHarness)) || output.includes(harnessOfStep(s, defaultHarness)),
          ),
      },
      onlyAHarnessASessionRunsOn: {
        description: 'A harness is needed only where a step of the run runs a session on it: a script or a gate needs none',
        condition: ({ input: [steps, defaultHarness], output }) =>
          output.every((h) => steps.some((s) => s.runsSession && harnessOfStep(s, defaultHarness) === h)),
      },
      onlyAHarnessThatDeclaresNeeds: {
        description: 'A harness whose adapter declares no needs (a command, a remote agent) is never one',
        condition: ({ input: [, , withNeeds], output }) => output.every((h) => withNeeds.includes(h)),
      },
      eachOnce: {
        description: 'A harness two steps run on is needed once',
        condition: ({ output }) => noneTwice(output),
      },
    },
  },
);

/** `harnessesOfRun`'s type, which src/needs/harness.ts takes. */
export type HarnessesOfRun = Implementation<typeof harnessesOfRunSpec>;

/** An unfinished run, as far as a removal goes: its id and the names of the needs it has (its workflow's, its place's, its harnesses'). */
export type RunNeeding = { readonly run: string; readonly needs: readonly string[] };

const runsHoldingRemovalSpec = spec<(need: string, unfinished: readonly RunNeeding[]) => readonly string[]>({
  ensures: {
    aRunThatNeedsItHolds: {
      description: 'Every unfinished run that needs what a fix would take away holds the fix, and is named',
      condition: ({ input: [need, unfinished], output }) => unfinished.every((r) => !r.needs.includes(need) || output.includes(r.run)),
    },
    onlyARunThatNeedsItHolds: {
      description: 'A run that does not need it holds nothing: each run named needs it',
      condition: ({ input: [need, unfinished], output }) =>
        output.every((id) => unfinished.some((r) => r.run === id && r.needs.includes(need))),
    },
    eachOnce: {
      description: 'A run is named once',
      condition: ({ output }) => noneTwice(output),
    },
  },
});

/** `runsHoldingRemoval`'s type, which src/needs/harness.ts takes. */
export type RunsHoldingRemoval = Implementation<typeof runsHoldingRemovalSpec>;

/** What the readiness read says of a harness's version against its pin. */
export type HarnessVersionWord = 'tested' | 'untested' | 'unread';

const harnessVersionWordSpec = spec<(found: string | undefined, pin: string) => HarnessVersionWord>({
  ensures: {
    thePinIsTested: {
      description: 'A harness that answers the version this release was tested with is tested',
      condition: ({ input: [found, pin], output }) => found !== pin || output === 'tested',
    },
    anyOtherVersionIsUntested: {
      description: 'A harness that answers any other version is untested: it still runs, and the read says so',
      condition: ({ input: [found, pin], output }) => found === undefined || found === pin || output === 'untested',
    },
    noAnswerIsUnread: {
      description: 'A harness whose version could not be read is neither tested nor untested',
      condition: ({ input: [found], output }) => found !== undefined || output === 'unread',
    },
  },
});

/** `harnessVersionWord`'s type, which src/needs/harness.ts takes. */
export type HarnessVersionWordOf = Implementation<typeof harnessVersionWordSpec>;

/** What an upgrade reads before it switches: the harnesses the tools folder holds activated, and those the running release carries. */
export type HarnessesHeld = { readonly activated: readonly string[]; readonly bundled: readonly string[] };

const upgradeCarriesSpec = spec<(held: HarnessesHeld, pinned: readonly string[]) => readonly string[]>({
  ensures: {
    anActivatedHarnessMoves: {
      description: 'Each harness activated in the tools folder is installed at the new release’s pin, where that release pins it',
      condition: ({ input: [held, pinned], output }) => held.activated.every((h) => !pinned.includes(h) || output.includes(h)),
    },
    aBundledHarnessIsKept: {
      description: 'A harness the running release carries in its own tree is activated at the new pin, so nothing that ran stops',
      condition: ({ input: [held, pinned], output }) => held.bundled.every((h) => !pinned.includes(h) || output.includes(h)),
    },
    nothingThePersonNeverHad: {
      description: 'An upgrade installs no harness that was neither activated nor carried by the running release',
      condition: ({ input: [held], output }) => output.every((h) => held.activated.includes(h) || held.bundled.includes(h)),
    },
    onlyAPinnedHarness: {
      description: 'An upgrade installs only a harness the new release pins',
      condition: ({ input: [, pinned], output }) => output.every((h) => pinned.includes(h)),
    },
    eachOnce: {
      description: 'A harness both activated and carried is installed once',
      condition: ({ output }) => noneTwice(output),
    },
  },
});

/** `upgradeCarries`' type, which src/release/carry.ts takes. */
export type UpgradeCarries = Implementation<typeof upgradeCarriesSpec>;


/**
 * The harnesses a run needs, from its frozen steps (`StepHarness`): each that a step running a session runs on — the one it names, else
 * `defaultHarness` — among `withNeeds`, the harnesses whose adapters declare needs, in `withNeeds`' order and each once.
 * @param steps The run's frozen steps, each with whether it runs a session and the harness it names.
 * @param defaultHarness The harness a step that names none runs on.
 * @param withNeeds The harnesses whose adapters declare needs, in their order.
 */
export const harnessesOfRun: HarnessesOfRun = (steps, defaultHarness, withNeeds) => {
  const out: string[] = [];
  for (const h of withNeeds) if (!out.includes(h) && steps.some((s) => s.runsSession && (s.harness ?? defaultHarness) === h)) out.push(h);
  return out;
};

/**
 * The unfinished runs whose needs name `need`, each once in the order given: what a fix that takes `need` away waits on.
 * @param need The name of the need the fix takes away.
 * @param unfinished The unfinished runs, each with the needs it names.
 */
export const runsHoldingRemoval: RunsHoldingRemoval = (need, unfinished) => {
  const out: string[] = [];
  for (const r of unfinished) if (r.needs.includes(need) && !out.includes(r.run)) out.push(r.run);
  return out;
};

/**
 * The harnesses `held` names, activated or bundled, that the new release pins (`pinned`), each once, in the order `pinned` gives.
 * @param held The harnesses the store holds, activated and bundled.
 * @param pinned The names of the harnesses the new release pins, in their order.
 */
export const upgradeCarries: UpgradeCarries = (held, pinned) => [
  ...new Set(pinned.filter((harness) => held.activated.includes(harness) || held.bundled.includes(harness))),
];
