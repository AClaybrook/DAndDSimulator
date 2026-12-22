// Typed calls to the FastAPI backend (api/main.py). The shapes come from the backend's own schema (api-types.ts is generated from
// api/schemas.py); only the simulator's characters, attacks and enemy are declared here, as open records the editor fills field by field
import type * as T from './api-types'

export type {
  ActResult, Advice, CatalogueRow, Conflict, DistributionChart, Evaluation, Expected, Headline, ItemOption, LeaderboardEntry, LinesChart, MapData,
  MapPoint, MemberResult, Deconflict, DeconflictStep, PartyAnalysis, PartyGear, PlannerOptions, Run, SimulationResult, SweepChart, Table, VariantRow,
} from './api-types'

export type Value = string | number | boolean | null | string[] | undefined
export type Attack = Record<string, Value> & { name: string; damage: string }
export type Character = Record<string, Value | Attack[]> & { name: string; level: number; attacks: Attack[]; uid?: string }
export type Enemy = Record<string, Value> & { name: string; armor_class: number; hit_points: number }

export type Options = Omit<T.SimulatorOptions, 'attackDefaults' | 'characterDefaults' | 'enemyDefaults'> & {
  attackDefaults: Attack; characterDefaults: Record<string, Value>; enemyDefaults: Enemy
}
export type Chart = T.DistributionChart | T.SweepChart | T.LinesChart
export type BuilderCharacter = T.BuilderCharacter
// A planner build; uid is the browser's own handle on it and never sent
export type Build = T.Build & { uid?: string }

export interface Settings {
  graph: string
  numRounds: number
  roundsPerFight: number
  sweepParameter: string
  ruleset: string
  randomSeed: boolean
}

