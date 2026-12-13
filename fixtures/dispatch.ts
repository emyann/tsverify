// A function that only dispatches on a closed union's discriminant to four functions, each proved by its own spec, and the
// dispatcher's laws over every verb at once, written through helpers that span the verbs. The shape of Nemia's
// `wiringRefusal` (packages/agent-orchestrator, commit 665e3f2ef43e), made self-contained: the words of each refusal and the
// names' checks are declared here, as Nemia declares them. `test/dispatch.test.ts` asks each.
import { assume, type Implementation, spec } from "../src/contract.ts"

export type Schedule = { readonly cron: string; readonly since: string }
export type CardTrigger = { readonly selector: string; readonly target: { readonly kind: "Workflow"; readonly name: string } }
export type Volume = { readonly path: string; readonly readOnly: boolean }
export type Factory = {
  readonly name: string
  readonly volumes: ReadonlyArray<Volume>
  readonly workflows: ReadonlyArray<string>
  readonly hires: Readonly<Record<string, string>>
  readonly schedules: Readonly<Record<string, Schedule>>
  readonly costLines?: Readonly<Record<string, number>>
  readonly triggers?: Readonly<Record<string, CardTrigger>>
}

/** A change of a factory's wiring, by its verb. */
export type WiringChange =
  | { readonly verb: "attach"; readonly workflow: string; readonly repo?: string }
  | { readonly verb: "detach"; readonly workflow: string }
  | { readonly verb: "hire"; readonly step: string; readonly agent: string }
  | { readonly verb: "fire"; readonly step: string }
  | { readonly verb: "schedule"; readonly workflow: string; readonly schedule: Schedule }
  | { readonly verb: "unschedule"; readonly workflow: string }
  | { readonly verb: "trigger"; readonly name: string; readonly trigger: CardTrigger }
  | { readonly verb: "untrigger"; readonly name: string }

export type WiringRefused = { readonly kind: "Invalid" | "Missing"; readonly message: string }

// The names' checks and the words of each refusal: declared, read by no law but their own.

/** Why a workflow's name is not one, or undefined where it is. */
export const workflowNameRefusal = (name: string): string | undefined =>
  name.length === 0 ? "A workflow's name is not empty." : undefined
/** Why a hire's step or agent is not a name: not pure, as Nemia's is not. */
export const hireRefusal = (step: string, agent: string): string | undefined =>
  Date.now() < 0 || step.length === 0 || agent.length === 0 ? "A hire names a step and an agent." : undefined
/** How many of a factory's writable volumes have the folder name `name`. */
export const reposNamed = (factory: Pick<Factory, "volumes">, name: string): number =>
  factory.volumes.filter((v) => !v.readOnly && v.path.slice(v.path.lastIndexOf("/") + 1) === name).length
/** Whether hires hire into a workflow's steps. */
export const hiresInto = (hires: Readonly<Record<string, string>>, workflow: string): boolean =>
  Object.keys(hires).some((step) => step.startsWith(`${workflow}/`))
/** The names of the triggers that target `workflow`. */
export const triggersOn = (
  triggers: Readonly<Record<string, { readonly target: { readonly name: string } }>> | undefined,
  workflow: string,
): ReadonlyArray<string> => Object.entries(triggers ?? {}).flatMap(([name, t]) => (t.target.name === workflow ? [name] : []))
export const unattachedHireRefusal = (factory: string, workflow: string): string => `${factory} does not offer ${workflow}.`
export const unhiredFireRefusal = (factory: string, step: string): string => `${factory} hires no one into ${step}.`
export const unattachedDetachRefusal = (factory: string, workflow: string): string => `${factory} does not offer ${workflow}.`
export const hiredDetachRefusal = (factory: string, workflow: string, hired: ReadonlyArray<string>): string =>
  `${factory} still hires into ${workflow}: ${hired.length} steps.`
export const scheduledDetachRefusal = (factory: string, workflow: string): string => `${factory} schedules ${workflow}.`
export const costLinedDetachRefusal = (factory: string, workflow: string): string => `${factory} sets a cost line for ${workflow}.`
export const unofferedScheduleRefusal = (factory: string, workflow: string): string => `${factory} does not offer ${workflow}.`
export const unscheduledRefusal = (factory: string, workflow: string): string => `${factory} does not schedule ${workflow}.`
export const repoNameRefusal = (factory: string, workflow: string, repo: string, count: number): string =>
  `${factory} has ${count} repositories named ${repo} for ${workflow}.`
