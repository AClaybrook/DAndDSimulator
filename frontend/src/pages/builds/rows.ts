// A catalogue row with everything the Builds page shows about it under the current rules
import type { CatalogueRow, ItemOption, Build } from '../../api'
import { buildName } from '../../format'
import { ACTS, clashes, type Clash } from '../../party'

export const OWN = 'Your party'

export type Row = CatalogueRow & {
  label: string
  d: Record<string, number> // Act: damage against the chosen number of enemies
  rank: Record<string, number>
  share: Record<string, number> // Act: damage as a share of the best build's, 0 to 1
  overall: number // Average share over the acts, 0 to 100
  clash: Clash[]
  inParty: boolean
}

export function ranked(rows: CatalogueRow[], enemies: number, party: Build[], items: Map<string, ItemOption>): Row[] {
  const damage = (r: CatalogueRow, a: string) => r.damage[a][enemies - 1]
  const best = Object.fromEntries(ACTS.map((a) => [a, Math.max(1e-9, ...rows.map((r) => damage(r, a)))]))
  const rank: Record<string, Record<string, number>> = {}
  for (const a of ACTS) [...rows].sort((x, y) => damage(y, a) - damage(x, a)).forEach((r, i) => { (rank[r.key] ??= {})[a] = i + 1 })
  return rows.map((r) => {
    const label = buildName(r.name)
    const inParty = r.source !== OWN && party.some((b) => b.name === label)
    const share = Object.fromEntries(ACTS.map((a) => [a, damage(r, a) / best[a]]))
    return {
      ...r, label, inParty, share, rank: rank[r.key], d: Object.fromEntries(ACTS.map((a) => [a, damage(r, a)])),
      overall: Math.round((100 * ACTS.reduce((t, a) => t + share[a], 0)) / ACTS.length),
      clash: r.source === OWN || inParty ? [] : clashes(r.build, party, items),
    }
  })
}

export interface Filters { search: string; styles: string[]; classes: string[]; noClash: boolean }

export function matches(r: Row, f: Filters) {
  const words = f.search.toLowerCase().split(/\s+/).filter(Boolean)
  const text = `${r.label} ${r.tagline} ${r.styles.join(' ')} ${(r.build.character?.classes ?? []).flat().join(' ')} ${Object.keys(r.classes).join(' ')}`.toLowerCase()
  return words.every((w) => text.includes(w)) && f.styles.every((s) => r.styles.includes(s)) && f.classes.every((c) => c in r.classes) && (!f.noClash || r.clash.length === 0)
}
