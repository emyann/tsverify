// Nemia's wiring (packages/agent-orchestrator/contracts/wiring.contract.ts and packages/agent-orchestrator/src/factory/wiring/wiring.ts,
// emyann/nemia main at 5e936db01367f5a95939f28de512960adcdd470e), made self-contained: `rewired` and the declared `reposRewired` and
// `triggersRewired` it calls, their specs whole and word for word, '@emyann/tsverify' read as '../../src/contract.ts'. Also word for word:
// `WiringChange`; `accepted`, `triggerAccepted`, `workflowAccepted`, `triggerHeld` and `targets` (contracts/laws.ts); the contract's
// `assume`s that these reach (`repoCount`, `hiring`, `triggering`, `named`, `hireAdded`, `entryAdded`, `entryRemoved`) with the bodies of
// what they assume, `withName`, `hiresInto`, `triggersOn`, `withHire`, `withEntry`, `withoutEntry` (src/factory/wiring/dictionaries.ts)
// and `reposNamed` with its `folderName` (src/factory/factory.ts); and `Factory` with every type it names (src/factory/factory.ts,
// `SettingsAsRead` of src/harness-settings/harness-settings.ts, `RevisionsPolicy` of packages/objects/src/words.ts). The refusals'
// `assume`s (`hireNamed`, `workflowNamed`, `words`) and the refusal specs are not reached by `rewired` and are left out. 0.9.2 proves every
// law; 0.10.1 leaves `fireLeaves` unknown. `test/nemia.test.ts` pins every verdict.
import { assume, type Implementation, spec } from '../../src/contract.ts';

/** What a factory says of whether its runs take what is merged while they run. */
export const REVISIONS_POLICIES = ['follow', 'pinned'] as const;

/** One of `REVISIONS_POLICIES`. */
export type RevisionsPolicy = (typeof REVISIONS_POLICIES)[number];

/** A factory's harness settings as its file holds them, unjudged: the file reads whatever a person wrote, and a start judges it. */
export type SettingsAsRead = Readonly<Record<string, unknown>>;

/**
 * The agents a factory hires, by the step each fills: `<workflow>/<step>` — the workflow by its folder's name — to the agent's name, one
 * agent a step.
 */
export type Hires = Readonly<Record<string, string>>;

/**
 * Where a factory's file says its instruction is kept: a file in the factory's first folder, by its path relative to it, or the store.
 */
export type InstructionAt = { path: string } | { store: true };

/**
 * A schedule of a workflow a factory has attached: when the daemon starts a run of it, a cron expression of five or six fields (`cron`),
 * read in the IANA zone `tz`, the machine's when none; what the run is asked (`brief`); and when the schedule was written (`since`),
 * before which no fire counts. Its run works on the repository the factory's wiring names for the workflow (`wiredRepo`). `repo` is
 * retired: an old schedule's is read and ignored, and kept where a write sends it back as it is (`scheduleRepoRefusal`).
 */
export type Schedule = { cron: string; brief: string; repo?: string; tz?: string; since: string };

/**
 * A factory's card trigger, as its file or its template's rendered wiring holds it under `triggers`, by its name: a label selector in
 * Kubernetes' spelling over a card's labels, the workflow a card naming none is queued on, and when it was set (empty for a template's).
 */
export type CardTrigger = { selector: string; target: { kind: 'Workflow'; name: string }; since: string };

/**
 * A program of a factory's template (`programs/<name>/program.yaml`): the command the daemon keeps running for the factory, and the
 * conditions it writes (`nemia condition`), by name.
 */
export type Program = { readonly run: string; readonly writes: readonly string[] };