export const unofferedTriggerRefusal = (factory: string, workflow: string): string => `${factory} does not offer ${workflow}.`
export const untriggeredRefusal = (factory: string, name: string): string => `${factory} holds no trigger ${name}.`
export const triggeredDetachRefusal = (factory: string, workflow: string, triggers: ReadonlyArray<string>): string =>
  `${factory} triggers ${workflow} by ${triggers.length} triggers.`
export const triggerNameTakenRefusal = (factory: string, name: string): string => `${factory} schedules ${name}.`

export const hireNamed = assume(hireRefusal, { pure: false })
export const workflowNamed = assume(workflowNameRefusal, { pure: true })
export const repoCount = assume(reposNamed, { pure: true })
export const hiring = assume(hiresInto, { pure: true })
export const triggering = assume(triggersOn, { pure: true })
export const words = [
  assume(unattachedHireRefusal, { pure: true }),
  assume(unhiredFireRefusal, { pure: true }),
  assume(unattachedDetachRefusal, { pure: true }),
  assume(hiredDetachRefusal, { pure: true }),
  assume(scheduledDetachRefusal, { pure: true }),
  assume(costLinedDetachRefusal, { pure: true }),
  assume(unofferedScheduleRefusal, { pure: true }),
  assume(unscheduledRefusal, { pure: true }),
  assume(repoNameRefusal, { pure: true }),
  assume(unofferedTriggerRefusal, { pure: true }),
  assume(untriggeredRefusal, { pure: true }),
  assume(triggeredDetachRefusal, { pure: true }),
  assume(triggerNameTakenRefusal, { pure: true }),
]

// The spec side's helpers, as Nemia's `contracts/laws.ts` writes them.

/** Whether a factory holds a trigger of its own by `name`. */
export const triggerHeld = (factory: Pick<Factory, "triggers">, name: string) =>
  factory.triggers !== undefined && Object.hasOwn(factory.triggers, name)
/** Whether a trigger of the factory targets `workflow`. */
export const targets = (factory: Pick<Factory, "triggers">, workflow: string) => triggersOn(factory.triggers, workflow).length !== 0
/** `accepted` of a trigger or an untrigger. */
export const triggerAccepted = (factory: Factory, change: Extract<WiringChange, { readonly verb: "trigger" | "untrigger" }>) =>
  change.verb === "trigger"
    ? factory.workflows.includes(change.trigger.target.name) && !Object.hasOwn(factory.schedules, change.name)
    : triggerHeld(factory, change.name)
/** `accepted` of an attach, a detach, a schedule or an unschedule. */
export const workflowAccepted = (factory: Factory, change: Extract<WiringChange, { readonly verb: "attach" | "detach" | "schedule" | "unschedule" }>) => {
  if (change.verb === "schedule") return factory.workflows.includes(change.workflow)
  if (change.verb === "detach")
    return (
      factory.workflows.includes(change.workflow) &&
      !hiresInto(factory.hires, change.workflow) &&
      !Object.hasOwn(factory.schedules, change.workflow) &&
      !(factory.costLines !== undefined && Object.hasOwn(factory.costLines, change.workflow)) &&
      !targets(factory, change.workflow)
    )
  if (change.verb === "unschedule") return Object.hasOwn(factory.schedules, change.workflow)
  return change.repo === undefined || reposNamed(factory, change.repo) === 1
}
/** Whether a factory takes a change of its wiring, its names aside: spanning every verb. */
export const accepted = (factory: Factory, change: WiringChange) => {
  if (change.verb === "hire") return factory.workflows.includes(change.step.slice(0, change.step.indexOf("/")))
  if (change.verb === "fire") return Object.hasOwn(factory.hires, change.step)
  if (change.verb === "trigger" || change.verb === "untrigger") return triggerAccepted(factory, change)
  return workflowAccepted(factory, change)
}
/** The name a change carries: the trigger's, a hire's or a fire's step, else the workflow's. */
export const changeNamed = (change: WiringChange) =>
  change.verb === "hire" || change.verb === "fire"
    ? change.step
    : change.verb === "trigger" || change.verb === "untrigger"
      ? change.name
      : change.workflow

// The dispatcher's spec: two laws over every verb at once.

