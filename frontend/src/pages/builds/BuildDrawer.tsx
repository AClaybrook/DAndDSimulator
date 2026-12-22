import { Badge, Drawer, Group, SimpleGrid, Stack, Table, Text, Tooltip } from '@mantine/core'
import { useQueries } from '@tanstack/react-query'
import { bg3, type PlannerOptions } from '../../api'
import { StyleBadges } from '../../components/FightBar'
import { Disclosure, Stat } from '../../components/Layout'
import { Plot } from '../../components/Plot'
import { chartLayout, classLine, memberLabel, shortName } from '../../format'
import { useItems } from '../../options'
import { ACTS, equipmentAt, useFight, useParty } from '../../party'
import { colorAt, useColors } from '../../theme'
import { AddButton } from './BuildCard'
import type { Row } from './rows'

const GEAR: Record<string, string> = { max_damage: 'Gear searched for damage', max_ac: 'Gear searched for armour class', best_score: 'Gear searched for overall score', saved: 'What-if' }

export function BuildDrawer({ row, options, onClose }: { row: Row | null; options: PlannerOptions; onClose: () => void }) {
  return (
    <Drawer opened={row !== null} onClose={onClose} position="right" size="lg" title={row && <Text fw={650} fz="lg">{row.label}</Text>}>
      {row && <Detail row={row} options={options} />}
    </Drawer>
  )
}

function Detail({ row, options }: { row: Row; options: PlannerOptions }) {
  const { party, act } = useParty()
  const items = useItems(options)
  const contested = new Map(row.clash.map((c) => [c.key, c]))
  const who = (names: string[]) => names.map((n) => { const b = party.find((x) => x.name === n); return b ? memberLabel(b) : n }).join(', ')
  const slots = options.slots.filter((s) => ACTS.some((a) => equipmentAt(row.build, a)[s.key]))
  const areas = [...new Set(Object.values(row.area[act] ?? {}))]
  return (
    <Stack gap="md">
      <div>
        <Text size="sm" c="dimmed">{classLine(row.build, options)}</Text>
        {row.tagline && <Text mt={4}>{row.tagline}</Text>}
        <Group gap={6} mt="xs"><StyleBadges styles={row.styles} />{GEAR[row.variant] && <Badge size="xs" variant="outline" tt="none">{GEAR[row.variant]}</Badge>}</Group>
      </div>
      {row.source !== 'Your party' && (row.inParty ? <Badge variant="light" color="teal">In your party</Badge> : <AddButton build={row.build} />)}
      <SimpleGrid cols={3} spacing="xs">
        {ACTS.map((a) => (
          <Stat key={a} label={`Act ${a}`} value={row.d[a].toFixed(0)} detail={`AC ${row.ac[a]} · #${row.rank[a]}`} color={a === act ? 'var(--mantine-color-violet-5)' : undefined} />
        ))}
      </SimpleGrid>
      {row.build.carried.some((c) => /resonance stone/i.test(c)) && (
        <Text size="sm" c="dimmed">From Act 2 it carries the Resonance Stone, so enemies close by take double psychic damage. So do allies: mind who stands next to it.</Text>
      )}
      {row.clash.length > 0 && (
        <div>
          <Text fw={600} size="sm" mb={4}>Your party wants the same things</Text>
          {row.clash.map((c) => (
            <Text key={c.key} size="sm"><Text span c="orange">{c.name}</Text> <Text span c="dimmed">· {who(c.who)}, Act {c.acts.join(', ')}</Text></Text>
          ))}
        </div>
      )}
      {row.changes && <div><Text fw={600} size="sm" mb={4}>Changes from the build</Text><Text size="sm">{row.changes}</Text></div>}
      <div>
        <Disclosure title="Gear by act" hint={slots.length ? undefined : 'None planned: play it with what you find'} defaultOpen={slots.length > 0}>
          <Table.ScrollContainer minWidth={460}>
            <Table fz="xs" verticalSpacing={5}>
              <Table.Thead><Table.Tr><Table.Th w={90}>Slot</Table.Th>{ACTS.map((a) => <Table.Th key={a}>Act {a}</Table.Th>)}</Table.Tr></Table.Thead>
              <Table.Tbody>
                {slots.map((s) => (
                  <Table.Tr key={s.key}>
                    <Table.Td c="dimmed">{s.label}</Table.Td>
                    {ACTS.map((a, i) => {
                      const key = equipmentAt(row.build, a)[s.key]
                      const kept = i > 0 && key && equipmentAt(row.build, ACTS[i - 1])[s.key] === key
                      const item = items.get(key)
                      return (
                        <Table.Td key={a} c={contested.get(key)?.acts.includes(a) ? 'orange' : kept ? 'dimmed' : undefined}>
                          <Tooltip label={item?.title} disabled={!item?.title} multiline w={320} openDelay={300}><span>{kept ? '″' : item?.name ?? key ?? ''}</span></Tooltip>
                        </Table.Td>
                      )
                    })}
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Disclosure>
        <Disclosure title="Groups and other buffs" hint="against 1 to 4 enemies, by how much help it gets"><ByBuffs row={row} options={options} /></Disclosure>
        <Disclosure title="How it's played">
          <Stack gap={4}>
            {row.build.character && <Text size="sm">{options.builder.routines.find((r) => r.value === row.build.character?.routine)?.label}{row.build.character.spell ? `, ${row.build.character.spell}` : ''}
              {row.build.character.feats.length ? `. Feats: ${row.build.character.feats.filter(Boolean).join(', ')}` : ''}</Text>}
            {ACTS.map((a) => <Text key={a} size="sm"><Text span c="dimmed">Act {a}, level {row.levels[a]}:</Text> {row.advantage_source[a] ? `advantage from ${row.advantage_source[a]}` : 'no advantage of its own'}</Text>)}
            {areas.length > 0 && <Text size="sm">Against groups it uses {areas.join(', ')}</Text>}
            <Text size="xs" c="dimmed">{row.source}</Text>
          </Stack>
        </Disclosure>
      </div>
    </Stack>
  )
}

// The same build with no help up to everything lined up, at the act the page is on
function ByBuffs({ row, options }: { row: Row; options: PlannerOptions }) {
  const { act, honour } = useParty()
  const fight = useFight()
  const colors = useColors()
  const shown = options.scenarios.filter((s) => ['plain', 'planned', 'reliable', 'nova', 'best'].includes(s.key))
  const answers = useQueries({ queries: shown.map((s) => ({
    queryKey: ['build', row.fingerprint, honour, s.key, fight.enemy, fight.attackBonus],
    queryFn: () => bg3.catalogue({ honour, scenario: s.key }, fight, { party: [{ ...row.build, variants: [] }] }),
  })) })
  const figure = {
    data: shown.map((s, i) => ({ type: 'scatter', mode: 'lines+markers', name: s.label, x: [1, 2, 3, 4], y: answers[i].data?.[0]?.damage[act] ?? [],
      line: { color: colorAt(colors, i), width: 2 }, marker: { size: 8, color: colorAt(colors, i) }, hovertemplate: `${s.label}: %{y:.1f}<extra></extra>` })),
    layout: chartLayout({ hovermode: 'x unified', xaxis: { title: { text: `Enemies in reach, Act ${act}` }, dtick: 1 }, yaxis: { title: { text: 'Damage per round' }, rangemode: 'tozero' },
      margin: { l: 50, r: 10, t: 10, b: 40 }, legend: { orientation: 'h', y: -0.3, font: { size: 11 } } }),
  }
  return <div aria-label={`${shortName(row.name)} by buffs`}><Plot figure={figure} height={300} /></div>
}
