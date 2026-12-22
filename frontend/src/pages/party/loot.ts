// Who gets what: one row per thing only one character can have, that several want or somebody has called
import type { Build, Conflict, ItemOption } from '../../api'
import { HAIR, hasHair } from '../../party'

export interface LootRow { key: string; name: string; acts: string[]; wants: { index: number; gain?: number }[]; owner: number | null; settled: boolean }

export const isLoot = (c: Conflict) => c.kind === 'shared' || c.item === HAIR
export const contestedCount = (conflicts: Conflict[]) => new Set(conflicts.filter(isLoot).map((c) => c.item)).size

export function lootRows(party: Build[], conflicts: Conflict[], items: Map<string, ItemOption>, act: string): LootRow[] {
  const claimant = (key: string) => { const i = party.findIndex((b) => b.claims.includes(key)); return i < 0 ? null : i }
  const rows = new Map<string, LootRow>()
  const row = (key: string) => {
    const found = rows.get(key) ?? { key, name: items.get(key)?.name ?? key, acts: [], wants: [], owner: claimant(key), settled: true }
    rows.set(key, found)
    return found
  }
  for (const c of conflicts.filter((c) => c.kind === 'shared')) {
    const r = row(c.item)
    r.settled = false
    if (!r.acts.includes(c.act)) r.acts.push(c.act)
    for (const name of c.members) {
      const index = party.findIndex((b) => b.name === name)
      const want = r.wants.find((w) => w.index === index)
      // What the item adds at the act shown, or else at the first act it is contested
      if (!want) r.wants.push({ index, gain: c.gains[name] })
      else if (c.act === act && name in c.gains) want.gain = c.gains[name]
    }
  }
  for (const key of new Set(party.flatMap((b) => b.claims))) if (key !== HAIR) {
    const r = row(key)
    if (!r.wants.some((w) => w.index === r.owner)) r.wants.push({ index: r.owner! })
  }
  const holders = party.flatMap((b, i) => (hasHair(b) ? [i] : []))
  const hair: LootRow = { key: HAIR, name: "Auntie Ethel's Hair", acts: ['1'], wants: holders.map((index) => ({ index })), owner: claimant(HAIR) ?? (holders.length === 1 ? holders[0] : null),
    settled: !conflicts.some((c) => c.item === HAIR) }
  return [...rows.values()].sort((a, b) => Number(a.settled) - Number(b.settled) || (a.acts[0] ?? '9').localeCompare(b.acts[0] ?? '9')).concat(hair)
}

// The same problem in several acts (a story choice, an item two characters keep wearing) is listed once
export function grouped(conflicts: Conflict[]) {
  const out: { c: Conflict; acts: string[] }[] = []
  for (const c of conflicts) {
    const same = out.find((g) => g.c.message === c.message)
    if (same) same.acts.push(c.act)
    else out.push({ c, acts: [c.act] })
  }
  return out
}
