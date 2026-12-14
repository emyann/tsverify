// Fifteen of Nemia's functions (fixtures/nemia/, one file per Nemia contract file), each verified once at the default work, and
// every law of its spec pinned as this release proves it. 0.9.2 proved them all; 0.10.2 leaves 8 of them bounded or unknown. Each
// still unproved is a `todo` here whose reason names the commit and the change its bisection names, so a fix turns it into an assertion. A todo still
// runs: its verdict is printed, and `ok … # TODO` says it is proved again. A law this release proves that stops being proved fails
// the file. A bug planted in each function is refuted, so no proof is vacuous.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { after, before, describe, it } from "node:test"
import { diagnostics, loadProject } from "../src/project.ts"
import type { Ctx } from "../src/value.ts"
import { openZ3, type Verification, verify } from "../src/verify.ts"

const root = path.resolve(import.meta.dirname, "..")
const tsconfig = path.join(root, "tsconfig.json")
const fixture = (stem: string) => path.join(root, "fixtures/nemia", `${stem}.ts`)

type Plant = { readonly law: string; readonly find: string; readonly replace: string; readonly what: string }
type Pinned = {
  readonly stem: string
  readonly name: string
  readonly laws: readonly string[]
  /** The laws this release does not prove, each with the reason its `todo` gives. */
  readonly todo: Readonly<Record<string, string>>
  readonly plant: Plant
}

// The change each todo bisects to: the first commit whose `src` leaves it unproved, on the call guard's line (d807de2,
// aa9e56e, 13c1316) or the first index's (68c4e2a, 5d93085, 67274b3, 6c3e762), both joined at cc0418a (0.10.0); or, proved at
// cc0418a, the one of 817e342's five changes whose revert alone proves it again; or, proved at 817e342, the commit of the calls
// fix (b997126, 1fe9295) or of gnk8's arrays (fa503c9 … a9b05d7) that first leaves it unproved, the probe that proves it again
// undoing that commit's hunk on 0.10.2. bisection.md, the pull request's table, holds every law's verdict and time at each point.
const NO_IDENTITY =
  "5d93085, first index: a filter's count is one reading; a filter or search of an array with no identity (Object.keys, a dictionary's entries) is still a reading of its own at each read. Keyed by its condition (or a dictionary's entries by the dictionary's identity), it is proved again, and inheritedLabels' leftOutNamesEachRun (test/maps.test.ts) is bounded: each search of a map the code builds is then one function across its quantifiers"
const FLATMAP_IN_A_QUANTIFIER =
  "817e342's change (3), reverted alone proves it: a .flatMap of none or one each inside a quantifier read as any .flatMap. Read there as a filter again (change (3) reverted; only where the callback reads the index; keyed by the callback's indices; only where a spec reads it), it is proved, and listedOf.eachIdOnce and theFirstRowsFacts are bounded: the filter's facts are assumed for every law of the function"
const CALL_GUARD_PATH =
  "d807de2, the call guard: a call takes a proved function's laws only on the branch that makes it; its arguments, a record and the WiringChange union, are not of one primitive sort, so each call still takes its laws only where it runs"
const EACH_LAW_UNDER_THE_GUARD =
  "b997126 (the calls fix, 558bdde), the call guard's path in calls.ts assumedCall: a declared call's laws each assumed under the call guard as it is read, where 817e342 assumed them as one conjunction once all were read. takenWhole refuses every call here, so none is taken everywhere: stepMeaningOf is given a string, and its view's parameter is StepStatus, a union of 18 literals, not the whole string sort; addKey, takeKey and doneKey are given QueueState, a record. With b997126's hunk undone on 0.10.2, or takenWhole bypassed, each is proved again, as at 817e342 and on gnk8's array commits alone; no array reading moves it"

/** A todo's reason: the law's verdict on the release it was read on, the change it bisects to, and its row of bisection.md. */
const row = (law: string, status: "bounded" | "unknown", release: "0.10.1" | "0.10.2", cause: string) =>
  `${status} on ${release}: ${cause} — bisection.md row ${law}`

