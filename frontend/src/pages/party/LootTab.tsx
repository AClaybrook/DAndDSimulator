import { Anchor, Badge, Button, Group, Menu, Select, Stack, Table, Text, Tooltip } from '@mantine/core'
import { IconCheck, IconPlus, IconWand } from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import { bg3, type Conflict, type Deconflict, type DeconflictStep, type PlannerOptions } from '../../api'
import { Section } from '../../components/Layout'
import { memberLabel, shortName, signed } from '../../format'
import { useItems } from '../../options'
import { HAIR, useFight, useParty } from '../../party'
import { colorAt, useColors } from '../../theme'
import { grouped, isLoot, lootRows, type LootRow } from './loot'

// Who gets what: the things only one of you can have. Click a name to give it to them
export function LootTab({ options, conflicts }: { options: PlannerOptions; conflicts: Conflict[] }) {
  const { party, act, give } = useParty()
  const items = useItems(options)
  const rows = lootRows(party, conflicts, items, act)
  const others = grouped(conflicts.filter((c) => !isLoot(c)))
  return (
    <Stack gap="md">
      <Text size="xs" c="dimmed">Only one of you can have each of these. Click a name to give it to them; a number is the damage a round it adds.</Text>
      <Table verticalSpacing={8} horizontalSpacing={6}>
        <Table.Tbody>{rows.map((r) => <LootLine key={r.key} row={r} title={items.get(r.key)?.title} />)}</Table.Tbody>
      </Table>
      {rows.some((r) => !r.settled && r.key !== HAIR) && <Settle />}
      <Call options={options} onCall={give} />
      {others.length > 0 && (
        <Section title="Also worth a look" padding="sm">
          {others.map(({ c, acts }) => <Problem key={c.message} c={c} acts={acts} options={options} />)}
        </Section>
      )}
    </Stack>
  )
}

function LootLine({ row, title }: { row: LootRow; title?: string }) {
  const { party, give } = useParty()
  const colors = useColors()
  const rest = party.map((_, i) => i).filter((i) => !row.wants.some((w) => w.index === i))
  const hair = row.key === HAIR
  return (
    <Table.Tr>
      <Table.Td w="38%">
        <Tooltip label={hair ? 'Act 1: a permanent +1 to one ability, once a playthrough. Pick which ability in the Build tab' : title} disabled={!hair && !title} multiline w={320} openDelay={300}>
          <Text size="sm" fw={500}>{row.name}</Text>
        </Tooltip>
        <Text size="xs" c={row.settled ? 'dimmed' : 'orange'}>
          {row.settled ? (row.owner === null ? 'Nobody yet' : row.wants.length ? 'Settled' : '') : row.owner === null ? `Wanted by ${row.wants.length}, Act ${row.acts.join(', ')}` : hair ? 'Others still count it' : 'Others still wear it'}
        </Text>
      </Table.Td>
      <Table.Td>
        <Group gap={6}>
          {row.wants.map(({ index, gain }) => {
            const mine = row.owner === index
            const b = party[index]
            if (!b) return null
            return (
              <Tooltip key={b.uid} label={mine && b.claims.includes(row.key) ? 'Click to take it back' : `Give it to ${memberLabel(b)}`} openDelay={400}>
                <Button size="compact-sm" variant={mine ? 'filled' : 'default'} color={mine ? 'violet' : undefined} aria-pressed={mine}
                  leftSection={mine ? <IconCheck size={13} /> : <span className="dot" style={{ background: colorAt(colors, index) }} />}
                  onClick={() => give(row.key, mine && b.claims.includes(row.key) ? null : index)}>
                  {memberLabel(b)}{gain !== undefined && Math.abs(gain) >= 0.05 && <Text span size="xs" ml={6} opacity={0.75}>{signed(gain)}</Text>}
                </Button>
              </Tooltip>
            )
          })}
          {rest.length > 0 && (
            <Menu position="bottom-start">
              <Menu.Target><Button size="compact-sm" variant="subtle" color="gray" aria-label={`Give ${row.name} to someone else`}>{row.wants.length ? <IconPlus size={14} /> : 'Give to...'}</Button></Menu.Target>
              <Menu.Dropdown>{rest.map((i) => <Menu.Item key={party[i].uid} onClick={() => give(row.key, i)}>{party[i].player ? `${party[i].player} (${party[i].name})` : party[i].name}</Menu.Item>)}</Menu.Dropdown>
            </Menu>
          )}
        </Group>
      </Table.Td>
    </Table.Tr>
  )
}

// Something a friend has called that isn't in the plans here: nobody else's gear suggestions will use it
function Call({ options, onCall }: { options: PlannerOptions; onCall: (key: string, index: number) => void }) {
  const party = useParty((s) => s.party)
  const [who, setWho] = useState<string | null>(null)
  const unique = useMemo(() => {
    const seen = new Map(Object.values(options.items).flat().filter((i) => i.unique).map((i) => [i.value, i]))
    return ['1', '2', '3'].map((a) => ({ group: `Act ${a}`, items: [...seen.values()].filter((i) => String(i.act ?? 3) === a).map((i) => ({ value: i.value, label: i.name })).sort((x, y) => x.label.localeCompare(y.label)) }))
  }, [options.items])
  return (
    <Group gap="xs" wrap="wrap">
      <Text size="sm">Somebody called</Text>
      <Select size="xs" searchable placeholder="another item..." value={null} data={unique} limit={80} style={{ flex: 1, minWidth: 180 }} aria-label="Item called"
        onChange={(v) => v && onCall(v, Math.max(0, party.findIndex((b) => b.uid === who)))} />
      <Text size="sm">for</Text>
      <Select size="xs" w={170} value={who ?? party[0]?.uid ?? null} onChange={setWho} allowDeselect={false} data={party.map((b) => ({ value: b.uid!, label: memberLabel(b) }))} aria-label="Called by" />
    </Group>
  )
}