/**
 * A factory as its file says it: its name, the file's minus `.json`, its volumes, the folders and repositories it reaches, each read-only
 * or writable, none or several (`Volume`): its writable ones are the git repositories it works on (`workedOn`), in the order filed. The
 * workflows attached to it, each by its folder's name, its hires and its schedules, by workflow; none of each when the file names none.
 * `instruction`: where its instruction is kept, when the file says (`instructionAt`). `revisions`: whether its runs follow merged
 * revisions, when it says (`revisionsOf`). `template` and `tree`: the template it was made from, and the folder it runs from, its
 * workflows, agents, skills, wiring and instruction, when it was made from one.
 * `harnessSettings`: the settings of a harness every session of its runs' steps on it is given, when it names any (`HarnessSettings`), as
 * the file holds them: judged at a start and at the door's write, not on read. `costLines`: the cost line it sets for each workflow it
 * offers, in dollars, by the workflow's folder name (`nemia edit factories/<factory>`), when it sets any: frozen on a run of
 * that workflow at
 * its start (`Run.costLine`), said at a gate whose caps pass it, and holding auto back there; it cuts nothing. `workflowRepos`: the
 * repository each workflow it attaches
 * works on, by the workflow's folder name to the repository's folder name (`nemia edit factories/<factory>`,
 * `workflowRepo`), when it names any; kept, as an attach writes it, in its own file, or in its tree's wiring (`factory.json`) where it is
 * made from a template, so an upgrade keeps it; never in the template, which knows no person's folders. `generation`: the count of
 * changes to its spec, Kubernetes' `metadata.generation`, counted by the door's writes (`generationWritten`, `door/generation.ts`), when
 * its file holds one; a file written before the counter reads as 1 (`generationOf`). `labelValues`: the values each label key it names
 * takes on its cards and runs, when it names any — its file's, or its tree's wiring's where it is made from a template, which renders
 * them from its manifest's `spec.labelValues`: a write that gives such a key another value is refused (`labelValuesJudged`).
 * `requiredLabels`: the label keys every card of it carries, kept as `labelValues` is, rendered from its manifest's
 * `spec.requiredLabels`; a card that lacks one is filed all the same and answers it (`labelsMissing`). `programs`: the programs its
 * template declares (`programs/<name>/program.yaml`), by name, read from its tree's wiring, which the daemon keeps running for it
 * (`programController`).
 * `radius`: the globs of the files a branch changes that its team wants shown at decide (`agentFacing`, `checkAffecting`, `lessons`),
 * kept as `labelValues` is, rendered from its manifest's `spec.radius`; none flags nothing. `firstWorkflow`: the workflow a first
 * card on it runs in, from its manifest's `spec.firstWorkflow`.
 */
export type Factory = {
  name: string;
  volumes: readonly Volume[];
  workflows: readonly string[];
  hires: Hires;
  schedules: Readonly<Record<string, Schedule>>;
  instruction?: InstructionAt;
  revisions?: RevisionsPolicy;
  template?: FactoryTemplate;
  settings?: Readonly<Record<string, string | number | boolean>>;
  tree?: string;
  harnessSettings?: SettingsAsRead;
  costLines?: Readonly<Record<string, number>>;
  workflowRepos?: Readonly<Record<string, string>>;
  triggers?: Readonly<Record<string, CardTrigger>>;
  labelValues?: Readonly<Record<string, readonly string[]>>;
  requiredLabels?: readonly string[];
  programs?: Readonly<Record<string, Program>>;
  radius?: { readonly agentFacing: readonly string[]; readonly checkAffecting: readonly string[]; readonly lessons: readonly string[] };
  firstWorkflow?: string;
  generation?: number;
};

/**
 * A folder or repository of the person's machine a factory reaches, as a container is given a volume (`docker run -v <path>:ro|:rw`): its
 * absolute path, and whether steps only read it. Marked always, as the runtime's `Mount` is: a volume left unmarked would be writable
 * without anyone having said so. A writable one is a git repository the factory works on (`workedOn`): a run works in it, and mounts the
 * factory's other writable ones read-only (`factoryMounts`); a read-only one is mounted for every local step of its runs
 * (`volumeMounts`). It is the factory's own, kept in its file, never in a template. `name`: the name it is served and linked under,
 * stored at `nemia apply -f volume.yaml -n <factory>`, and given on read to one an older file stores none of (`volumesNamed`,
 * `volume/volume.ts`).
 * `origin`: the git URL it was given by, its folder `clones/<host>/<path>` in the store (`cloneTarget`), which the daemon clones again
 * when the folder is gone (`clonesOnce`).
 */