const PINNED: readonly Pinned[] = [
  {
    stem: "watch-changes",
    name: "watchChanges",
    laws: ["addedOnlyTheNew", "modifiedOnlyTheChanged", "deletedOnlyTheGone"],
    todo: {},
    plant: {
      what: "an object sent said ADDED",
      law: "addedOnlyTheNew",
      find: "(!sent.some((s) => s.key === n.key)",
      replace: "(sent.some((s) => s.key === n.key)",
    },
  },
  {
    stem: "skill-rows",
    name: "seenNamesOf",
    laws: ["namesTheOffered", "namesTheLoaded", "namesNoOther"],
    todo: {},
    plant: {
      what: "the offered left out",
      law: "namesTheOffered",
      find: "joinNames(offeredNamesOf(tries), loadedNamesOf(tries))",
      replace: "joinNames(loadedNamesOf(tries), loadedNamesOf(tries))",
    },
  },
  {
    stem: "workflow-graph",
    name: "nodeOf",
    laws: ["namedByItsStep", "kindOfItsFile", "namesItsCard", "namesItsWorkflow", "onceForEachPart", "endsOnlyOnACondition"],
    todo: { endsOnlyOnACondition: row("nodeOf.endsOnlyOnACondition", "bounded", "0.10.1", NO_IDENTITY) },
    plant: { what: "a node named by its kind", law: "namedByItsStep", find: "  name: step.name,", replace: "  name: step.kind," },
  },
  {
    stem: "harness-needs",
    name: "harnessesOfRun",
    laws: ["aSessionStepsHarnessIsNeeded", "onlyAHarnessASessionRunsOn", "onlyAHarnessThatDeclaresNeeds", "eachOnce"],
    todo: {},
    plant: {
      what: "a script step's harness needed",
      law: "onlyAHarnessASessionRunsOn",
      find: "steps.some((s) => s.runsSession && (s.harness ?? defaultHarness) === h)",
      replace: "steps.some((s) => (s.harness ?? defaultHarness) === h)",
    },
  },
  {
    stem: "harness-needs",
    name: "runsHoldingRemoval",
    laws: ["aRunThatNeedsItHolds", "onlyARunThatNeedsItHolds", "eachOnce"],
    todo: {},
    plant: {
      what: "every run named",
      law: "onlyARunThatNeedsItHolds",
      find: "if (r.needs.includes(need) && !out.includes(r.run))",
      replace: "if (!out.includes(r.run))",
    },
  },
  {
    stem: "harness-needs",
    name: "upgradeCarries",
    laws: ["anActivatedHarnessMoves", "aBundledHarnessIsKept", "nothingThePersonNeverHad", "onlyAPinnedHarness", "eachOnce"],
    todo: {},
    plant: {
      what: "the bundled left behind",
      law: "aBundledHarnessIsKept",
      find: "held.activated.includes(harness) || held.bundled.includes(harness)",
      replace: "held.activated.includes(harness)",
    },
  },
  {
    stem: "wiring",
    name: "rewired",
    laws: [
      "detachWithdraws",
      "fireLeaves",
      "scheduleHolds",
      "unscheduleLeaves",
      "keepsVolumes",
      "hireNames",
      "keepsItsName",
      "attachOffers",
    ],
    todo: { fireLeaves: row("rewired.fireLeaves", "unknown", "0.10.1", CALL_GUARD_PATH) },
    plant: {
      what: "a detach that keeps the workflow",
      law: "detachWithdraws",
      find: "workflows: factory.workflows.filter((w) => w !== change.workflow),",
      replace: "workflows: factory.workflows,",
    },
  },
  {
    stem: "pictures-shown",
    name: "picturesShown",
    laws: [
      "noneLost",
      "heldIsNotShown",
      "onlyWhatWasHanded",
      "noneShownTwice",
      "noneHeldTwice",
      "noHarnessShowsNone",
      "harnessOnlyWhereItShowsNone",
      "whatIsShownFits",
      "asManyAsAMessageShows",
      "heldForWhatItIs",
      "countOnlyOnceFull",
      "theFirstAreShown",
      "shownInTheOrderHanded",
    ],
    todo: {},
    plant: {
      what: "one more shown than a message shows",
      law: "asManyAsAMessageShows",
      find: ".slice(0, bounds.count)",
      replace: ".slice(0, bounds.count + 1)",
    },
  },
  {
    stem: "session-home",
    name: "offeredSkillFolders",
    laws: [
      "homeOffered",
      "workedBySwitch",
      "workedOnlyBySwitch",
      "dependencyBySwitch",
      "dependencyOnlyBySwitch",
      "sharedBySwitch",
      "sharedOnlyBySwitch",
      "noOtherRepository",
      "onlySources",
    ],
    todo: {},
    plant: {
      what: "another repository offered by its switch",
      law: "noOtherRepository",
      find: "(s.layer !== 'another-repository' && s.switchedOn)",
      replace: "(s.switchedOn)",
    },
  },
  {
    stem: "label-required",
    name: "labelsMissing",
    laws: ["everyMissingAnswered", "onlyRequiredAndAbsent", "eachKeyOnce", "saysWhatTheKeyTakes"],
    todo: { saysWhatTheKeyTakes: row("labelsMissing.saysWhatTheKeyTakes", "bounded", "0.10.1", NO_IDENTITY) },
    plant: { what: "a key named twice answered twice", law: "eachKeyOnce", find: "[...new Set(keys)]", replace: "[...keys]" },
  },
  {
    stem: "listed-models",
    name: "listedOf",
    laws: [
      "everyRowsIdIsListed",
      "onlyACanonicalId",
      "eachIdOnce",
      "anAliasNamesItsModel",
      "onlyAWordThatResolvesToIt",
      "theFirstRowsFacts",
    ],
    todo: { anAliasNamesItsModel: row("listedOf.anAliasNamesItsModel", "bounded", "0.10.1", FLATMAP_IN_A_QUANTIFIER) },
    plant: { what: "a model named by its id", law: "theFirstRowsFacts", find: "name: first?.displayName ?? id,", replace: "name: id," },
  },
  {
    stem: "chart-scale",
    name: "spanOf",
    laws: [
      "onTheAxis",
      "medianAtItsShare",
      "slowestAtItsShare",
      "medianPastTheEnd",
      "noWhiskerWhenFaster",
      "pastExactlyBeyondTheAxis",
      "pastReachesTheEnd",
    ],
    todo: {},
    plant: {
      what: "an open bar short of the end",
      law: "pastReachesTheEnd",
      find: "if (past) return { from, to: 1000, past };",
      replace: "if (past) return { from, to: 999, past };",
    },
  },
  {
    stem: "grant-offer",
    name: "grantOfferOf",
    laws: [
      "grantedWhereABoundRuleCovers",
      "grantedOnlyWhereABoundRuleCovers",
      "grantedNamesTheRoleThatCovers",
      "addWhereAWrittenRoleIsBound",
      "addOnlyWhereAWrittenRoleIsBound",
      "addOffersOnlyWrittenBoundRoles",
      "addOffersARole",
      "createWhereTheNameIsFree",
      "createOnlyWhereTheNameIsFree",
      "createIsWrittenWhereItHoldsTheCaller",
      "createBindsTheCaller",
      "takenWhereTheNameIsInTheWay",
      "takenWhereNothingElseIsOffered",
    ],
    todo: {},
    plant: {
      what: "a covered call read as taken",
      law: "grantedWhereABoundRuleCovers",
      find: "return { kind: 'granted', role: covering.role };",
      replace: "return { kind: 'taken', name: covering.role.name };",
    },
  },
  {
    stem: "join",
    name: "nodeFate",
    laws: [
      "offItsRouteIsSkipped",
      "everyParentSkippedIsSkipped",
      "readyExactlyWhenJoined",
      "aStopStopsWhatIsOnItsRoute",
      "skippedOnlyByARoute",
    ],
    todo: {
      readyExactlyWhenJoined: row("nodeFate.readyExactlyWhenJoined", "bounded", "0.10.2", EACH_LAW_UNDER_THE_GUARD),
      aStopStopsWhatIsOnItsRoute: row("nodeFate.aStopStopsWhatIsOnItsRoute", "bounded", "0.10.2", EACH_LAW_UNDER_THE_GUARD),
      skippedOnlyByARoute: row("nodeFate.skippedOnlyByARoute", "bounded", "0.10.2", EACH_LAW_UNDER_THE_GUARD),
    },
    plant: {
      what: "a node off its route waits",
      law: "offItsRouteIsSkipped",
      find: "!routes.includes(answered)) return 'skipped';",
      replace: "!routes.includes(answered)) return 'waits';",
    },
  },
  {
    stem: "work-queue",
    name: "workQueueStep",
    laws: [
      "addQueuesANewKey",
      "addOfAMarkedKeyChangesNothing",
      "addWhileHeldWaitsForDone",
      "addHandsNothing",
      "takeIsFair",
      "takeOfNothingWaits",
      "doneOfAMarkedKeyRunsAgain",
      "doneOfAnUnmarkedKeyLetsItGo",
      "doneHandsNothing",
    ],
    todo: { takeIsFair: row("workQueueStep.takeIsFair", "bounded", "0.10.2", EACH_LAW_UNDER_THE_GUARD) },
    plant: {
      what: "an add hands its key",
      law: "addHandsNothing",
      find: "return { state: addKey(state, move.key), taken: null };",
      replace: "return { state: addKey(state, move.key), taken: move.key };",
    },
  },
]

