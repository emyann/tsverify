// Nemia's session home (packages/agent-orchestrator/contracts/session-home.contract.ts and
// packages/agent-orchestrator/src/filed/session-start/session-start.ts, emyann/nemia main at 5e936db01367f5a95939f28de512960adcdd470e), made
// self-contained: `offeredSkillFolders`, its whole spec and its helpers word for word, '@emyann/tsverify' read as '../../src/contract.ts'.
// The contract's other specs (`sessionStart`, `inWorkspace`, `memoryFilesOf`), the assumed `expandedPure` and what they import of
// spelled.ts are not reached by `offeredSkillFolders` and are left out. The code is a filter, mapped. 0.9.2 proves every law; 0.10.1 leaves
// `dependencyOnlyBySwitch` bounded. `test/nemia.test.ts` pins every verdict.
import { type Implementation, spec } from '../../src/contract.ts';

/**
 * Where a folder whose skills a session could list stands in the run: the factory's home (`home`), the repository the run works in, its
 * workspace (`worked`), the skills that repository's dependencies ship under the paths its volume declares, copied at start into the
 * run's plugin since no harness lists a skill there (`dependency`), a read-only volume the factory shares with every run (`shared`), or
 * another repository of the factory, mounted read-only to this run (`another-repository`).
 */
export type SkillLayer = 'home' | 'worked' | 'dependency' | 'shared' | 'another-repository';

/** A folder a session could list the skills of: its absolute path, where it stands, and whether its volume's skills switch is on. */
export type SkillSource = { readonly path: string; readonly layer: SkillLayer; readonly switchedOn: boolean };

/** The source at `k` where it is of `layer`, none otherwise. */
const at = (sources: readonly SkillSource[], k: number, layer: SkillLayer) => {
  const s = sources.at(k);
  return s?.layer === layer ? s : undefined;
};

/** Whether the sources at `i` and `j`, where both are there, are two folders. */
const distinct = (sources: readonly SkillSource[], i: number, j: number) => {
  const a = sources.at(i);
  const b = sources.at(j);
  return a === undefined || b === undefined || a.path !== b.path;
};

/** Whether the folder of `s`, where there is one, is offered. */
const offered = (s: SkillSource | undefined, output: readonly string[]) => s === undefined || output.includes(s.path);

/** Whether the folder of `s`, where there is one, is offered where its switch is on. */
const whereOn = (s: SkillSource | undefined, output: readonly string[]) => s === undefined || !s.switchedOn || output.includes(s.path);

/** Whether no folder offered is a source of `layer` whose switch is off. */
const onlyWhereOn = (sources: readonly SkillSource[], output: readonly string[], layer: SkillLayer) =>
  output.every((p) => sources.every((s) => s.layer !== layer || s.path !== p || s.switchedOn));

/** Whether no folder offered is a source of `layer`. */
const noneOf = (sources: readonly SkillSource[], output: readonly string[], layer: SkillLayer) =>
  output.every((p) => sources.every((s) => s.layer !== layer || s.path !== p));

const offeredSkillFoldersSpec = spec<(sources: readonly SkillSource[]) => readonly string[]>({
  /**
   * Each folder is given once, bounded for the solver at five sources: the
   * home's, the repository's, its dependencies', and two more. Each law about a layer is written out for each index and for the folders
   * offered, since the solver decides those and gives up on a search of the sources for each folder offered.
   */
  requires: ({ input: [sources] }) =>
    sources.length <= 5 &&
    distinct(sources, 0, 1) &&
    distinct(sources, 0, 2) &&
    distinct(sources, 0, 3) &&
    distinct(sources, 0, 4) &&
    distinct(sources, 1, 2) &&
    distinct(sources, 1, 3) &&
    distinct(sources, 1, 4) &&
    distinct(sources, 2, 3) &&
    distinct(sources, 2, 4) &&
    distinct(sources, 3, 4),
  ensures: {
    homeOffered: {
      description: "The factory's home's skills are offered to every session, with no switch",
      condition: ({ input: [sources], output }) =>
        offered(at(sources, 0, 'home'), output) &&
        offered(at(sources, 1, 'home'), output) &&
        offered(at(sources, 2, 'home'), output) &&
        offered(at(sources, 3, 'home'), output) &&
        offered(at(sources, 4, 'home'), output),
    },
    workedBySwitch: {
      description: "The skills of the repository the run works in are offered when its volume's switch is on",
      condition: ({ input: [sources], output }) =>
        whereOn(at(sources, 0, 'worked'), output) &&
        whereOn(at(sources, 1, 'worked'), output) &&
        whereOn(at(sources, 2, 'worked'), output) &&
        whereOn(at(sources, 3, 'worked'), output) &&
        whereOn(at(sources, 4, 'worked'), output),
    },
    workedOnlyBySwitch: {
      description: "The skills of the repository the run works in are offered to no run where its volume's switch is off",
      condition: ({ input: [sources], output }) => onlyWhereOn(sources, output, 'worked'),
    },
    dependencyBySwitch: {
      description:
        "The skills the run's repository's dependencies ship are offered when that repository's switch is on: they are its skills",
      condition: ({ input: [sources], output }) =>
        whereOn(at(sources, 0, 'dependency'), output) &&
        whereOn(at(sources, 1, 'dependency'), output) &&
        whereOn(at(sources, 2, 'dependency'), output) &&
        whereOn(at(sources, 3, 'dependency'), output) &&
        whereOn(at(sources, 4, 'dependency'), output),
    },
    dependencyOnlyBySwitch: {
      description: "The skills the run's repository's dependencies ship are offered to no run where that repository's switch is off",
      condition: ({ input: [sources], output }) => onlyWhereOn(sources, output, 'dependency'),
    },
    sharedBySwitch: {
      description: "A shared read-only folder's skills are offered to every run where its switch is on",
      condition: ({ input: [sources], output }) =>
        whereOn(at(sources, 0, 'shared'), output) &&
        whereOn(at(sources, 1, 'shared'), output) &&
        whereOn(at(sources, 2, 'shared'), output) &&
        whereOn(at(sources, 3, 'shared'), output) &&
        whereOn(at(sources, 4, 'shared'), output),
    },
    sharedOnlyBySwitch: {
      description: "A shared read-only folder's skills are offered to no run where its switch is off",
      condition: ({ input: [sources], output }) => onlyWhereOn(sources, output, 'shared'),
    },
    noOtherRepository: {
      description: "Another repository's skills are never offered, whatever its switch: they are named, from the library",
      condition: ({ input: [sources], output }) => noneOf(sources, output, 'another-repository'),
    },
    onlySources: {
      description: 'Every folder offered is one of the sources, given once',
      condition: ({ input: [sources], output }) =>
        output.every((p, i) => sources.some((s) => s.path === p) && output.slice(i + 1).every((q) => q !== p)),
    },
  },
});

/** The function's type, which the code takes: it then imports nothing of tsverify. */
export type OfferedSkillFoldersOf = Implementation<typeof offeredSkillFoldersSpec>;

/**
 * Which folders' skills a session is offered, of the sources it could list: the home's, always; the run's repository's, the skills its
 * dependencies ship and each shared read-only folder's, by the switch of their volume; never another repository's, which is named from
 * the library, not offered.
 * @param sources Each folder whose skills a session could list: its path, where it stands in the run, and its volume's switch.
 */
export const offeredSkillFolders: OfferedSkillFoldersOf = (sources) =>
  sources.filter((s) => s.layer === 'home' || (s.layer !== 'another-repository' && s.switchedOn)).map((s) => s.path);