export const wiringRefusalSpec = spec<(factory: Factory, change: WiringChange) => WiringRefused | null>({
  open: ["output"],
  ensures: {
    takesWhatItCan: {
      description: "A change but a hire, well named, that the factory can take is never refused",
      condition: ({ input: [factory, change], output }) =>
        change.verb === "hire" ||
        (change.verb !== "fire" && workflowNameRefusal(changeNamed(change)) !== undefined) ||
        !accepted(factory, change) ||
        output === null,
    },
    aBadNameIsInvalid: {
      description: "A change of a workflow or a trigger whose name is not one is refused as Invalid, whatever the factory holds",
      condition: ({ input: [, change], output }) =>
        change.verb === "hire" ||
        change.verb === "fire" ||
        workflowNameRefusal(changeNamed(change)) === undefined ||
        output?.kind === "Invalid",
    },
  },
})
export type WiringRefusal = Implementation<typeof wiringRefusalSpec>

// The four parts' specs, each over its own verbs.

export type HireChange = Extract<WiringChange, { readonly verb: "hire" }>
export const hireChangeRefusalSpec = spec<(factory: Factory, change: HireChange) => WiringRefused | null>({
  open: ["output"],
  ensures: {
    hireOnlyIntoOffered: {
      description: "A hire into a step of a workflow the factory does not offer is refused",
      condition: ({ input: [factory, change], output }) =>
        factory.workflows.includes(change.step.slice(0, change.step.indexOf("/"))) || output !== null,
    },
    neverMissing: {
      description: "A hire is never refused as Missing",
      condition: ({ output }) => output?.kind !== "Missing",
    },
  },
})
export type HireChangeRefusal = Implementation<typeof hireChangeRefusalSpec>

export type FireChange = Extract<WiringChange, { readonly verb: "fire" }>
export const fireRefusalSpec = spec<(factory: Factory, change: FireChange) => WiringRefused | null>({
  open: ["output"],
  ensures: {
    fireOnlyHired: {
      description: "A fire of a step it hires no one into is refused, as Missing",
      condition: ({ input: [factory, change], output }) => Object.hasOwn(factory.hires, change.step) || output?.kind === "Missing",
    },
    takesWhatItCan: {
      description: "A fire of a step it hires into is never refused",
      condition: ({ input: [factory, change], output }) => !Object.hasOwn(factory.hires, change.step) || output === null,
    },
  },
})
export type FireRefusal = Implementation<typeof fireRefusalSpec>

