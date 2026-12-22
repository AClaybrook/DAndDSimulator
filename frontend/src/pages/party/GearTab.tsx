import { Alert, Anchor, Button, Checkbox, Group, SegmentedControl, Select, Stack, Switch, Table, Text, Tooltip } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { IconWand } from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import { bg3, type Build, type ItemOption, type MemberResult, type PlannerOptions } from '../../api'
import { Disclosure } from '../../components/Layout'
import { memberLabel } from '../../format'
import { ACTS, equipmentAt, useFight, useParty } from '../../party'
import { GearFrontier } from './GearFrontier'
import { ItemAdvice } from './ItemAdvice'

const GOALS = [{ value: 'damage', label: 'Most damage' }, { value: 'ac', label: 'Highest armour class' }, { value: 'score', label: 'Best overall score' }]

// Slots down, acts across. An empty cell keeps the item from the act before (shown as its placeholder).
// Only the slots with an item show until more are asked for; on a narrow screen one act at a time
export function GearTab({ options, result }: { options: PlannerOptions; result: MemberResult | undefined }) {
  const { party, selected, act, setAct, update, replace } = useParty()
  const fight = useFight()
  const [mode, setMode] = useState('best') // Quick fill: the best gear found by search, or a curated kit
  const [goal, setGoal] = useState('damage')
  const [every, setEvery] = useState(false) // Fill every act instead of the one the page is on
  const [weapons, setWeapons] = useState(true)
  const [busy, setBusy] = useState(false)
  const [undo, setUndo] = useState<Build | null>(null) // The build before the last fill
  const [kept, setKept] = useState<string | null>(null) // Worn items the search left alone, and what the numbers preferred
  const build = party[selected]
  const [kit, setKit] = useState<string | null>(null)
  const [skipTaken, setSkipTaken] = useState(true)
  const [onlyEmpty, setOnlyEmpty] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [added, setAdded] = useState<string[]>([]) // Empty slots the user opened
  const [all, setAll] = useState(false)
  const narrow = useMediaQuery('(max-width: 48em)')

  const itemsFor = useMemo(() => {
    const cache: Record<string, ItemOption[]> = {}
    return (group: string) => (cache[group] ??= group.split('+').flatMap((g) => options.items[g] ?? []))
  }, [options.items])
  // Unique items a teammate wears at the act or has called, so the list says whose they are
  const theirs = useMemo(() => Object.fromEntries(ACTS.map((a) => [a, new Map(party.flatMap((b, i) => (i === selected ? []
    : [...Object.values(equipmentAt(b, a)), ...b.claims].map((key) => [key, memberLabel(b)] as const))))])), [party, selected])
  // The worn item stays in its list even when it is found in a later act, so the cell shows it (flagged red) instead of looking empty
  const dataFor = (group: string, act: string, worn: string | null) =>
    itemsFor(group).filter((o) => o.act == null || o.act <= Number(act) || o.value === worn).map((o) => ({ value: o.value, label: o.unique && theirs[act].has(o.value) ? `${o.label} · ${theirs[act].get(o.value)}'s` : o.label }))
  const titles = useMemo(() => Object.fromEntries(Object.values(options.items).flat().map((o) => [o.value, o.title])), [options.items])

  if (!build) return null
  const setItem = (act: string, slot: string, value: string | null) =>
    update(selected, (b) => {
      const gear = { ...(b.equipment[act] ?? {}) }
      if (value) gear[slot] = value
      else delete gear[slot]
      return { ...b, equipment: { ...b.equipment, [act]: gear } }
    })
  // Best in slot: searched from every item found by the act, for this build against the current enemy. apply: wear it; otherwise it
  // is kept as a what-if to compare next to the build first
  const fillBest = async (apply: boolean, keepUncounted = true) => {
    setBusy(true)
    try {
      const acts = every ? ACTS : [act]
      const result = await bg3.bestGear(party, selected, acts, goal, weapons, skipTaken, keepUncounted, fight)
      const where = every ? 'every act' : `Act ${act}`
      setKept((result.kept ?? []).map((k) => `${acts.length > 1 ? `Act ${k.act} ` : ''}${k.item} (numbers alone: ${k.preferred}, +${k.gain})`).join('; ') || null)
      setUndo(null)
      if (!result.changes.length) { setMessage(`Nothing found by ${where} beats what ${build.name.split(' (')[0]} already wears for ${result.goal.toLowerCase()}.`); return }
      const listed = result.changes.map((c) => `${acts.length > 1 ? `Act ${c.act} ` : ''}${c.slot}: ${c.before || 'empty'} → ${c.after || 'empty'} (+${c.gain})`).join('; ')
      if (apply) {
        setUndo(build)
        replace(selected, result.build)
        setMessage(`${result.goal} gear at ${where}. ${listed}`)
      } else {
        update(selected, (b) => ({ ...b, variants: [...b.variants, { name: `${result.goal} gear (${where})`, gear: result.gear }] }))
        setMessage(`Added to What-ifs to compare, your gear is unchanged. ${listed}`)
      }
    } finally { setBusy(false) }
  }
  const applyKit = async () => {
    if (!kit) return
    const result = await bg3.kit(party, selected, kit, act, skipTaken, onlyEmpty)
    setUndo(build)
    replace(selected, result.build)
    setMessage(`Placed ${result.placed.join(', ') || 'nothing (every kit slot already had an item)'}` + (result.blocked.length ? `. Taken by another character: ${result.blocked.join(', ')}` : ''))
  }
  const chosenKit = options.kits.find((k) => k.key === kit)
  const used = (slot: string) => ACTS.some((a) => build.equipment[a]?.[slot] || result?.acts[a]?.inherited[slot])
  const rows = options.slots.filter((s) => all || used(s.key) || added.includes(s.key))
  const hidden = options.slots.filter((s) => !rows.includes(s))
  const acts = narrow ? [act] : ACTS
  // The two ring slots share a label, so the picker numbers them
  const slotName = (s: (typeof options.slots)[number]) => {
    const twins = options.slots.filter((x) => x.label === s.label)
    return twins.length > 1 ? `${s.label} ${twins.indexOf(s) + 1}` : s.label
  }

  return (
    <Stack gap="sm">
      {message && (
        <Alert py={6} color="blue" withCloseButton onClose={() => { setMessage(null); setUndo(null); setKept(null) }}>
          {message}{undo && <> <Anchor size="sm" component="button" onClick={() => { replace(selected, undo); setUndo(null); setMessage(null); setKept(null) }}>Undo</Anchor></>}
          {kept && (
            <Text size="xs" c="dimmed" mt={4}>
              Left alone, their effects aren't all in the damage: {kept}. <Anchor size="xs" component="button" onClick={() => fillBest(false, false)}>Compare replacing them</Anchor>
            </Text>
          )}
        </Alert>
      )}
      {narrow && <SegmentedControl size="xs" fullWidth value={act} onChange={setAct} data={ACTS.map((a) => ({ value: a, label: `Act ${a}` }))} />}
      <Table.ScrollContainer minWidth={narrow ? 280 : 620}>
        <Table verticalSpacing={4} horizontalSpacing={6}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th w={narrow ? 92 : 120}>Slot</Table.Th>
              {acts.map((a) => <Table.Th key={a} c={a === act ? undefined : 'dimmed'}>Act {a}</Table.Th>)}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.length === 0 && <Table.Tr><Table.Td colSpan={acts.length + 1}><Text size="sm" c="dimmed">No gear yet. Add a slot, or have it filled for you below.</Text></Table.Td></Table.Tr>}
            {rows.map((slot) => (
              <Table.Tr key={slot.key}>
                <Table.Td><Text size="xs" fw={500}>{slot.label}</Text></Table.Td>
                {acts.map((a) => {
                  const value = build.equipment[a]?.[slot.key] ?? null
                  const flagged = result?.acts[a]?.flagged.includes(slot.key)
                  const inherited = result?.acts[a]?.inherited[slot.key]
                  return (
                    <Table.Td key={a}>
                      <Tooltip label={value ? titles[value] : ''} disabled={!value || !titles[value]} multiline w={320} openDelay={400}>
                        <Select size="xs" searchable clearable limit={60} value={value} onChange={(v) => setItem(a, slot.key, v)}
                          placeholder={inherited ? `↳ ${inherited}` : '—'} data={dataFor(slot.group, a, value)}
                          error={flagged ? true : undefined} nothingFoundMessage="No item" />
                      </Tooltip>
                    </Table.Td>
                  )
                })}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Group gap="sm" wrap="wrap">
        {hidden.length > 0 && (
          <Select size="xs" w={190} placeholder={`Add a slot (${hidden.length} empty)...`} value={null} data={hidden.map((s) => ({ value: s.key, label: slotName(s) }))}
            onChange={(v) => v && setAdded((list) => [...list, v])} aria-label="Add a slot" />
        )}
        <Switch size="xs" label="Every slot" checked={all} onChange={(e) => setAll(e.currentTarget.checked)} />
      </Group>
      <Text size="xs" c="dimmed">↳ kept from the act before · red: conflict · effects in the damage: ✦ all · ◐ some · ○ none · ⚠ can be missed</Text>
      <div>
        <Disclosure title="Fill it for me" hint="the best gear found by this act, or a curated kit"><Stack gap="xs">
      <Group gap="xs" align="flex-end" wrap="wrap">
        <div>
          <Text size="xs" fw={500} mb={2}>With</Text>
          <SegmentedControl size="xs" value={mode} onChange={setMode} data={[{ value: 'best', label: 'Best in slot' }, { value: 'kit', label: 'A kit' }]} />
        </div>
        {mode === 'best' ? (
          <>
            <Select size="xs" label="For" w={180} value={goal} onChange={(v) => v && setGoal(v)} allowDeselect={false} data={GOALS} />
            <Select size="xs" label="At" w={110} value={every ? 'all' : 'act'} onChange={(v) => setEvery(v === 'all')} allowDeselect={false}
              data={[{ value: 'act', label: `Act ${act}` }, { value: 'all', label: 'Every act' }]} />
            <Checkbox size="xs" label="Weapon too" checked={weapons} onChange={(e) => setWeapons(e.currentTarget.checked)} mb={6} />
          </>
        ) : (
          <>
            <Select size="xs" label="Kit" placeholder="Pick a kit..." w={200} value={kit} onChange={setKit} clearable data={options.kits.map((k) => ({ value: k.key, label: k.name }))} />
            <Checkbox size="xs" label="Only empty slots" checked={onlyEmpty} onChange={(e) => setOnlyEmpty(e.currentTarget.checked)} mb={6} />
          </>
        )}
        <Tooltip label="Leaves alone what the rest of the party wears or has called" multiline w={260}>
          <Checkbox size="xs" label="Skip teammates' items" checked={skipTaken} onChange={(e) => setSkipTaken(e.currentTarget.checked)} mb={6} />
        </Tooltip>
        {mode === 'best' ? (
          <>
            <Button size="xs" leftSection={<IconWand size={14} />} loading={busy} onClick={() => fillBest(true)}>Fill</Button>
            <Tooltip label="Keeps your gear and adds this set to the What-ifs tab">
              <Button size="xs" variant="default" disabled={busy} onClick={() => fillBest(false)}>Compare first</Button>
            </Tooltip>
          </>
        ) : <Button size="xs" leftSection={<IconWand size={14} />} disabled={!kit} onClick={applyKit}>Fill</Button>}
      </Group>
      {mode === 'kit' && chosenKit && <Text size="xs" c="dimmed">{chosenKit.trigger}. {chosenKit.fits ? `Fits ${chosenKit.fits}.` : ''}</Text>}
        </Stack></Disclosure>
        <Disclosure title="What each item adds" hint="and what would beat it"><ItemAdvice options={options} /></Disclosure>
        <Disclosure title="More damage or more armour?" hint="every trade-off between the two"><GearFrontier /></Disclosure>
      </div>
    </Stack>
  )
}
