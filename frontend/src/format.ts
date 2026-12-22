// Formatting helpers shared by pages (kept out of component files so fast refresh works)
import type { Build, PlannerOptions, Value } from './api'

export const formatValue = (v: Value) =>
  typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(2)) : Array.isArray(v) ? v.join(', ') : String(v ?? '')

// Layout shared by the charts drawn in the browser: a legend under the plot. Colours come from the theme (components/Plot)
export function chartLayout(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { legend: { orientation: 'h', y: -0.18 }, ...extra }
}

// Moves labels apart so names at the ends of lines don't sit on top of each other: in order, each at least minGap above the one before
export function spread(values: number[], minGap: number): number[] {
  const out = [...values]
  let last = -Infinity
  for (const [v, i] of values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0])) {
    out[i] = Math.max(v, last + minGap)
    last = out[i]
  }
  return out
}

export const capital = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`

// Builds imported from the build doc carry its numbering ('23. Eldritch Blast Sorlock')
export const buildName = (name: string) => name.replace(/^\d+\.\s+/, '')

// A name short enough for a chart or a chip: 'Light Cleric: Spirit Guardians + ...' -> 'Light Cleric'
export function shortName(name: string, most = 22) {
  const s = buildName(name).split(' (')[0].split(':')[0]
  return s.length > most ? `${s.slice(0, most - 1)}…` : s
}

// Who a party member is to the players: the player when there is one
export const memberLabel = (b: Build) => b.player || shortName(b.name)

export const signed = (v: number, digits = 1) => `${v >= 0 ? '+' : ''}${v.toFixed(digits)}`

export function classLine(build: Build, options: PlannerOptions) {
  const classes = (build.character as { classes?: [string, string, number][] } | null)?.classes
  if (classes?.length) return classes.map(([c, sub, n]) => `${capital(c)} ${n}${sub ? ` (${sub})` : ''}`).join(' / ')
  return options.presets.find((p) => p.key === build.preset)?.label ?? build.preset
}

// Saves text as a file in the browser's downloads
export function download(filename: string, text: string, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = Object.assign(document.createElement('a'), { href: url, download: filename })
  link.click()
  URL.revokeObjectURL(url)
}

const csvCell = (v: unknown) => {
  const text = Array.isArray(v) ? v.join('; ') : String(v ?? '')
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export const toCsv = (columns: string[], rows: unknown[][]) => [columns, ...rows].map((r) => r.map(csvCell).join(',')).join('\n')

export const fileName = (title: string) => `${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'table'}.csv`
