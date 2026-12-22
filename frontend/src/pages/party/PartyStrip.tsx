import { ActionIcon, Badge, Button, Group, Menu, Modal, Paper, Select, SimpleGrid, Stack, Text, Tooltip } from '@mantine/core'
import { IconPlus, IconTrash, IconUserPlus } from '@tabler/icons-react'
import { useState } from 'react'
import type { Build, Evaluation, PlannerOptions } from '../../api'
import { classLine } from '../../format'
import { ACTS, useParty } from '../../party'
import { colorAt, useColors } from '../../theme'

// The party at a glance: who plays each member, its damage in every act and how hard it is to hit. Click one to edit it
export function PartyStrip({ options, evaluation }: { options: PlannerOptions; evaluation: Evaluation | undefined }) {
  const { party, selected, select, remove, together, enemies, act } = useParty()
  const colors = useColors()
  return (
    <SimpleGrid cols={{ base: 1, xs: 2, lg: Math.max(party.length, 2) }} spacing="sm">
      {party.map((b, i) => {
        const result = evaluation?.members[i]
        const at = result?.acts[act]
        return (
          <Paper key={b.uid} p="sm" withBorder onClick={() => select(i)} role="button" tabIndex={0} aria-pressed={i === selected} aria-label={b.name}
            onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) select(i) }}
            style={{ cursor: 'pointer', borderTop: `3px solid ${colorAt(colors, i)}`, outline: i === selected ? `2px solid ${colorAt(colors, i)}` : undefined }}>
            <Group justify="space-between" wrap="nowrap" align="flex-start" gap="xs">
              <div style={{ minWidth: 0 }}>
                <Group gap={6} wrap="nowrap">
                  {b.player && <Badge size="sm" variant="light" color="gray" tt="none" style={{ flexShrink: 0 }}>{b.player}</Badge>}
                  <Text fw={600} truncate>{b.name}</Text>
                </Group>
                <Text size="xs" c="dimmed" truncate>{classLine(b, options)}</Text>
              </div>
              <Tooltip label="Remove from the party">
                <ActionIcon variant="subtle" color="gray" size="sm" onClick={(e) => { e.stopPropagation(); remove(i) }} aria-label={`Remove ${b.name}`}><IconTrash size={14} /></ActionIcon>
              </Tooltip>
            </Group>
            <Group gap="lg" mt={6} wrap="nowrap" align="flex-end">
              {ACTS.map((a) => (
                <div key={a}>
                  <Text size="10px" c="dimmed">Act {a}</Text>
                  <Text fw={a === act ? 700 : 500} fz={a === act ? 22 : 14} lh={1.2} c={a === act ? undefined : 'dimmed'} className="numeric">
                    {result ? (together ? result.acts[a].together : result.acts[a].damage)[enemies - 1].toFixed(0) : '–'}
                  </Text>
                </div>
              ))}
              <div style={{ flex: 1 }} />
              <Tooltip multiline w={300} disabled={!at} label={at && `Act ${act}: ${at.acParts.map((p) => `${p.source} ${p.value}`).join(' + ')}. Hit ${Math.round(100 * at.hitChance)}% of the time`}>
                <div><Text size="10px" c="dimmed">AC</Text><Text fw={600} fz={14} lh={1.2} className="numeric">{at?.ac ?? '–'}</Text></div>
              </Tooltip>
              {at?.spellDc != null && (
                <Tooltip multiline w={300} label={at.saves.map((s) => <div key={s.name}>{s.name}: {s.stat.slice(0, 3).toUpperCase()} save, fails {Math.round(100 * s.fail)}%{s.disadvantage ? ' (disadvantage)' : ''}</div>)} disabled={!at.saves.length}>
                  <div><Text size="10px" c="dimmed">Spell DC</Text><Text fw={600} fz={14} lh={1.2} className="numeric">{at.spellDc}</Text></div>
                </Tooltip>
              )}
            </Group>
          </Paper>
        )
      })}
    </SimpleGrid>
  )
}

const empty: Omit<Build, 'name' | 'preset'> = {
  equipment: {}, buffs: {}, conditions: [], levels: {}, character: null, carried: [], roles: [], variants: [], advantage: false, assumptions: {}, player: '', claims: [], honour: false, scenario: 'planned',
}

export function AddMember({ options }: { options: PlannerOptions }) {
  const { party, add } = useParty()
  const [picking, setPicking] = useState(false)
  const [choice, setChoice] = useState<string | null>(null)
  if (party.length >= options.maxPartySize) return null
  const addPreset = () => {
    const preset = options.presets.find((p) => p.key === choice)
    if (preset) add({ ...empty, name: preset.label, preset: preset.key })
    setPicking(false)
    setChoice(null)
  }
  return (
    <>
      <Menu position="bottom-end">
        <Menu.Target><Button variant={party.length ? 'light' : 'default'} size={party.length ? 'xs' : 'sm'} h={party.length ? 34 : undefined} leftSection={<IconUserPlus size={16} />}>Add a character</Button></Menu.Target>
        <Menu.Dropdown>
          <Menu.Item component="a" href="#/builds">From the builds</Menu.Item>
          <Menu.Item onClick={() => setPicking(true)}>From a class preset...</Menu.Item>
          <Menu.Item onClick={() => add({ ...empty, name: 'Custom character', preset: 'fighter_gwm', character: { ...options.builder.defaultCharacter, name: 'Custom character' } })}>From scratch</Menu.Item>
        </Menu.Dropdown>
      </Menu>
      <Modal opened={picking} onClose={() => setPicking(false)} title="Add a class preset">
        <Stack>
          <Select searchable label="Class preset" value={choice} onChange={setChoice} data={options.presets.map((p) => ({ value: p.key, label: p.label }))} />
          <Button leftSection={<IconPlus size={14} />} onClick={addPreset} disabled={!choice}>Add</Button>
        </Stack>
      </Modal>
    </>
  )
}
