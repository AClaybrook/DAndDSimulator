// The one set of rules behind every BG3 number: act, difficulty, how many enemies, buffs and the enemy. The same bar sits on the Builds
// and Party pages and changes both
import { ActionIcon, Badge, Button, Group, NumberInput, Paper, Popover, SegmentedControl, Select, Stack, Text, Tooltip } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { IconAdjustments, IconSkull, IconX } from '@tabler/icons-react'
import { useQuery } from '@tanstack/react-query'
import { api, type Enemy, type PlannerOptions } from '../api'
import { ACTS, useParty } from '../party'

const USUAL = ['reliable', 'planned', 'best']
const HONOUR_HELP = 'Honour Mode: Haste and Bloodlust give one extra attack instead of a full action, Pact of the Blade doesn\'t stack with Extra Attack, and Perilous Stakes can\'t target enemies'

export function ActPicker({ fullWidth }: { fullWidth?: boolean }) {
  const { act, setAct } = useParty()
  return <SegmentedControl size="xs" fullWidth={fullWidth} value={act} onChange={setAct} data={ACTS.map((a) => ({ value: a, label: `Act ${a}` }))} aria-label="Act" />
}

export function FightBar({ options }: { options: PlannerOptions }) {
  const { act, honour, enemies, enemy, scenario } = useParty()
  const narrow = useMediaQuery('(max-width: 48em)')
  const label = options.scenarios.find((s) => s.key === scenario)?.label
  if (narrow) {
    return (
      <Paper p="xs" withBorder mb="md">
        <Group gap="xs" wrap="nowrap">
          <div style={{ flex: 1 }}><ActPicker fullWidth /></div>
          <Popover position="bottom-end" width={300} withArrow shadow="md">
            <Popover.Target>
              <Button size="xs" variant="default" leftSection={<IconAdjustments size={14} />}>{honour ? 'Honour' : 'Tactician'} · {enemies}</Button>
            </Popover.Target>
            <Popover.Dropdown>
              <Stack gap="sm">
                <Text size="xs" c="dimmed">{label}, {enemies} {enemies === 1 ? 'enemy' : 'enemies'}, {enemy ? enemy.name : `typical Act ${act} enemy`}</Text>
                <Difficulty /><Count /><Buffs options={options} /><Foe options={options} />
              </Stack>
            </Popover.Dropdown>
          </Popover>
        </Group>
      </Paper>
    )
  }
  return (
    <Paper p="xs" px="sm" withBorder mb="md">
      <Group gap="md" wrap="wrap">
        <ActPicker />
        <Difficulty />
        <Count />
        <Buffs options={options} />
        <Popover position="bottom-end" width={300} withArrow shadow="md">
          <Popover.Target>
            <Button size="xs" variant={enemy ? 'light' : 'subtle'} color={enemy ? undefined : 'gray'} leftSection={<IconSkull size={14} />}>
              {enemy ? `${enemy.name} · AC ${enemy.armor_class}` : `Typical enemy · AC ${(options.typicalEnemies[act] as Enemy).armor_class}`}
            </Button>
          </Popover.Target>
          <Popover.Dropdown><Foe options={options} /></Popover.Dropdown>
        </Popover>
      </Group>
    </Paper>
  )
}

function Difficulty() {
  const { honour, setRules } = useParty()
  return (
    <Tooltip label={HONOUR_HELP} multiline w={300} openDelay={400}>
      <div>
        <SegmentedControl size="xs" value={honour ? 'honour' : 'tactician'} onChange={(v) => setRules({ honour: v === 'honour' })} aria-label="Difficulty"
          data={[{ value: 'tactician', label: 'Tactician' }, { value: 'honour', label: 'Honour' }]} />
      </div>
    </Tooltip>
  )
}

function Count() {
  const { enemies, setEnemies } = useParty()
  return (
    <Tooltip label="Damage added up over this many enemies in reach, so area spells and auras count" multiline w={260} openDelay={400}>
      <Group gap={6} wrap="nowrap">
        <Text size="xs" c="dimmed">Enemies</Text>
        <SegmentedControl size="xs" value={String(enemies)} onChange={(v) => setEnemies(Number(v))} data={['1', '2', '3', '4']} aria-label="Enemies" />
      </Group>
    </Tooltip>
  )
}

function Buffs({ options }: { options: PlannerOptions }) {
  const { scenario, setRules } = useParty()
  const chosen = options.scenarios.find((s) => s.key === scenario)
  const pick = (keys: (key: string) => boolean) => options.scenarios.filter((s) => keys(s.key)).map((s) => ({ value: s.key, label: s.label }))
  return (
    <Tooltip label={chosen?.note} multiline w={340} openDelay={400}>
      <Group gap={6} wrap="nowrap">
        <Text size="xs" c="dimmed">Buffs</Text>
        <Select size="xs" w={180} value={scenario} onChange={(v) => v && setRules({ scenario: v })} allowDeselect={false} aria-label="Buffs" comboboxProps={{ withinPortal: false }}
          data={[{ group: 'Usual', items: pick((k) => USUAL.includes(k)) }, { group: 'More', items: pick((k) => !USUAL.includes(k)) }]} />
      </Group>
    </Tooltip>
  )
}

// A particular monster instead of the act's typical enemy
function Foe({ options }: { options: PlannerOptions }) {
  const { act, enemy, setEnemy, attackBonus, setAttackBonus } = useParty()
  const monsters = useQuery({ queryKey: ['options'], queryFn: api.options, staleTime: Infinity })
  const typical = options.typicalEnemies[act] as Enemy
  return (
    <Stack gap="xs">
      <Text size="xs" c="dimmed">{enemy ? 'The same enemy in every act.' : `${typical.name}: armour class and saves rise with the act.`}</Text>
      <Group gap={6} wrap="nowrap" align="flex-end">
        <Select size="xs" label="Fight a particular monster" searchable style={{ flex: 1 }} value={null} data={monsters.data?.enemies ?? []} placeholder={enemy?.name ?? 'Typical for the act'}
          onChange={async (v) => v && setEnemy(await api.enemy(v))} comboboxProps={{ withinPortal: false }} />
        {enemy && <Tooltip label="Back to the typical enemy"><ActionIcon variant="default" size={30} onClick={() => setEnemy(null)} aria-label="Typical enemy"><IconX size={14} /></ActionIcon></Tooltip>}
      </Group>
      <NumberInput size="xs" label="Its attack bonus" description="For the chance to be hit" placeholder="Its own" value={attackBonus ?? ''} min={0} max={20}
        onChange={(v) => setAttackBonus(v === '' ? null : Number(v))} />
    </Stack>
  )
}

// Styles are the same quiet badges everywhere
export function StyleBadges({ styles }: { styles: string[] }) {
  return <Group gap={4}>{styles.map((s) => <Badge key={s} size="xs" variant="light" color="gray" tt="none" fw={500}>{s}</Badge>)}</Group>
}