function Problem({ c, acts, options }: { c: Conflict; acts: string[]; options: PlannerOptions }) {
  const { party, update } = useParty()
  // An item worn before the act it is found in moves to that act
  const moveToItsAct = () => {
    const to = String(Object.values(options.items).flat().find((o) => o.value === c.item)?.act ?? '')
    const index = party.findIndex((b) => b.name === c.members[0])
    if (!to || index < 0) return
    update(index, (b) => {
      const from = { ...(b.equipment[c.act] ?? {}) }
      const slot = Object.keys(from).find((s) => from[s] === c.item)
      if (!slot) return b
      delete from[slot]
      return { ...b, equipment: { ...b.equipment, [c.act]: from, [to]: { ...(b.equipment[to] ?? {}), [slot]: b.equipment[to]?.[slot] ?? c.item } } }
    })
  }
  return (
    <Group gap="xs" wrap="nowrap" align="flex-start">
      <Badge size="sm" variant="light" color={c.kind === 'story' ? 'orange' : 'gray'} style={{ flexShrink: 0 }} mt={2} w={76} tt="none">
        {acts.length > 1 ? `Act ${acts[0]}–${acts[acts.length - 1]}` : `Act ${acts[0]}`}
      </Badge>
      <Text size="sm">{c.message}{c.kind === 'too_early' && <> <Anchor size="sm" component="button" onClick={moveToItsAct}>Move it there</Anchor></>}</Text>
    </Group>
  )
}

// Finds what everyone else wears instead: whoever called an item keeps it, otherwise whoever gains the most damage, and the others get
// the best item for that slot nobody wears. Shown as a proposal first; each swap lists other options to pick instead
function Settle() {
  const { party, replace, update } = useParty()
  const fight = useFight()
  const [plan, setPlan] = useState<Deconflict | null>(null)
  const [busy, setBusy] = useState(false)
  const propose = async () => {
    setBusy(true)
    try { setPlan(await bg3.deconflict(party, fight)) } finally { setBusy(false) }
  }
  const applyAll = () => {
    plan?.party.forEach((b, i) => replace(i, b))
    setPlan(null)
  }
  // One swap with another of its options: that member's slot at that act, the rest of the proposal untouched
  const pick = (step: DeconflictStep, key: string) => {
    const index = party.findIndex((b) => b.name === step.member)
    if (index >= 0) update(index, (b) => ({ ...b, equipment: { ...b.equipment, [step.act]: { ...(b.equipment[step.act] ?? {}), [step.slotKey]: key } } }))
    setPlan(null)
  }
  const label = (name: string) => { const b = party.find((x) => x.name === name); return b ? memberLabel(b) : shortName(name) }
  if (!plan) {
    return (
      <div>
        <Tooltip label="Suggests what the others wear instead. Anything not given to someone goes to whoever gains the most from it" multiline w={280}>
          <Button size="xs" variant="light" leftSection={<IconWand size={14} />} loading={busy} onClick={propose}>Settle the rest</Button>
        </Tooltip>
      </div>
    )
  }
  return (
    <Section padding="sm" title="Suggested swaps" actions={<>
      <Button size="compact-xs" onClick={applyAll}>Apply all</Button>
      <Button size="compact-xs" variant="default" onClick={() => setPlan(null)}>Cancel</Button>
    </>}>
      {plan.steps.map((s) => (
        <div key={`${s.act}-${s.item}-${s.member}-${s.slotKey}`}>
          <Text size="sm">
            <Text span size="xs" c="dimmed">Act {s.act} · </Text><b>{s.item}</b> stays with {label(s.keeper)}. {label(s.member)}'s {s.slot.toLowerCase()}:{' '}
            {s.replacement ? <b>{s.replacement}</b> : 'left empty (nothing else found by this act adds damage)'}
            <Text span size="xs" c="dimmed"> · {s.cost >= 0 ? `gives up ${s.cost.toFixed(1)}` : `gains ${(-s.cost).toFixed(1)}`} a round</Text>
          </Text>
          {s.alternatives.length > 1 && (
            <Group gap={4} mt={2}>
              <Text size="xs" c="dimmed">Or:</Text>
              {s.alternatives.slice(1).map((a) => (
                <Tooltip key={a.key} label={`Wear ${a.item} there instead (${signed(a.gain)} a round over an empty slot)`}>
                  <Button size="compact-xs" variant="default" onClick={() => pick(s, a.key)}>{a.item} {signed(a.gain)}</Button>
                </Tooltip>
              ))}
            </Group>
          )}
        </div>
      ))}
    </Section>
  )
}
