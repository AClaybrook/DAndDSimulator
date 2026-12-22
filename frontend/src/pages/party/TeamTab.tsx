import { Checkbox, NumberInput, Stack, Table, Text, Tooltip } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { bg3, type PlannerOptions } from '../../api'
import { Section } from '../../components/Layout'
import { Plot } from '../../components/Plot'
import { chartLayout, memberLabel, shortName } from '../../format'
import { useFight, useParty } from '../../party'
import { colorAt, useColors } from '../../theme'

const TYPICAL_HP: Record<string, number> = { '1': 100, '2': 250, '3': 600 } // A boss-sized target for each act, to start from

// How the party works together at the act: how fast it kills, what helps whom, and which jobs nobody does
export function TeamTab({ options }: { options: PlannerOptions }) {
  const { party, act } = useParty()
  const fight = useFight()
  const colors = useColors()
  const [chosenHp, setHp] = useState<number | null>(null)
  const hp = chosenHp ?? TYPICAL_HP[act]
  const [active, setActive] = useState<string[] | null>(null)
  const [key] = useDebouncedValue(JSON.stringify({ party, act, hp, active, enemy: fight.enemy }), 300)
  const analysis = useQuery({
    queryKey: ['party', key], queryFn: () => bg3.party(party, act, active, hp, fight), placeholderData: (p) => p,
  })
  const a = analysis.data
  if (!a) return null
  const label = (name: string) => { const b = party.find((x) => x.name === name); return b ? memberLabel(b) : shortName(name) }
  const roles = Object.keys(options.roleLabels).filter((r) => options.coreRoles.includes(r) || a.roles.some((m) => r in m.roles))
  const chances = {
    data: [{ type: 'bar', x: a.fight.down_by_round.map((_, i) => i + 1), y: a.fight.down_by_round.map((p) => 100 * p), marker: { color: colorAt(colors, 2) },
      hovertemplate: 'Down by round %{x}: %{y:.0f}%<extra></extra>' }],
    layout: chartLayout({ margin: { l: 40, r: 10, t: 10, b: 35 }, yaxis: { range: [0, 100], title: { text: '% of fights' } }, xaxis: { title: { text: 'Enemy down by round' }, dtick: 1 } }),
  }
  return (
    <Stack gap="sm">
      <Section title={a.fight.median_round > a.fight.rounds ? `Still up after ${a.fight.rounds} rounds` : `Usually down in ${a.fight.median_round} ${a.fight.median_round === 1 ? 'round' : 'rounds'}`} padding="sm"
        actions={<NumberInput size="xs" w={130} leftSection={<Text size="10px">HP</Text>} value={hp} min={1} step={50} onChange={(v) => setHp(Number(v) || null)} aria-label="Enemy hit points" />}>
        <Text size="xs" c="dimmed">Everyone on one enemy with these hit points in Act {act}: the chance it is down by each round.</Text>
        <Plot figure={chances} height={200} />
      </Section>
      <Section title="Synergies" padding="sm">
        {a.synergies.length ? a.synergies.map((s) => (
          <Checkbox key={s.key} size="xs" checked={a.active.includes(s.key)}
            onChange={() => setActive(a.active.includes(s.key) ? a.active.filter((k) => k !== s.key) : [...a.active, s.key])}
            label={<Tooltip label={s.text} multiline w={360} openDelay={200}><span>{s.text.split(':')[0]}</span></Tooltip>} />
        )) : <Text size="xs" c="dimmed">No synergies at this act.</Text>}
        <Table fz="xs" className="numeric">
          <Table.Thead><Table.Tr><Table.Th>Damage per round</Table.Th><Table.Th>On their own</Table.Th><Table.Th>In this party</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>{a.damage.map((d) => <Table.Tr key={d.name}><Table.Td>{label(d.name)}</Table.Td><Table.Td>{d.alone.toFixed(1)}</Table.Td><Table.Td>{d.together.toFixed(1)}</Table.Td></Table.Tr>)}</Table.Tbody>
        </Table>
      </Section>
      <Section title="Roles" padding="sm">
        <Text size="xs" c={a.missing.length ? 'orange' : 'dimmed'}>{a.missing.length ? `Nobody covers: ${a.missing.map((r) => options.roleLabels[r]).join(', ')}` : 'Every job is covered'}</Text>
        <Table.ScrollContainer minWidth={360}><Table fz="xs">
          <Table.Thead><Table.Tr><Table.Th>Role</Table.Th>{a.roles.map((m) => <Table.Th key={m.name}>{label(m.name)}</Table.Th>)}</Table.Tr></Table.Thead>
          <Table.Tbody>
            {roles.map((r) => (
              <Table.Tr key={r}>
                <Table.Td c={a.missing.includes(r) ? 'orange' : undefined}>{options.roleLabels[r]}</Table.Td>
                {a.roles.map((m) => <Table.Td key={m.name}><Tooltip label={m.roles[r] ?? ''} disabled={!m.roles[r]}><span>{m.roles[r] ? '✓' : ''}</span></Tooltip></Table.Td>)}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table></Table.ScrollContainer>
        {a.overlaps.map((o) => <Text key={o} size="xs" c="dimmed">{o}</Text>)}
      </Section>
    </Stack>
  )
}