export type Volume = { path: string; readOnly: boolean; name?: string; origin?: string } & VolumeSwitches;

/**
 * What a volume gives the factory's sessions, which start in its home where it has one: `claudeMd`, whether its memory files load
 * (absent is off), and `skills`, whether the skills its harness lists of it are offered (absent is on), and `dependencySkills`, the
 * paths from the volume's folder, `*` within one name, under which its dependencies ship skills (absent or empty declares none). A
 * person's settings, kept on the
 * volume in the factory's own file, which no proposal changes; stored only where given.
 */
export type VolumeSwitches = { claudeMd?: boolean; skills?: boolean; dependencySkills?: readonly string[] };

/**
 * The template a factory was made from (`nemia factory add --template`): its folder and its version then.
 */
export type FactoryTemplate = { source: string; version: string };

/**
 * The folder name of the repository `repo`, as the wiring names it: the last segment of its path, a trailing separator aside. A factory's
 * file holds each volume as `path.resolve` spelled it (`volumesGiven`), so this reads the string alone, as `path.basename` would.
 * @param repo The repository's path.
 */
export const folderName = (repo: string) => {
  const trimmed = repo.endsWith('/') && repo.length > 1 ? repo.slice(0, -1) : repo;
  return trimmed.slice(trimmed.lastIndexOf('/') + 1);
};

/**
 * How many of `factory`'s repositories, its writable volumes as its file holds them (each named once, as `path.resolve` spelled it), have
 * the folder name `name`: one where the wiring can name it.
 * @param factory The factory, by its volumes.
 * @param name The folder name asked for.
 */
export const reposNamed = (factory: Pick<Factory, 'volumes'>, name: string) =>
  factory.volumes.filter((v) => !v.readOnly && folderName(v.path) === name).length;

/**
 * `names` with `name`, sorted, each named once.
 * @param names The names held.
 * @param name The name added.
 */
export const withName = (names: readonly string[], name: string) => [...new Set([...names, name])].sort();

/**
 * Whether `hires` hire into a step of the workflow `workflow`: a hire's key is `<workflow>/<step>`.
 * @param hires The factory's hires: each agent by its step, `<workflow>/<step>`.
 * @param workflow The workflow's name.
 */
export const hiresInto = (hires: Readonly<Record<string, string>>, workflow: string) =>
  Object.keys(hires).some((step) => step.startsWith(`${workflow}/`));

/**
 * The names of the card triggers of `triggers` that target the workflow `workflow`, in the order held; none where it holds none.
 * @param triggers The factory's own card triggers, each by its name, or undefined where it holds none.
 * @param workflow The workflow's name.
 */
export const triggersOn = (
  triggers: Readonly<Record<string, { readonly target: { readonly name: string } }>> | undefined,
  workflow: string,
) => Object.entries(triggers ?? {}).flatMap(([name, t]) => (t.target.name === workflow ? [name] : []));

/**
 * `hires` with `agent` hired into `step`, an earlier hire there replaced.
 * @param hires The factory's hires: each agent by its step, `<workflow>/<step>`.
 * @param step The step hired into, `<workflow>/<step>`.
 * @param agent The agent's name.
 */
export const withHire = (hires: Readonly<Record<string, string>>, step: string, agent: string) => ({
  ...hires,
  [step]: agent,
});

/**
 * `dict` with `value` at `key`, an earlier one there replaced.
 * @param dict The dictionary.
 * @param key The key written.
 * @param value The value put at it.
 */
export const withEntry = <V>(dict: Readonly<Record<string, V>>, key: string, value: V) => ({ ...dict, [key]: value });

/**
 * `dict` with no entry at `key`.
 * @param dict The dictionary.
 * @param key The key removed.
 */
export const withoutEntry = <V>(dict: Readonly<Record<string, V>>, key: string) => {
  const { [key]: _gone, ...rest } = dict;
  return rest;
};