const files = [...new Set(PINNED.map((p) => fixture(p.stem)))]
const project = loadProject(files, tsconfig)

let z3: Ctx
let close: () => Promise<void>
before(async () => {
  ;({ z3, close } = await openZ3())
})
after(() => close())

const statuses = (v: Verification) => v.laws.map((l) => [l.name, l.status])

/** The fixture `file` with `find` replaced by `replace`, `find` occurring once. */
const planted = (file: string, find: string, replace: string) => {
  const original = readFileSync(file, "utf8")
  assert.equal(original.split(find).length - 1, 1, "the text to change must occur once")
  return loadProject([file], tsconfig, new Map([[file, original.replace(find, replace)]]))
}

describe("Nemia's fixtures", () => {
  for (const file of files)
    it(`${path.basename(file)} type-checks`, () => {
      assert.deepEqual(diagnostics(project, file), [])
    })
})

for (const p of PINNED)
  describe(`${p.stem} ${p.name}`, () => {
    let v: Verification | undefined
    before(async () => {
      v = await verify(z3, project, fixture(p.stem), p.name, { cover: false })
    })

    it("is read, and its laws are its spec's", (t) => {
      assert.ok(v)
      assert.equal(v.unsupported, undefined)
      for (const l of v.laws) t.diagnostic(`${p.name}.${l.name} ${l.status} ${Math.round(l.ms)}`)
      t.diagnostic(`${p.name} ${Math.round(v.ms ?? 0)}`)
      assert.deepEqual(
        v.laws.map((l) => l.name),
        p.laws,
      )
    })

    for (const law of p.laws)
      it(law, { todo: p.todo[law] }, () => {
        assert.equal(v?.laws.find((l) => l.name === law)?.status, "proved")
      })

    it(`${p.plant.what}: ${p.plant.law} refuted`, async () => {
      const file = fixture(p.stem)
      const w = await verify(z3, planted(file, p.plant.find, p.plant.replace), file, p.name, { cover: false, only: [p.plant.law] })
      assert.deepEqual(statuses(w), [[p.plant.law, "counterexample"]])
    })
  })
