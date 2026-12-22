import { Badge, Button, Group, Menu, Paper, Stack, Text, Tooltip } from '@mantine/core'
import { IconAlertTriangle, IconArrowsExchange, IconPlus } from '@tabler/icons-react'
import type { Build, PlannerOptions } from '../../api'
import { StyleBadges } from '../../components/FightBar'
import { classLine, memberLabel } from '../../format'
import { ACTS, HAIR, useParty, type Clash } from '../../party'
import type { Row } from './rows'

// One pick: what it is, how strong it is at each act, and whether it fights over items with the party
export function BuildCard({ row, options, onOpen }: { row: Row; options: PlannerOptions; onOpen: () => void }) {
  const act = useParty((s) => s.act)
  return (
    <Paper p="md" withBorder className="build-card" onClick={onOpen} role="button" tabIndex={0} aria-label={row.label}
      onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpen() }}>
      <Stack gap="xs" h="100%">
        <div>
          <Text fw={650} lineClamp={1} title={row.label}>{row.label}</Text>
          <Text size="xs" c="dimmed" lineClamp={1} title={classLine(row.build, options)}>{classLine(row.build, options)}</Text>
        </div>
        <Text size="sm" lineClamp={2} style={{ flex: 1, minHeight: '2.9em' }}>{row.tagline}</Text>
        <Group justify="space-between" align="flex-end" wrap="nowrap">
          <div>
            <Text fz={30} fw={700} lh={1} className="numeric">{row.d[act].toFixed(0)}</Text>
            <Text size="xs" c="dimmed" mt={4}>damage a round · AC {row.ac[act]}</Text>
          </div>
          <ActBars row={row} />
        </Group>
        <StyleBadges styles={row.styles} />
        <Group justify="space-between" wrap="nowrap" mt={2} h={30}>
          {row.inParty ? <Badge size="sm" variant="light" color="teal">In your party</Badge> : <ClashBadge clash={row.clash} />}
          {!row.inParty && <AddButton build={row.build} compact />}
        </Group>
      </Stack>
    </Paper>
  )
}

// How close the build comes to the best one at each act: tall bars early mean it comes online early
function ActBars({ row }: { row: Row }) {
  const act = useParty((s) => s.act)
  return (
    <Tooltip multiline w={240} label={<>{ACTS.map((a) => <div key={a}>Act {a}: {row.d[a].toFixed(1)}, {Math.round(100 * row.share[a])}% of the best build</div>)}</>}>
      <Group gap={5} wrap="nowrap" align="flex-end">
        {ACTS.map((a) => (
          <div key={a} style={{ textAlign: 'center' }}>
            <div className="act-bar"><div className={a === act ? 'act-bar-fill current' : 'act-bar-fill'} style={{ height: `${Math.max(4, 100 * row.share[a])}%` }} /></div>
            <Text fz={10} c="dimmed" lh={1.4}>{a}</Text>
          </div>
        ))}
      </Group>
    </Tooltip>
  )
}

export function ClashBadge({ clash }: { clash: Clash[] }) {
  const party = useParty((s) => s.party)
  if (!party.length) return <span />
  if (!clash.length) return <Text size="xs" c="teal">No clashes</Text>
  return (
    <Tooltip multiline w={300} label={<>{clash.map((c) => <div key={c.key}>{c.name}: {c.who.map((n) => whoLabel(party, n)).join(', ')}</div>)}</>}>
      <Badge size="sm" variant="light" color="orange" leftSection={<IconAlertTriangle size={11} />} tt="none">
        {clash.length === 1 ? (clash[0].key === HAIR ? "Wants the hag's hair" : '1 clash') : `${clash.length} clashes`}
      </Badge>
    </Tooltip>
  )
}

const whoLabel = (party: Build[], name: string) => { const b = party.find((x) => x.name === name); return b ? memberLabel(b) : name }

// Adds the build to the party, or puts it in a member's place
export function AddButton({ build, compact }: { build: Build; compact?: boolean }) {
  const { party, add, swap } = useParty()
  const full = party.length >= 4
  const size = compact ? 'compact-sm' : 'sm'
  if (!party.length) return <Button size={size} variant={compact ? 'light' : 'filled'} leftSection={<IconPlus size={14} />} onClick={(e) => { e.stopPropagation(); add(build) }}>Add</Button>
  return (
    <div onClick={(e) => e.stopPropagation()}>
      <Group gap={4} wrap="nowrap">
        {!full && <Button size={size} variant={compact ? 'light' : 'filled'} leftSection={<IconPlus size={14} />} onClick={() => add(build)}>Add{compact ? '' : ' to party'}</Button>}
        {(full || !compact) && (
          <Menu position="bottom-end" withinPortal>
            <Menu.Target><Button size={size} variant={compact ? 'light' : 'default'} leftSection={<IconArrowsExchange size={14} />}>Swap in</Button></Menu.Target>
            <Menu.Dropdown>
              <Menu.Label>In place of</Menu.Label>
              {party.map((b, i) => <Menu.Item key={b.uid} onClick={() => swap(i, build)}>{b.player ? `${b.player}'s ` : ''}{b.name}</Menu.Item>)}
            </Menu.Dropdown>
          </Menu>
        )}
      </Group>
    </div>
  )
}