/**
 * A change of a factory's wiring, by its verb: a workflow attached or detached, an agent hired into a step `<workflow>/<step>` or fired
 * from it, a workflow's schedule written or taken back, a card trigger written or taken back by its name.
 */
export type WiringChange =
  | { readonly verb: 'attach'; readonly workflow: string; readonly repo?: string }
  | { readonly verb: 'detach'; readonly workflow: string }
  | { readonly verb: 'hire'; readonly step: string; readonly agent: string }
  | { readonly verb: 'fire'; readonly step: string }
  | { readonly verb: 'schedule'; readonly workflow: string; readonly schedule: Schedule }
  | { readonly verb: 'unschedule'; readonly workflow: string }
  | { readonly verb: 'trigger'; readonly name: string; readonly trigger: CardTrigger }
  | { readonly verb: 'untrigger'; readonly name: string };


/**
 * Whether a factory takes a change of its wiring, its names aside, as `wiringRefusal` judges it: a hire or a schedule only into a workflow
 * it offers, a detach only of one it offers and no longer hires into, schedules nor sets a cost line for, a fire only of a step it hires
 * into, an unschedule only of a workflow it schedules, an attach that names a repository only by a folder name one of its repositories
 * alone has; a trigger only to a workflow it offers and under a name no schedule of it holds, a detach only of a workflow no trigger
 * targets, an untrigger only of a trigger it holds. Composed of `triggerAccepted` and `workflowAccepted`, which `wiringRefusal`'s laws
 * of a trigger (`takesWhatItCanOfATrigger`) and of a workflow (`takesWhatItCanOfAWorkflow`) state, as its parts' laws do.
 */
export const accepted = (
  factory: Pick<Factory, 'volumes' | 'workflows' | 'hires' | 'schedules' | 'costLines' | 'triggers'>,
  change: WiringChange,
) => {
  if (change.verb === 'hire') return factory.workflows.includes(change.step.slice(0, change.step.indexOf('/')));
  if (change.verb === 'fire') return Object.hasOwn(factory.hires, change.step);
  if (change.verb === 'trigger' || change.verb === 'untrigger') return triggerAccepted(factory, change);
  return workflowAccepted(factory, change);
};

/**
 * `accepted` of a trigger or an untrigger: a trigger only to a workflow offered and under a name no schedule holds, an untrigger only of
 * a trigger held.
 */
export const triggerAccepted = (
  factory: Pick<Factory, 'workflows' | 'schedules' | 'triggers'>,
  change: Extract<WiringChange, { readonly verb: 'trigger' | 'untrigger' }>,
) =>
  change.verb === 'trigger'
    ? factory.workflows.includes(change.trigger.target.name) && !Object.hasOwn(factory.schedules, change.name)
    : triggerHeld(factory, change.name);

/** `accepted` of an attach, a detach, a schedule or an unschedule, as `accepted` says of each. */
export const workflowAccepted = (
  factory: Pick<Factory, 'volumes' | 'workflows' | 'hires' | 'schedules' | 'costLines' | 'triggers'>,
  change: Extract<WiringChange, { readonly verb: 'attach' | 'detach' | 'schedule' | 'unschedule' }>,
) => {
  if (change.verb === 'schedule') return factory.workflows.includes(change.workflow);
  if (change.verb === 'detach')
    return (
      factory.workflows.includes(change.workflow) &&
      !hiresInto(factory.hires, change.workflow) &&
      !Object.hasOwn(factory.schedules, change.workflow) &&
      !(factory.costLines !== undefined && Object.hasOwn(factory.costLines, change.workflow)) &&
      !targets(factory, change.workflow)
    );
  if (change.verb === 'unschedule') return Object.hasOwn(factory.schedules, change.workflow);
  return change.repo === undefined || reposNamed(factory, change.repo) === 1;
};

/** Whether a factory holds a trigger of its own by `name`. */
export const triggerHeld = (factory: Pick<Factory, 'triggers'>, name: string) =>
  factory.triggers !== undefined && Object.hasOwn(factory.triggers, name);

