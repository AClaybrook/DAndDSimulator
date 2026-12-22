import { Group, MultiSelect, Stack, Switch, Table, Text, Tooltip } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { bg3, type Evaluation, type MemberResult, type PlannerOptions } from '../../api'
import { Disclosure } from '../../components/Layout'
import { Plot } from '../../components/Plot'
import { buildName, chartLayout, shortName, spread } from '../../format'
import { ACTS, useFight, useParty } from '../../party'
import { colorAt, useColors } from '../../theme'

const MAX_LINES = 8 // One colour slot per line, so the party and the compared builds share eight

// The party's damage across the acts. The numbers themselves live on the party cards above; this is the picture and the detail behind them
export function DamageTab({ options, evaluation }: { options: PlannerOptions; evaluation: Evaluation | undefined }) {
  const { party, selected, act, enemies, together, setTogether, honour, scenario } = useParty()
  const fight = useFight()
  const colors = useColors()
  const narrow = useMediaQuery('(max-width: 48em)')
  // Builds from the catalogue drawn next to the party (dashed), under the same rules
  const [compare, setCompare] = useState<string[]>([])
  const catalogue = useQuery({
    queryKey: ['builds', honour, scenario, fight.enemy, fight.attackBonus, false], queryFn: () => bg3.catalogue({ honour, scenario }, fight, { examples: true }),
    enabled: compare.length > 0, placeholderData: (p) => p, staleTime: Infinity,
  })
  // With the synergies the party sets up every fight, or each character on their own
  const synergies = evaluation?.synergies ?? {}
  const anySynergy = ACTS.some((a) => synergies[a]?.length)
  const dmg = (m: MemberResult, a: string) => (together ? m.acts[a].together : m.acts[a].damage)[enemies - 1]
  const members = evaluation?.members ?? []
  const lines = [
    ...members.map((m, i) => ({ name: m.name, slot: i, y: ACTS.map((a) => dmg(m, a)), dash: undefined as string | undefined, width: i === selected ? 3.5 : 2,
      note: ACTS.map((a) => { const alone = m.acts[a].damage[enemies - 1]; return together && dmg(m, a) - alone > 0.05 ? `, ${alone.toFixed(1)} alone` : '' }) })),
    ...compare.flatMap((name, i) => {
      const row = catalogue.data?.find((r) => r.name === name)
      return row ? [{ name: buildName(name), slot: party.length + i, y: ACTS.map((a) => row.damage[a][enemies - 1]), dash: 'dash', width: 2, note: ACTS.map(() => '') }] : []
    }),
  ]
  const top = Math.max(1, ...lines.flatMap((l) => l.y))
  // A name at the end of each line while there are few enough to read; with more, the legend names them
  const labels = lines.length <= 4 && !narrow ? spread(lines.map((l) => l.y[2]), top * 0.075).map((y, k) => ({
    x: 'Act 3', y, xanchor: 'left', xshift: 8, showarrow: false, text: shortName(lines[k].name, 20), font: { size: 11, color: colorAt(colors, lines[k].slot) },
  })) : []
  const figure = {
    data: lines.map((l) => ({
      type: 'scatter', mode: 'lines+markers', name: l.name, x: ACTS.map((a) => `Act ${a}`), y: l.y, customdata: l.note, line: { color: colorAt(colors, l.slot), width: l.width, dash: l.dash },
      marker: { size: l.dash ? 6 : 8, color: colorAt(colors, l.slot) }, hovertemplate: `${l.name}: %{y:.1f}%{customdata}<extra></extra>`,
    })),
    layout: chartLayout({ margin: { l: 46, r: labels.length ? 130 : 12, t: 8, b: 30 }, hovermode: 'x unified', annotations: labels,
      shapes: !lines.length ? [] : [{ type: 'line', x0: `Act ${act}`, x1: `Act ${act}`, y0: 0, y1: 1, yref: 'paper', line: { color: 'rgba(140,140,160,0.45)', width: 1, dash: 'dot' }, layer: 'below' }],
      yaxis: { rangemode: 'tozero', title: { text: `Damage per round${enemies > 1 ? `, ${enemies} enemies` : ''}` } },
      showlegend: labels.length === 0 && lines.length > 1, legend: { orientation: 'h', y: -0.16, font: { size: 11 } } }),
  }
  const member = members[selected]
  return (
    <Stack gap="sm">
      <Plot figure={figure} height={lines.length > 4 ? 440 : 380} />
      <Group gap="sm" wrap="wrap" align="center">
        {anySynergy && (
          <Tooltip multiline w={300} label={<>{ACTS.filter((a) => synergies[a]?.length).map((a) => <div key={a}>Act {a}: {synergies[a].join(', ')}</div>)}<div>Off: only what each character sets up for themselves, like the Builds page.</div></>}>
            <div><Switch size="xs" label="Count what the party does for each other" checked={together} onChange={(e) => setTogether(e.currentTarget.checked)} /></div>
          </Tooltip>
        )}
        <MultiSelect size="xs" searchable clearable placeholder={compare.length ? undefined : 'Compare with other builds...'} data={options.examples.map((e) => ({ value: e.name, label: buildName(e.name) }))}
          style={{ flex: 1, minWidth: 220 }} value={compare} onChange={setCompare} maxValues={Math.max(MAX_LINES - party.length, 0)} aria-label="Compare with other builds" />
      </Group>
      {member && <Disclosure title="All-round score" hint={`${shortName(member.name)}: ${member.acts[act].score.toFixed(0)} of 100 in Act ${act}, survival and support included`}><ScoreView member={member} options={options} /></Disclosure>}
    </Stack>
  )
}

