// Nemia's template inspector (apps/web/contracts/template-inspector.contract.ts and
// apps/web/src/lib/template-inspector/templateInspector.ts, commit of emyann/nemia#1530), made self-contained: the two
// functions, their specs and their 13 laws word for word, the specs exported for the test and the untested-law spec dropped.
// Each `requires` holds a guarded `.every` (`j >= i || …`) inside an outer `.every`, as does `settingsShown`'s `firsts`.
// 0.9.2 proved all 13 laws; 0.10.0 left eight bounded. `test/inspector.test.ts` pins every verdict.
import { type Implementation, spec } from "../src/contract.ts"

export type SettingRead = {
  readonly name: string
  readonly group: string | null
  readonly value: string | null
  readonly fallback: string | null
}

export type SettingsShow = "changed" | "all"

export type SettingsGroup = { readonly group: string | null; readonly names: readonly string[]; readonly atDefault: number }

export type SettingsShownList = { readonly total: number; readonly changed: number; readonly groups: readonly SettingsGroup[] }

/** Whether no setting before the place `i` in `settings` has the name `name`: the setting at `i` is the first of that name. */
const firstNamed = (settings: readonly SettingRead[], i: number, name: string) => settings.every((t, j) => j >= i || t.name !== name)

/** Whether the template names the group `group` for some setting. */
const named = (settings: readonly SettingRead[], group: string | null) => settings.some((s) => s.group === group)

/** Whether the template first names the group `a` before it first names `b`. */
const groupFirstBefore = (settings: readonly SettingRead[], a: string | null, b: string | null) =>
  named(settings, b) && (!named(settings, a) || settings.some((s, j) => s.group === a && settings.every((t, k) => t.group !== b || j < k)))

/** Whether the setting called `a` stands before the one called `b` in the template's order. */
const settingBefore = (settings: readonly SettingRead[], a: string, b: string) =>
  settings.some((s) => s.name === b) &&
  (!settings.some((s) => s.name === a) || settings.some((s, j) => s.name === a && settings.some((t, k) => t.name === b && j < k)))

export const settingsShownSpec = spec<(settings: readonly SettingRead[], show: SettingsShow) => SettingsShownList>({
  requires: ({ input: [settings] }) => settings.every((s, i) => firstNamed(settings, i, s.name)),
  ensures: {
    totalIsEveryDeclared: {
      description: "M is every setting the template declares",
      condition: ({ input: [settings], output }) => output.total === settings.length,
    },
    eachUnderItsGroup: {
      description: "A name shown under a heading is a setting the template puts in that group",
      condition: ({ input: [settings], output }) =>
        output.groups.every((g) => g.names.every((n) => settings.some((s) => s.name === n && s.group === g.group))),
    },
    eachHeadingOnce: {
      description: "A group is one heading",
      condition: ({ output }) => output.groups.every((g, i) => output.groups.every((h, j) => h.group !== g.group || j >= i)),
    },
    groupsInFirstNamedOrder: {
      description: "The groups come in the order the template first names each",
      condition: ({ input: [settings], output }) =>
        output.groups.every((g, i) => {
          const before = output.groups.at(i - 1)
          return i === 0 || before === undefined || g.group === null || groupFirstBefore(settings, before.group, g.group)
        }),
    },
    ungroupedLast: {
      description: "The settings of no group come after every group",
      condition: ({ output }) => output.groups.every((g, i) => g.group !== null || i === output.groups.length - 1),
    },
    namesInTemplateOrder: {
      description: "Under a heading, the settings come in the template's order",
      condition: ({ input: [settings], output }) =>
        output.groups.every((g) =>
          g.names.every((n, i) => {
            const before = g.names.at(i - 1)
            return i === 0 || before === undefined || settingBefore(settings, before, n)
          }),
        ),
    },
    flatWithoutGroups: {
      description: "A template that names no group reads as one flat list, under no heading",
      condition: ({ input: [settings], output }) =>
        settings.every((s) => s.group === null) ? output.groups.every((g) => g.group === null) && output.groups.length <= 1 : true,
    },
  },
})

export type SettingsShown = Implementation<typeof settingsShownSpec>

export type HireRead = { readonly at: string; readonly agent: string }

export type HireRow = { readonly at: string; readonly agent: string; readonly template: string | null; readonly yours: boolean }

/** The agent `hires` names for the step `at`, null where it names none. */
const agentIn = (hires: readonly HireRead[], at: string) => hires.find((h) => h.at === at)?.agent ?? null