export type WorkflowChange = Extract<WiringChange, { readonly verb: "attach" | "detach" | "schedule" | "unschedule" }>
export const workflowChangeRefusalSpec = spec<(factory: Factory, change: WorkflowChange) => WiringRefused | null>({
  open: ["output"],
  ensures: {
    detachOnlyOffered: {
      description: "A detach of a well-named workflow it does not offer is refused, as Missing",
      condition: ({ input: [factory, change], output }) =>
        change.verb !== "detach" ||
        workflowNameRefusal(change.workflow) !== undefined ||
        factory.workflows.includes(change.workflow) ||
        output?.kind === "Missing",
    },
    detachLeavesNoHire: {
      description: "A detach of a workflow it still hires into is refused",
      condition: ({ input: [factory, change], output }) =>
        change.verb !== "detach" || !hiresInto(factory.hires, change.workflow) || output !== null,
    },
    detachLeavesNoSchedule: {
      description: "A detach of a workflow it schedules is refused",
      condition: ({ input: [factory, change], output }) =>
        change.verb !== "detach" || !Object.hasOwn(factory.schedules, change.workflow) || output !== null,
    },
    detachLeavesNoCostLine: {
      description: "A detach of a workflow it sets a cost line for is refused, as Invalid",
      condition: ({ input: [factory, change], output }) =>
        change.verb !== "detach" ||
        !factory.workflows.includes(change.workflow) ||
        factory.costLines === undefined ||
        !Object.hasOwn(factory.costLines, change.workflow) ||
        output?.kind === "Invalid",
    },
    detachLeavesNoTrigger: {
      description: "A detach of a workflow a trigger of the factory targets is refused",
      condition: ({ input: [factory, change], output }) =>
        change.verb !== "detach" || !targets(factory, change.workflow) || output !== null,
    },
    scheduleOnlyOffered: {
      description: "A schedule of a workflow it does not offer is refused",
      condition: ({ input: [factory, change], output }) =>
        change.verb !== "schedule" || factory.workflows.includes(change.workflow) || output !== null,
    },
    unscheduleOnlyScheduled: {
      description: "An unschedule of a well-named workflow it does not schedule is refused, as Missing",
      condition: ({ input: [factory, change], output }) =>
        change.verb !== "unschedule" ||
        workflowNameRefusal(change.workflow) !== undefined ||
        Object.hasOwn(factory.schedules, change.workflow) ||
        output?.kind === "Missing",
    },
    attachAccepted: {
      description: "An attach of a well-named workflow that names no repository, or one by a folder name one repository alone has, is never refused",
      condition: ({ input: [factory, change], output }) =>
        change.verb !== "attach" ||
        workflowNameRefusal(change.workflow) !== undefined ||
        (change.repo !== undefined && reposNamed(factory, change.repo) !== 1) ||
        output === null,
    },
    attachRepoKnown: {
      description: "An attach that names a repository by a folder name none of its repositories has, or several share, is refused, as Invalid",
      condition: ({ input: [factory, change], output }) =>
        change.verb !== "attach" || change.repo === undefined || reposNamed(factory, change.repo) === 1 || output?.kind === "Invalid",
    },
    aBadNameIsInvalid: {
      description: "A change of a workflow whose name is not one is refused as Invalid, whatever the factory holds",
      condition: ({ input: [, change], output }) => workflowNameRefusal(change.workflow) === undefined || output?.kind === "Invalid",
    },
    missingOnlyOfWhatIsNotThere: {
      description: "Missing only for a detach of a workflow it does not offer, or an unschedule of one it does not schedule",
      condition: ({ input: [factory, change], output }) =>
        output?.kind !== "Missing" ||
        (change.verb === "detach" && !factory.workflows.includes(change.workflow)) ||
        (change.verb === "unschedule" && !Object.hasOwn(factory.schedules, change.workflow)),
    },
    takesWhatItCan: {
      description: "A well-named change of a workflow the factory can take is never refused",
      condition: ({ input: [factory, change], output }) =>
        workflowNameRefusal(change.workflow) !== undefined || !workflowAccepted(factory, change) || output === null,
    },
  },
})
export type WorkflowChangeRefusal = Implementation<typeof workflowChangeRefusalSpec>

export type TriggerChange = Extract<WiringChange, { readonly verb: "trigger" | "untrigger" }>
export const triggerRefusalSpec = spec<(factory: Factory, change: TriggerChange) => WiringRefused | null>({
  open: ["output"],
  ensures: {
    aBadNameIsInvalid: {
      description: "A trigger or an untrigger whose name is not one is refused as Invalid, whatever the factory holds",
      condition: ({ input: [, change], output }) => workflowNameRefusal(change.name) === undefined || output?.kind === "Invalid",
    },
    triggerOnlyToOffered: {
      description: "A trigger whose target is a workflow the factory does not offer is refused",
      condition: ({ input: [factory, change], output }) =>
        change.verb !== "trigger" || factory.workflows.includes(change.trigger.target.name) || output !== null,
    },
    triggerNameIsFree: {
      description: "A trigger named as a workflow the factory schedules is refused",
      condition: ({ input: [factory, change], output }) =>
        change.verb !== "trigger" || !Object.hasOwn(factory.schedules, change.name) || output !== null,
    },
    untriggerOnlyTriggered: {
      description: "An untrigger of a well-named trigger the factory does not hold is refused, as Missing",
      condition: ({ input: [factory, change], output }) =>
        change.verb !== "untrigger" ||
        workflowNameRefusal(change.name) !== undefined ||
        triggerHeld(factory, change.name) ||
        output?.kind === "Missing",
    },
    missingOnlyOfWhatIsNotThere: {
      description: "Missing only for an untrigger of a trigger the factory does not hold",
      condition: ({ input: [factory, change], output }) =>
        output?.kind !== "Missing" || (change.verb === "untrigger" && !triggerHeld(factory, change.name)),
    },
    takesWhatItCan: {
      description: "A well-named trigger or untrigger the factory can take is never refused",
      condition: ({ input: [factory, change], output }) =>
        workflowNameRefusal(change.name) !== undefined || !triggerAccepted(factory, change) || output === null,
    },
  },
})
export type TriggerRefusal = Implementation<typeof triggerRefusalSpec>

// The code: the dispatcher and its four parts, as Nemia's `wiring.ts` writes them.