/** Whether a trigger of the factory targets `workflow`: one of its triggers is on it (`triggersOn`). */
export const targets = (factory: Pick<Factory, 'triggers'>, workflow: string) => triggersOn(factory.triggers, workflow).length !== 0;

/**
 * How many of a factory's repositories have a folder name: the domain's word for a repository the wiring names, read the same by the laws
 * and the code; what a folder name is (the last segment of a resolved path) is its tests'.
 */
export const repoCount = assume(reposNamed, { pure: true });

/** Whether hires hire into a workflow's steps: the domain's word, read the same by the laws and the code. */
export const hiring = assume(hiresInto, { pure: true });

/** The triggers of a factory on a workflow: the domain's word, read the same by the laws and the code. */
export const triggering = assume(triggersOn, { pure: true });

/** Names given one more hold it, and each they held. */
export const named = assume(withName, {
  pure: true,
  ensures: {
    holdsIt: ({ input: [, name], output }) => output.includes(name),
    keepsEach: ({ input: [names], output }) => names.every((n) => output.includes(n)),
  },
});
/** Hires given a hire hold it, and no step besides those they held. */
export const hireAdded = assume(withHire, {
  pure: true,
  ensures: {
    holdsIt: ({ input: [, step, agent], output }) => output[step] === agent,
    noOtherKey: ({ input: [hires, step], output }) => Object.keys(output).every((k) => k === step || Object.hasOwn(hires, k)),
  },
});
/** A dictionary given an entry holds one at its key, and no key besides those it held. */
export const entryAdded = assume(withEntry, {
  pure: true,
  ensures: {
    holdsIt: ({ input: [, key], output }) => Object.hasOwn(output, key),
    noOtherKey: ({ input: [dict, key], output }) => Object.keys(output).every((k) => k === key || Object.hasOwn(dict, k)),
  },
});
/** A dictionary relieved of an entry holds none at that key, and no key it did not hold. */
export const entryRemoved = assume(withoutEntry, {
  pure: true,
  ensures: {
    holdsNone: ({ input: [, key], output }) => !Object.hasOwn(output, key),
    noOtherKey: ({ input: [dict], output }) => Object.keys(output).every((k) => Object.hasOwn(dict, k)),
  },
});

const rewiredSpec = spec<(factory: Factory, change: WiringChange) => Factory>({
  /**
   * Its callers rewire only by a change `wiringRefusal` accepts (`accepted`). That the factory after it still keeps the invariant is
   * the model's to refuse otherwise: the Factory door decodes every factory it writes through `Factory` (`factoryChecked`).
   */
  requires: ({ input: [factory, change] }) => accepted(factory, change),
  /**
   * A wiring change copies the factory's instruction, revisions, template, tree, settings, harness settings, cost lines,
   * label values, required labels and programs as they were, by a spread, and the verifier reads no optional field through
   * one (tsverify's `docs/reads.md`: "a field read through a spread, where the spread value may lack it"), so no law can say
   * they are kept: left to the code, which names none of them, until the verifier reads one. Its volumes, which a factory
   * always has, none or several, are a law (`keepsVolumes`). That a factory's harness settings survive a wiring change is
   * held by the tests of its verbs (`test/factory-start.test.ts`, its setting checkpoints). Its generation is carried the
   * same way: the door counts it on the write that follows (`generationAfter`, `contracts/generation.contract.ts`), never
   * the wiring.
   */
  open: [
    'output.generation',
    'output.instruction',
    'output.revisions',
    'output.template',
    'output.tree',
    'output.settings',
    'output.harnessSettings',
    'output.costLines',
    'output.workflowRepos',
    'output.triggers',
    'output.labelValues',
    'output.requiredLabels',
    'output.programs',
    'output.radius',
    'output.firstWorkflow',
  ],
  ensures: {
    detachWithdraws: {
      description: 'After a detach the factory no longer offers the workflow',
      condition: ({ input: [, change], output }) => change.verb !== 'detach' || !output.workflows.includes(change.workflow),
    },
    fireLeaves: {
      description: 'After a fire the step is hired into no more',
      condition: ({ input: [, change], output }) => change.verb !== 'fire' || !Object.hasOwn(output.hires, change.step),
    },
    scheduleHolds: {
      description: 'After a schedule the factory schedules the workflow',
      condition: ({ input: [, change], output }) => change.verb !== 'schedule' || Object.hasOwn(output.schedules, change.workflow),
    },
    unscheduleLeaves: {
      description: 'After an unschedule the factory schedules the workflow no more',
      condition: ({ input: [, change], output }) => change.verb !== 'unschedule' || !Object.hasOwn(output.schedules, change.workflow),
    },
    keepsVolumes: {
      description: 'A wiring change never changes the volumes: each at its path, read-only or writable, with its origin, in its order',
      condition: ({ input: [factory], output }) =>
        output.volumes.length === factory.volumes.length &&
        output.volumes.every(
          (v, i) =>
            v.path === factory.volumes.at(i)?.path &&
            v.readOnly === factory.volumes.at(i)?.readOnly &&
            v.origin === factory.volumes.at(i)?.origin,
        ),
    },
    hireNames: {
      description: 'After a hire the step names the hired agent',
      condition: ({ input: [, change], output }) => change.verb !== 'hire' || output.hires[change.step] === change.agent,
    },
    keepsItsName: {
      description: 'A wiring change never renames the factory',
      condition: ({ input: [factory], output }) => output.name === factory.name,
    },
    attachOffers: {
      description: 'After an attach the factory offers the workflow',
      condition: ({ input: [, change], output }) => change.verb !== 'attach' || output.workflows.includes(change.workflow),
    },
  },
});
export type Rewired = Implementation<typeof rewiredSpec>;