/** Whether `hires` hires into the step `at`. */
const hiresInto = (hires: readonly HireRead[], at: string) => hires.some((h) => h.at === at)

/** Whether no hire before the place `i` in `hires` is of the step `at`: the hire at `i` is the first of that step. */
const firstHire = (hires: readonly HireRead[], i: number, at: string) => hires.every((g, j) => j >= i || g.at !== at)

/** Whether the step `a` stands before the step `b` in `hires`. */
const hireBefore = (hires: readonly HireRead[], a: string, b: string) =>
  hiresInto(hires, b) && (!hiresInto(hires, a) || hires.some((g, j) => g.at === a && hires.some((h, k) => h.at === b && j < k)))

export const hiresOfSpec = spec<(template: readonly HireRead[], factory: readonly HireRead[]) => readonly HireRow[]>({
  requires: ({ input: [template, factory] }) =>
    template.every((h, i) => firstHire(template, i, h.at)) && factory.every((h, i) => firstHire(factory, i, h.at)),
  ensures: {
    everyStepOnce: {
      description: "Every step either the template or the factory hires into is one row",
      condition: ({ input: [template, factory], output }) =>
        [...template, ...factory].every((h) => output.some((r) => r.at === h.at)) &&
        output.every((r, i) => output.every((q, j) => i === j || q.at !== r.at)),
    },
    noOtherStep: {
      description: "A row is a step the template or the factory hires into",
      condition: ({ input: [template, factory], output }) => output.every((r) => hiresInto(template, r.at) || hiresInto(factory, r.at)),
    },
    theFactoryDoesIt: {
      description: "The factory's hire does the step where it names one, the template's otherwise",
      condition: ({ input: [template, factory], output }) =>
        output.every((r) => r.agent === (agentIn(factory, r.at) ?? agentIn(template, r.at))),
    },
    theTemplatesHireKept: {
      description: "Each row keeps the agent the template hires, null where it hires none",
      condition: ({ input: [template], output }) => output.every((r) => r.template === agentIn(template, r.at)),
    },
    yoursExactlyWhereItDiffers: {
      description: "A row is yours exactly where the factory hires another agent than the template does",
      condition: ({ input: [, factory], output }) =>
        output.every((r) => r.yours === (agentIn(factory, r.at) !== null && agentIn(factory, r.at) !== r.template)),
    },
    templateOrderFirst: {
      description: "The template's steps come first, in its order, then the factory's own, in its order",
      condition: ({ input: [template, factory], output }) =>
        output.every((r, i) => {
          const before = output.at(i - 1)
          if (i === 0 || before === undefined) return true
          if (hiresInto(template, r.at)) return hiresInto(template, before.at) && hireBefore(template, before.at, r.at)
          return hiresInto(template, before.at) || hireBefore(factory, before.at, r.at)
        }),
    },
  },
})

export type HiresOf = Implementation<typeof hiresOfSpec>

/** Whether the factory changed `s`: it holds a value, and the value is not the default. */
const isChanged = (s: SettingRead) => s.value !== null && s.value !== s.fallback

/** The settings shown under their headings, the groups in the order the template first names them, the ungrouped last. */
export const settingsShown: SettingsShown = (settings, show) => {
  const everyOne = show === "all" || !settings.some(isChanged)
  const heading = (group: string | null) => {
    const names = settings.flatMap((s) => (s.group === group && (everyOne || isChanged(s)) ? [s.name] : []))
    const atDefault = settings.flatMap((s) => (s.group === group && !isChanged(s) ? [s] : [])).length
    return names.length > 0 ? [{ group, names, atDefault }] : []
  }
  const firsts = settings.flatMap((s, i) => (s.group !== null && settings.every((t, j) => j >= i || t.group !== s.group) ? [s.group] : []))
  const groups = [...firsts.flatMap((group) => heading(group)), ...heading(null)]
  return { total: settings.length, changed: settings.flatMap((s) => (isChanged(s) ? [s] : [])).length, groups }
}

/** Who does each step: the template's steps in its order, then the factory's own, the factory's hire done where it names one. */
export const hiresOf: HiresOf = (template, factory) =>
  [...template, ...factory.filter((f) => !hiresInto(template, f.at))].map((h) => {
    const own = agentIn(factory, h.at)
    const theirs = agentIn(template, h.at)
    return { at: h.at, agent: own ?? h.agent, template: theirs, yours: own !== null && own !== theirs }
  })