async function request(path: string, body?: unknown): Promise<Response> {
  const response = await fetch(`/api${path}`, body === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`)
  return response
}

const call = async <T,>(path: string, body?: unknown): Promise<T> => (await request(path, body)).json() as Promise<T>

const simulation = (characters: Character[], enemy: Enemy, s: Settings) => ({
  characters, enemy, graph: s.graph, num_rounds: s.numRounds, rounds_per_fight: s.roundsPerFight,
  sweep_parameter: s.sweepParameter, ruleset: s.ruleset, seed: s.randomSeed ? null : 1,
})

// The backend ignores fields it doesn't know, so the client's uid can go along
export const api = {
  options: () => call<Options>('/simulator/options'),
  defaults: () => call<{ characters: Character[]; enemy: Enemy }>('/simulator/default'),
  preset: (preset: string, level: number, ruleset: string) => call<Character>('/simulator/preset', { preset, level, ruleset }),
  enemy: (value: string) => call<Enemy>(`/simulator/enemy?value=${encodeURIComponent(value)}`),
  template: (value: string, ability_stat: string, level: number, ruleset: string) =>
    call<Attack[]>('/simulator/template', { value, ability_stat, level, ruleset }),
  expected: (characters: Character[], enemy: Enemy, rounds_per_fight: number) =>
    call<T.Expected>('/simulator/expected', { characters, enemy, rounds_per_fight }),
  simulate: (characters: Character[], enemy: Enemy, s: Settings) => call<T.SimulationResult>('/simulator/simulate', simulation(characters, enemy, s)),
  // A copy of a character with one change (level up, Bless...), or why it can't be made
  variant: (character: Character, key: string) => call<{ character?: Character; problems?: string[] }>('/simulator/variant', { character, key }),
  // Raw simulated data as CSV text
  exportCsv: async (characters: Character[], enemy: Enemy, s: Settings, kind: string) =>
    (await request('/simulator/export', { ...simulation(characters, enemy, s), kind })).text(),
}

// ---------- BG3: builds, party, item maps

// The fight every BG3 number is about (party.ts): the enemy (null: each act's typical one), its attack bonus (null: its own), how many
// there are, and whether the party's synergies count
export interface Fight { enemy: Enemy | null; attackBonus: number | null; enemies: number; together: boolean }

const strip = (party: Build[]) => party.map(({ uid: _uid, ...b }) => b)
const foe = (f: Fight) => ({ enemy: f.enemy, attack_bonus: f.attackBonus })

export const bg3 = {
  options: () => call<T.PlannerOptions>('/planner/options'),
  // The build catalogue (or its gear found by search), or a party's builds and what-ifs, under one set of rules
  catalogue: (rules: { honour: boolean; scenario: string }, fight: Fight, which: { party?: Build[]; examples?: boolean; searched?: boolean }) =>
    call<T.CatalogueRow[]>('/builds', { ...rules, ...foe(fight), party: strip(which.party ?? []), examples: which.examples ?? false, searched: which.searched ?? false }),
  evaluate: (party: Build[], fight: Fight) => call<T.Evaluation>('/planner/evaluate', { party: strip(party), ...foe(fight) }),
  variants: (build: Build, party: Build[], fight: Fight) =>
    call<T.VariantRow[]>('/planner/variants', { build: strip([build])[0], party: strip(party), ...foe(fight), enemies: fight.enemies, synergies: fight.together }),
  frontier: (party: Build[], selected: number, act: string, skipTaken: boolean, fight: Fight) =>
    call<T.Frontier>('/planner/frontier', { build: strip([party[selected]])[0], act, party: strip(party), selected, skip_taken: skipTaken, ...foe(fight), enemies: fight.enemies, synergies: fight.together }),
  useVariant: (build: Build, index: number) => call<Build>('/planner/use-variant', { build: strip([build])[0], index }),
  kit: (party: Build[], selected: number, kit: string, act: string, skipTaken: boolean, onlyEmpty: boolean) =>
    call<T.KitResult>('/planner/kit', { party: strip(party), selected, kit, act, skip_taken: skipTaken, only_empty: onlyEmpty }),
  // The best gear a member can wear at the acts, from everything found by then (goal: damage, ac or score)
  bestGear: (party: Build[], selected: number, acts: string[], goal: string, weapons: boolean, skipTaken: boolean, keepUncounted: boolean, fight: Fight) =>
    call<T.BestGear>('/planner/best-gear', { party: strip(party), selected, acts, goal, weapons, skip_taken: skipTaken, keep_uncounted: keepUncounted,
      ...foe(fight), enemies: fight.enemies, synergies: fight.together }),
  // Settles the items several members wear: who keeps each one, and what the others wear instead
  deconflict: (party: Build[], fight: Fight) => call<T.Deconflict>('/planner/deconflict', { party: strip(party), ...foe(fight) }),
  party: (party: Build[], act: string, active: string[] | null, hitPoints: number, fight: Fight) =>
    call<T.PartyAnalysis>('/planner/party', { party: strip(party), act, active, hit_points: hitPoints, ...foe(fight) }),
  advice: (build: Build, party: Build[], act: string, slot: string, fight: Fight) =>
    call<T.Advice>('/planner/advice', { build: strip([build])[0], party: strip(party), act, slot, ...foe(fight), synergies: fight.together }),
  runs: () => call<T.Run[]>('/leaderboard/runs'),
  run: (id: number) => call<T.LeaderboardEntry[]>(`/leaderboard/runs/${id}`),
  saveRun: (party: Build[], label: string, withVariants: boolean) =>
    call<T.Saved>('/leaderboard/save', { party: strip(party), label, with_variants: withVariants }),
  importDoc: (source: string) => call<T.ImportResult>('/planner/import-doc', { source }),
  toSimulator: (party: Build[], act: string | null, selected: number | null) =>
    call<Character[]>('/planner/to-simulator', { party: strip(party), act, selected }),
  mapData: () => call<T.MapData>('/map/data'),
  partyGear: (party: Build[], act: string) => call<T.PartyGear[]>(`/map/party-gear?act=${act}`, { party: strip(party) }),
}