const workflowOfStep = (step: string) => step.slice(0, step.indexOf("/"))
const holds = (dict: Readonly<Record<string, unknown>>, key: string) => Object.hasOwn(dict, key)
const hiredInto = (hires: Readonly<Record<string, string>>, workflow: string) =>
  Object.keys(hires).filter((step) => step.startsWith(`${workflow}/`))
const DONE = {
  attach: "attached",
  detach: "detached",
  schedule: "scheduled",
  unschedule: "unscheduled",
  trigger: "triggered",
  untrigger: "untriggered",
} as const
const invalid = (message: string): WiringRefused => ({ kind: "Invalid", message })
const missing = (message: string): WiringRefused => ({ kind: "Missing", message })

/** Why `factory` cannot take `change`, or null where it can: handed to the part of its verb. */
export const wiringRefusal: WiringRefusal = (factory, change) => {
  if (change.verb === "hire") return hireChangeRefusal(factory, change)
  if (change.verb === "fire") return fireRefusal(factory, change)
  if (change.verb === "trigger" || change.verb === "untrigger") return triggerRefusal(factory, change)
  return workflowChangeRefusal(factory, change)
}

/** Why `factory` cannot take an attach, a detach, a schedule or an unschedule. */
export const workflowChangeRefusal: WorkflowChangeRefusal = (factory, change) => {
  const badName = workflowNameRefusal(change.workflow)
  if (badName !== undefined) return invalid(`${badName} Nothing was ${DONE[change.verb]}.`)
  if (change.verb === "attach") return attachRefused(factory, change.workflow, change.repo)
  if (change.verb === "schedule")
    return factory.workflows.includes(change.workflow) ? null : invalid(unofferedScheduleRefusal(factory.name, change.workflow))
  if (change.verb === "unschedule") return !holds(factory.schedules, change.workflow) ? missing(unscheduledRefusal(factory.name, change.workflow)) : null
  return detachRefusal(factory, change.workflow)
}

/** Why `factory` cannot take a trigger or an untrigger. */
export const triggerRefusal: TriggerRefusal = (factory, change) => {
  const badName = workflowNameRefusal(change.name)
  if (badName !== undefined) return invalid(`${badName} Nothing was ${DONE[change.verb]}.`)
  if (change.verb === "untrigger")
    return factory.triggers !== undefined && holds(factory.triggers, change.name) ? null : missing(untriggeredRefusal(factory.name, change.name))
  if (!factory.workflows.includes(change.trigger.target.name)) return invalid(unofferedTriggerRefusal(factory.name, change.trigger.target.name))
  if (holds(factory.schedules, change.name)) return invalid(triggerNameTakenRefusal(factory.name, change.name))
  return null
}

/** Why `factory` cannot hire an agent into a step. */
export const hireChangeRefusal: HireChangeRefusal = (factory, change) => {
  const bad = hireRefusal(change.step, change.agent)
  if (bad !== undefined) return invalid(`${bad} Nothing was hired.`)
  const workflow = workflowOfStep(change.step)
  return factory.workflows.includes(workflow) ? null : invalid(`${unattachedHireRefusal(factory.name, workflow)} Nothing was hired.`)
}

/** Why `factory` cannot fire the agent of a step. */
export const fireRefusal: FireRefusal = (factory, change) =>
  holds(factory.hires, change.step) ? null : missing(unhiredFireRefusal(factory.name, change.step))

function attachRefused(factory: Factory, workflow: string, repo: string | undefined): WiringRefused | null {
  if (repo === undefined) return null
  const count = reposNamed(factory, repo)
  return count === 1 ? null : invalid(repoNameRefusal(factory.name, workflow, repo, count))
}

function detachRefusal(factory: Factory, workflow: string): WiringRefused | null {
  if (!factory.workflows.includes(workflow)) return missing(unattachedDetachRefusal(factory.name, workflow))
  if (hiresInto(factory.hires, workflow)) return invalid(hiredDetachRefusal(factory.name, workflow, hiredInto(factory.hires, workflow)))
  if (holds(factory.schedules, workflow)) return invalid(scheduledDetachRefusal(factory.name, workflow))
  if (factory.costLines !== undefined && holds(factory.costLines, workflow)) return invalid(costLinedDetachRefusal(factory.name, workflow))
  const triggers = triggersOn(factory.triggers, workflow)
  if (triggers.length) return invalid(triggeredDetachRefusal(factory.name, workflow, triggers))
  return null
}
