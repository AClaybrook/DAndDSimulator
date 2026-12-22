// The BG3 party and the fight rules, kept in the browser and shared by every page: the same act, difficulty, buffs and enemy are behind
// the numbers on the Builds page, the Party page and the map, so a build never has two different damages
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Build, Enemy, Fight, ItemOption } from './api'
import { buildName } from './format'
import { uid, uniqueName } from './store'

export const ACTS = ['1', '2', '3']
export const HAIR = 'hag_hair' // bg3.build.HAIR: Auntie Ethel's Hair, claimed like an item

interface Rules { honour: boolean; scenario: string }

interface PartyState extends Rules {
  party: Build[]
  selected: number
  act: string
  enemies: number // Damage summed over this many enemies (area spells, auras)
  enemy: Enemy | null // null: each act's typical enemy
  attackBonus: number | null // The enemy's attack bonus for hit chances, null: its own
  together: boolean // Damage with the synergies the party sets up every fight (a Resonance Stone, Reverberation)
  collected: string[] // Map: party items already picked up
  setParty: (party: Build[]) => void
  select: (index: number) => void
  add: (build: Build) => void
  replace: (index: number, build: Build) => void
  swap: (index: number, build: Build) => void
  remove: (index: number) => void
  update: (index: number, change: (build: Build) => Build) => void
  give: (key: string, index: number | null) => void
  setRules: (rules: Partial<Rules>) => void
  setAct: (act: string) => void
  setEnemies: (n: number) => void
  setEnemy: (enemy: Enemy | null) => void
  setAttackBonus: (bonus: number | null) => void
  setTogether: (on: boolean) => void
  toggleCollected: (key: string) => void
}

// A build under the shared rules. They travel inside every party build, so whatever is asked about one is answered under the same rules
export function stamp(build: Build, { honour, scenario }: Rules): Build {
  const { honour_mode: _old, ...toggles } = build.character?.toggles ?? {}
  return { ...build, honour, scenario, claims: build.claims ?? [], player: build.player ?? '', character: build.character ? { ...build.character, toggles } : build.character }
}

const withId = (b: Build): Build => ({ ...b, uid: b.uid ?? uid() })

export const useParty = create<PartyState>()(
  persist(
    (set) => ({
      party: [],
      selected: 0,
      act: '3',
      honour: true,
      scenario: 'reliable',
      enemies: 1,
      enemy: null,
      attackBonus: null,
      together: false,
      collected: [],
      setParty: (party) => set((s) => ({ party: party.map((b) => withId(stamp({ ...b, name: buildName(b.name) }, s))), selected: 0 })),
      select: (index) => set({ selected: index }),
      add: (build) => set((s) => ({
        party: [...s.party, withId({ ...stamp(build, s), uid: undefined, name: uniqueName(buildName(build.name), s.party.map((b) => b.name)) })],
        selected: s.party.length,
      })),
      replace: (index, build) => set((s) => ({ party: s.party.map((b, i) => (i === index ? withId({ ...stamp(build, s), uid: b.uid }) : b)) })),
      // Another build for the same player: who plays it and what they called stay
      swap: (index, build) => set((s) => ({
        party: s.party.map((b, i) => (i === index
          ? { ...stamp(build, s), uid: b.uid, player: b.player, claims: b.claims, name: uniqueName(buildName(build.name), s.party.filter((_, j) => j !== i).map((x) => x.name)) } : b)),
        selected: index,
      })),
      remove: (index) => set((s) => ({ party: s.party.filter((_, i) => i !== index), selected: Math.max(0, Math.min(s.selected, s.party.length - 2)) })),
      update: (index, change) => set((s) => ({ party: s.party.map((b, i) => (i === index ? change(b) : b)) })),
      give: (key, index) => set((s) => ({ party: s.party.map((b, i) => claim(b, key, i === index)) })),
      setRules: (rules) => set((s) => {
        const next = { honour: s.honour, scenario: s.scenario, ...rules }
        return { ...next, party: s.party.map((b) => stamp(b, next)) }
      }),
      setAct: (act) => set({ act }),
      setEnemies: (enemies) => set({ enemies }),
      setEnemy: (enemy) => set({ enemy }),
      setAttackBonus: (attackBonus) => set({ attackBonus }),
      setTogether: (together) => set({ together }),
      toggleCollected: (key) => set((s) => ({ collected: s.collected.includes(key) ? s.collected.filter((k) => k !== key) : [...s.collected, key] })),
    }),
    {
      name: 'bg3-party',
      version: 2,
      // Version 1 had no shared rules: its builds get them, and the synergies switch starts off so both pages show the same number
      migrate: (old) => {
        const state = old as PartyState
        const rules = { honour: true, scenario: 'reliable' }
        return { ...state, ...rules, act: '3', enemy: null, together: false, party: (state.party ?? []).map((b) => stamp({ ...b, name: buildName(b.name) }, rules)) }
      },
    },
  ),
)

// What the server needs to know about the fight besides the builds
export function useFight(): Fight {
  const { enemy, attackBonus, enemies, together } = useParty()
  return { enemy, attackBonus, enemies, together }
}

// Gear at an act: later acts keep earlier items until a slot is changed (mirrors bg3.build.equipment_at)
export function equipmentAt(build: Build, act: string): Record<string, string> {
  const gear: Record<string, string> = {}
  for (const a of ACTS.slice(0, ACTS.indexOf(act) + 1)) Object.assign(gear, build.equipment[a] ?? {})
  return Object.fromEntries(Object.entries(gear).filter(([, v]) => v))
}

export const hasHair = (b: Build) => Object.values(b.character?.boons ?? {}).some(Boolean)

// Auntie Ethel's Hair is worth most on an odd score, so it goes on the highest one, odd before even
function hairAbility(b: Build) {
  const total = (s: string) => (b.character?.scores[s] ?? 8) + (b.character?.bonus[s] ?? 0)
  const abilities = Object.keys(b.character?.scores ?? {}).filter((s) => total(s) >= 14)
  return abilities.sort((x, y) => total(y) % 2 - total(x) % 2 || total(y) - total(x))[0] ?? 'charisma'
}

function claim(b: Build, key: string, mine: boolean): Build {
  const claims = b.claims.filter((k) => k !== key)
  const out = { ...b, claims: mine ? [...claims, key] : claims }
  if (key !== HAIR || !b.character) return out
  const boons = !mine ? {} : hasHair(b) ? b.character.boons : { [hairAbility(b)]: 1 }
  return { ...out, character: { ...b.character, boons } }
}

export interface Clash { key: string; name: string; acts: string[]; who: string[] }

// One of a kind things a build wants that the party wears or has called (mirrors bg3.party.party_conflicts)
export function clashes(build: Build, party: Build[], items: Map<string, ItemOption>): Clash[] {
  const found = new Map<string, Clash>()
  const note = (key: string, name: string, act: string, who: string) => {
    const clash = found.get(key) ?? { key, name, acts: [], who: [] }
    if (!clash.acts.includes(act)) clash.acts.push(act)
    if (!clash.who.includes(who)) clash.who.push(who)
    found.set(key, clash)
  }
  for (const other of party) {
    for (const act of ACTS) {
      const theirs = new Set([...Object.values(equipmentAt(other, act)), ...other.claims])
      for (const key of new Set(Object.values(equipmentAt(build, act)))) {
        const item = items.get(key)
        if (item?.unique && theirs.has(key)) note(key, item.name, act, other.name)
      }
      if (hasHair(build) && (hasHair(other) || other.claims.includes(HAIR))) note(HAIR, "Auntie Ethel's Hair", act, other.name)
    }
  }
  return [...found.values()]
}