/**
 * A factory's own card triggers after a change of the wiring (`triggersRewired`), which `rewired` writes as the factory's `triggers`: its
 * own function, as `reposRewired` is, since the verifier reads no optional field of the factory through the spread `rewired` copies the
 * rest by (tsverify's `docs/reads.md`), so `rewired` leaves `output.triggers` open to these laws. A trigger named `__proto__` is left out
 * of `triggerHolds`, as a workflow so named is of `attachWiresRepo`: a record holds no key of that name.
 */
const triggersRewiredSpec = spec<
  (triggers: Readonly<Record<string, CardTrigger>> | undefined, change: WiringChange) => Readonly<Record<string, CardTrigger>> | undefined
>({
  /** Whether a factory that holds no trigger is said by an empty record or by none is the code's: its file writes neither. */
  open: ['output'],
  ensures: {
    triggerHolds: {
      description: 'After a trigger the factory holds it by its name',
      condition: ({ input: [, change], output }) =>
        change.verb !== 'trigger' || change.name === '__proto__' || (output !== undefined && Object.hasOwn(output, change.name)),
    },
    untriggerLeaves: {
      description: 'After an untrigger the factory holds no trigger by that name',
      condition: ({ input: [, change], output }) =>
        change.verb !== 'untrigger' || output === undefined || !Object.hasOwn(output, change.name),
    },
  },
});
export type TriggersRewired = Implementation<typeof triggersRewiredSpec>;

/**
 * The workflows' repositories after a change of the wiring (`reposRewired`), which `rewired` writes as the factory's `workflowRepos`
 * on an attach that names one and on a detach: its own function, since the verifier reads no optional field of the factory through the
 * spread `rewired` copies the rest by (tsverify's `docs/reads.md`), so `rewired` leaves `output.workflowRepos` open to these laws. A
 * workflow named `__proto__` is left out of `attachWiresRepo`: a record holds no key of that name, JavaScript setting the prototype
 * there instead, and no workflow is so named.
 */
const reposRewiredSpec = spec<
  (wired: Readonly<Record<string, string>> | undefined, change: WiringChange) => Readonly<Record<string, string>> | undefined