// The selected character's all round score: one stacked bar per act (each part's share of the 0-100 total), the numbers on demand
function ScoreView({ member, options }: { member: MemberResult; options: PlannerOptions }) {
  const colors = useColors()
  const parts = Object.keys(options.partLabels)
  const weightSum = parts.reduce((n, p) => n + options.scoreWeights[p], 0)
  const acts = [...ACTS].reverse() // Plotly draws the first category at the bottom
  const figure = {
    data: parts.map((part, i) => ({
      type: 'bar', orientation: 'h', name: options.partLabels[part], y: acts.map((a) => `Act ${a}`),
      x: acts.map((a) => (member.acts[a].scoreParts[part] * options.scoreWeights[part]) / weightSum),
      marker: { color: colorAt(colors, i), line: { color: 'rgba(0,0,0,0)', width: 0 } },
      customdata: acts.map((a) => [member.acts[a].scoreParts[part], options.scoreWeights[part], member.acts[a].scoreNotes[part]]),
      hovertemplate: `${options.partLabels[part]}: %{customdata[0]} of 100, weight %{customdata[1]}<br>%{customdata[2]}<extra></extra>`,
    })),
    layout: chartLayout({ barmode: 'stack', bargap: 0.35, margin: { l: 44, r: 40, t: 4, b: 28 }, xaxis: { range: [0, 100], dtick: 25 },
      legend: { orientation: 'h', y: -0.28, font: { size: 11 }, traceorder: 'normal' },
      annotations: acts.map((a) => ({ x: member.acts[a].score, y: `Act ${a}`, text: `<b>${member.acts[a].score.toFixed(0)}</b>`, showarrow: false, xanchor: 'left', xshift: 6 })) }),
  }
  return (
    <Stack gap="xs">
      <Plot figure={figure} height={260} />
      <Disclosure title="The numbers">
        <Table fz="xs" className="numeric">
          <Table.Thead><Table.Tr><Table.Th />{ACTS.map((a) => <Table.Th key={a}>Act {a} · level {member.acts[a].level}</Table.Th>)}</Table.Tr></Table.Thead>
          <Table.Tbody>
            <Table.Tr><Table.Td fw={700}>Total</Table.Td>{ACTS.map((a) => <Table.Td key={a} fw={700}>{member.acts[a].score.toFixed(0)}</Table.Td>)}</Table.Tr>
            {parts.map((part) => (
              <Table.Tr key={part}>
                <Table.Td c="dimmed">{options.partLabels[part]} <Text span size="10px">×{options.scoreWeights[part]}</Text></Table.Td>
                {ACTS.map((a) => <Table.Td key={a}><Tooltip label={member.acts[a].scoreNotes[part]} multiline w={260}><span>{member.acts[a].scoreParts[part]}</span></Tooltip></Table.Td>)}
              </Table.Tr>
            ))}
            <Table.Tr>
              <Table.Td c="dimmed">Armour class</Table.Td>
              {ACTS.map((a) => (
                <Table.Td key={a}>
                  <Tooltip multiline w={300} label={member.acts[a].acParts.map((p) => `${p.source} ${p.value}`).join(' + ')}>
                    <span>{member.acts[a].ac} · hit {Math.round(100 * member.acts[a].hitChance)}%</span>
                  </Tooltip>
                </Table.Td>
              ))}
            </Table.Tr>
            {ACTS.some((a) => member.acts[a].saves.length > 0) && (
              <Table.Tr>
                <Table.Td c="dimmed">Spell saves the enemy fails</Table.Td>
                {ACTS.map((a) => (
                  <Table.Td key={a}>
                    {member.acts[a].saves.map((s) => (
                      <div key={s.name}>{s.name}: {s.stat.slice(0, 3).toUpperCase()} DC {s.dc} · {Math.round(100 * s.fail)}%{s.disadvantage ? ' (disadv.)' : ''}</div>
                    ))}
                  </Table.Td>
                ))}
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      </Disclosure>
    </Stack>
  )
}