>({
  /**
   * Whether a wiring that names no repository is said by an empty record or by none is the code's: the factory's file writes neither
   * (`fileContentOf`, `factory.store.ts`), and a start reads both as naming none (`workflowRepo`).
   */
  open: ['output'],
  ensures: {
    attachWiresRepo: {
      description: 'After an attach that names a repository, the workflow works on it',
      condition: ({ input: [, change], output }) =>
        change.verb !== 'attach' ||
        change.repo === undefined ||
        change.workflow === '__proto__' ||
        (output !== undefined && Object.hasOwn(output, change.workflow) && output[change.workflow] === change.repo),
    },
    detachUnwires: {
      description: 'After a detach the factory names no repository for the workflow',
      condition: ({ input: [, change], output }) =>
        change.verb !== 'detach' || output === undefined || !Object.hasOwn(output, change.workflow),
    },
  },
});
export type ReposRewired = Implementation<typeof reposRewiredSpec>;

/**
 * A factory's workflows' repositories (`workflowRepos`) after `change`: an attach that names a repository wires the workflow to it, a
 * detach takes the workflow's off, and any other change keeps them; none where none is left.
 * @param wired Each workflow's repository by its name, or undefined where none is wired.
 * @param change The change the person's verb asks: attach, detach, hire, fire, schedule or unschedule, and what it names.
 * @public
 */
export const reposRewired: ReposRewired = (wired, change) => {
  if (change.verb !== 'detach' && (change.verb !== 'attach' || change.repo === undefined)) return wired;
  // oxlint-disable-next-line unicorn/no-useless-fallback-in-spread -- tsverify reads a built map only from a dictionary's spread
  const out: Record<string, string> = { ...(wired ?? {}) };
  if (change.verb === 'attach' && change.repo !== undefined) out[change.workflow] = change.repo;
  if (change.verb === 'detach') delete out[change.workflow];
  return Object.keys(out).length ? out : undefined;
};

/**
 * A factory's own card triggers after `change`: a trigger written by its name, an earlier one of that name replaced, an untrigger taking
 * it back, and any other change keeping them; none where none is left.
 * @param triggers Each card trigger of the factory's own by its name, or undefined where it holds none.
 * @param change The change the person's verb asks, and what it names.
 * @public
 */
export const triggersRewired: TriggersRewired = (triggers, change) => {
  if (change.verb === 'trigger') return withEntry(triggers ?? {}, change.name, change.trigger);
  if (change.verb !== 'untrigger' || triggers === undefined) return triggers;
  const out = withoutEntry(triggers, change.name);
  return Object.keys(out).length ? out : undefined;
};

/**
 * `factory` after `change`, which `wiringRefusal` accepted: its workflows kept sorted and each named once, an attach that names a
 * repository wiring the workflow to it, a detach taking its repository off, a hire replacing the step's earlier one, a schedule the
 * workflow's earlier one; everything else as it was.
 * @param factory The factory as it is.
 * @param change The change the person's verb asks: attach, detach, hire, fire, schedule or unschedule, and what it names.
 */
export const rewired: Rewired = (factory, change) => {
  if (change.verb === 'attach' && change.repo !== undefined)
    return {
      ...factory,
      workflows: withName(factory.workflows, change.workflow),
      workflowRepos: reposRewired(factory.workflowRepos, change),
    };
  if (change.verb === 'attach')
    return factory.workflows.includes(change.workflow) ? factory : { ...factory, workflows: withName(factory.workflows, change.workflow) };
  if (change.verb === 'detach')
    return {
      ...factory,
      workflows: factory.workflows.filter((w) => w !== change.workflow),
      workflowRepos: reposRewired(factory.workflowRepos, change),
    };
  if (change.verb === 'hire') return { ...factory, hires: withHire(factory.hires, change.step, change.agent) };
  if (change.verb === 'fire') return { ...factory, hires: withoutEntry(factory.hires, change.step) };
  if (change.verb === 'schedule') return { ...factory, schedules: withEntry(factory.schedules, change.workflow, change.schedule) };
  if (change.verb === 'trigger' || change.verb === 'untrigger') return { ...factory, triggers: triggersRewired(factory.triggers, change) };
  return { ...factory, schedules: withoutEntry(factory.schedules, change.workflow) };
};
