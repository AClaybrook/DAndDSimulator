import { ActionIcon, Badge, Button, Center, Chip, Grid, Group, Loader, Menu, MultiSelect, Popover, SegmentedControl, Select, SimpleGrid, Stack, Switch, Text, TextInput, Tooltip, UnstyledButton } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { IconDots, IconFileImport, IconFilter, IconHistory, IconSearch } from '@tabler/icons-react'
import { useQuery } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { useMemo, useState } from 'react'
import { bg3, type PlannerOptions } from '../../api'
import { SortTable } from '../../components/DataTable'
import { FightBar } from '../../components/FightBar'
import { PageHeader, Section, Stat } from '../../components/Layout'
import { Plot } from '../../components/Plot'
import { buildName, capital, chartLayout, classLine, shortName, signed } from '../../format'
import { useItems, useOptions } from '../../options'
import { ACTS, useFight, useParty } from '../../party'
import { CHART_TOKENS, SERIES, useScheme, type Scheme } from '../../theme'
import { useUrlList, useUrlState } from '../../urlState'
import { BuildCard, ClashBadge } from './BuildCard'
import { BuildDrawer } from './BuildDrawer'
import { matches, OWN, ranked, type Row } from './rows'
import { ImportDoc, SavedRuns } from './SavedRuns'

// Build sources take the first colour slots; your own party is marked by shape and a neutral tone instead of another hue
const SOURCES = ['Build doc', 'Preset', 'Reddit (approx.)', 'Saved party']
const SOURCE_LABEL: Record<string, string> = { Preset: 'Class presets', 'Reddit (approx.)': 'Reddit builds', 'Saved party': 'Saved parties' }
const sourceColors = (scheme: Scheme): Record<string, string> => ({ ...Object.fromEntries(SOURCES.map((s, i) => [s, SERIES[scheme][i]])), [OWN]: CHART_TOKENS[scheme].text })
const GEAR = [{ value: 'planned', label: 'As planned' }, { value: 'max_damage', label: 'Searched: most damage' }, { value: 'max_ac', label: 'Searched: highest AC' }, { value: 'best_score', label: 'Searched: best score' }]
const SORTS = [{ value: 'damage', label: 'Most damage' }, { value: 'overall', label: 'Strong in every act' }, { value: 'ac', label: 'Highest AC' }, { value: 'score', label: 'Best all-round' }]

export function BuildsPage() {
  const options = useOptions()
  if (!options.data) return <Center h={300}><Loader /></Center>
  return <Builds options={options.data} />
}

function Builds({ options }: { options: PlannerOptions }) {
  const { party, act, honour, scenario, enemies } = useParty()
  const fight = useFight()
  const items = useItems(options)
  const [view, setView] = useUrlState('view', 'picks')
  const [search, setSearch] = useUrlState('q', '')
  const [styles, setStyles] = useUrlList('style', [])
  const [classes, setClasses] = useUrlList('class', [])
  const [sources, setSources] = useUrlList('source', SOURCES)
  const [sort, setSort] = useUrlState('sort', 'damage')
  const [gear, setGear] = useState('planned')
  const [noClash, setNoClash] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [compareId, setCompareId] = useState<string | null>(null)
  const [modal, setModal] = useState<'runs' | 'import' | null>(null)

  const searched = view === 'all' && gear !== 'planned'
  const rules = { honour, scenario }
  const catalogue = useQuery({
    queryKey: ['builds', honour, scenario, fight.enemy, fight.attackBonus, searched],
    queryFn: () => bg3.catalogue(rules, fight, { examples: true, searched }), placeholderData: (p) => p, staleTime: Infinity,
  })
  const own = useQuery({
    queryKey: ['own-builds', party, fight.enemy, fight.attackBonus], queryFn: () => bg3.catalogue(rules, fight, { party }),
    enabled: view === 'all' && party.length > 0, placeholderData: (p) => p,
  })

  const everything = useMemo(() => {
    const shown = view === 'picks' ? (catalogue.data ?? []).filter((r) => r.reference)
      : [...(catalogue.data ?? []).filter((r) => (searched ? r.variant === gear : true) && sources.includes(r.source)), ...(party.length ? own.data ?? [] : [])]
    // A build you play exactly as listed is in the table once, as yours
    const mine = new Set(shown.filter((r) => r.source === OWN).map((r) => `${buildName(r.name)}|${r.damage['3'][0]}|${r.ac['3']}`))
    return ranked(shown.filter((r) => r.source === OWN || !mine.has(`${buildName(r.name)}|${r.damage['3'][0]}|${r.ac['3']}`)), enemies, party, items)
  }, [catalogue.data, own.data, view, searched, gear, sources, enemies, party, items])
  const filters = { search, styles, classes, noClash }
  const rows = everything.filter((r) => matches(r, filters))
  const stylesLeft = new Set(everything.filter((r) => matches(r, filters)).flatMap((r) => r.styles))
  const opened = everything.find((r) => r.key === open) ?? null
  const filtered = styles.length + classes.length + (search ? 1 : 0) + (noClash ? 1 : 0) > 0
  const clear = () => { setStyles([]); setClasses([]); setSearch(''); setNoClash(false) }
  const by: Record<string, (r: Row) => number> = { damage: (r) => r.d[act], overall: (r) => r.overall, ac: (r) => r.ac[act], score: (r) => r.score[act] }

  return (
    <>
      <PageHeader title="Builds" subtitle={party.length ? 'Find one you like that nobody in your party is fighting you for' : 'Find one you like, then add it to your party'}
        actions={<>
          <SegmentedControl size="sm" value={view} onChange={setView} data={[{ value: 'picks', label: 'Picks' }, { value: 'all', label: 'All builds' }]} />
          <Menu position="bottom-end">
            <Menu.Target><ActionIcon variant="default" size={34} aria-label="More"><IconDots size={18} /></ActionIcon></Menu.Target>
            <Menu.Dropdown>
              <Menu.Item leftSection={<IconHistory size={14} />} onClick={() => { setView('all'); setModal('runs') }}>Saved runs...</Menu.Item>
              {!options.readOnly && <Menu.Item leftSection={<IconFileImport size={14} />} onClick={() => setModal('import')}>Import from a document...</Menu.Item>}
            </Menu.Dropdown>
          </Menu>
        </>} />
      <FightBar options={options} />

      <Group gap="xs" mb="md" wrap="wrap">
        <TextInput size="xs" placeholder="Search builds, classes..." leftSection={<IconSearch size={14} />} value={search} onChange={(e) => setSearch(e.currentTarget.value)} w={200} aria-label="Search builds" />
        <Chip.Group multiple value={styles} onChange={setStyles}>
          <Group gap={4}>{options.styles.map((s) => <Chip key={s} value={s} size="xs" variant="light" disabled={!styles.includes(s) && !stylesLeft.has(s)}>{s}</Chip>)}</Group>
        </Chip.Group>
        <Popover position="bottom-start" width={280} withArrow shadow="md">
          <Popover.Target>
            <Button size="xs" variant={classes.length || (view === 'all' && (gear !== 'planned' || sources.length < SOURCES.length)) ? 'light' : 'default'} leftSection={<IconFilter size={14} />}>More</Button>
          </Popover.Target>
          <Popover.Dropdown>
            <Stack gap="sm">
              <MultiSelect size="xs" label="With levels in" placeholder={classes.length ? undefined : 'Any class'} value={classes} onChange={setClasses} comboboxProps={{ withinPortal: false }}
                data={options.builder.classes.map((c) => ({ value: c, label: capital(c) }))} />
              {view === 'all' && <Select size="xs" label="Gear" value={gear} onChange={(v) => v && setGear(v)} allowDeselect={false} data={GEAR} comboboxProps={{ withinPortal: false }} />}
              {view === 'all' && (
                <Chip.Group multiple value={sources} onChange={setSources}>
                  <Text size="xs" fw={500} mb={-6}>From</Text>
                  <Group gap={4}>{SOURCES.map((s) => <Chip key={s} value={s} size="xs">{SOURCE_LABEL[s] ?? s}</Chip>)}</Group>
                </Chip.Group>
              )}
            </Stack>
          </Popover.Dropdown>
        </Popover>
        {party.length > 0 && (
          <Tooltip label="Hides builds that want an item someone in your party wears or has called" multiline w={240}>
            <div><Switch size="xs" label="No clashes with my party" checked={noClash} onChange={(e) => setNoClash(e.currentTarget.checked)} /></div>
          </Tooltip>
        )}
        {filtered && <Button size="compact-xs" variant="subtle" onClick={clear}>Clear</Button>}
      </Group>

      {!catalogue.data ? <Center h={300}><Loader /></Center> : view === 'picks'
        ? <Picks rows={rows} by={by} sort={sort} setSort={setSort} options={options} onOpen={(r) => setOpen(r.key)} onClear={clear} />
        : <AllBuilds rows={rows} options={options} onOpen={(r) => setOpen(r.key)} compareId={compareId} searching={catalogue.isFetching && searched} />}
      <BuildDrawer row={opened} options={options} onClose={() => setOpen(null)} />
      <SavedRuns opened={modal === 'runs'} onClose={() => setModal(null)} compareId={compareId} setCompareId={setCompareId} readOnly={options.readOnly} />
      <ImportDoc opened={modal === 'import'} onClose={() => setModal(null)} />
    </>
  )
}

function Picks({ rows, by, sort, setSort, options, onOpen, onClear }: {
  rows: Row[]; by: Record<string, (r: Row) => number>; sort: string; setSort: (s: string) => void; options: PlannerOptions; onOpen: (r: Row) => void; onClear: () => void
}) {
  const { party, act } = useParty()
  if (!rows.length) return <Center h={200}><Stack align="center" gap="xs"><Text c="dimmed">No build is all of that.</Text><Button size="xs" variant="light" onClick={onClear}>Clear the filters</Button></Stack></Center>
  const top = (value: (r: Row) => number, from = rows) => [...from].sort((a, b) => value(b) - value(a))[0]
  const free = rows.filter((r) => !r.clash.length && !r.inParty)
  const heads: [string, Row | undefined, (r: Row) => string][] = [
    [`Most damage in Act ${act}`, top((r) => r.d[act]), (r) => r.d[act].toFixed(0)],
    party.length ? ['Best without a clash', top((r) => r.d[act], free), (r) => r.d[act].toFixed(0)] : ['Strong in every act', top((r) => r.overall), (r) => `${r.overall}%`],
    ['Best start (Act 1)', top((r) => r.d['1']), (r) => r.d['1'].toFixed(0)],
    ['Hardest to hit', top((r) => r.ac[act]), (r) => `AC ${r.ac[act]}`],
  ]
  return (
    <>
      <SimpleGrid cols={{ base: 2, md: 4 }} spacing="sm" mb="lg">
        {heads.map(([label, row, value]) => row
          ? <UnstyledButton key={label} onClick={() => onOpen(row)}><Stat label={label} value={value(row)} detail={shortName(row.name, 40)} /></UnstyledButton>
          : <Stat key={label} label={label} value="–" detail="Every pick clashes" />)}
      </SimpleGrid>
      <Group justify="space-between" mb="xs">
        <Text size="sm" c="dimmed">{rows.length} {rows.length === 1 ? 'pick' : 'picks'}, one per idea</Text>
        <Select size="xs" w={170} value={sort} onChange={(v) => v && setSort(v)} allowDeselect={false} data={SORTS} aria-label="Sort by" />
      </Group>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3, xl: 4 }} spacing="md">
        {[...rows].sort((a, b) => (by[sort] ?? by.damage)(b) - (by[sort] ?? by.damage)(a)).map((r) => <BuildCard key={r.key} row={r} options={options} onOpen={() => onOpen(r)} />)}
      </SimpleGrid>
    </>
  )
}

function AllBuilds({ rows, options, onOpen, compareId, searching }: { rows: Row[]; options: PlannerOptions; onOpen: (r: Row) => void; compareId: string | null; searching: boolean }) {
  const { act, enemies, enemy, honour, scenario, party } = useParty()
  const scheme = useScheme()
  const colors = useMemo(() => sourceColors(scheme), [scheme])
  const [hovered, setHovered] = useState<string | null>(null) // The build under the pointer, in the table or the chart
  const nameRoom = useMediaQuery('(max-width: 48em)') ? 18 : 30
  const compare = useQuery({ queryKey: ['run', compareId], queryFn: () => bg3.run(Number(compareId)), enabled: Boolean(compareId) })
  const comparable = !honour && !enemy // What saved runs were worked out with
  const before = useMemo(() => new Map((compare.data ?? []).map((e) => [e.key, e])), [compare.data])

  const columns = useMemo<ColumnDef<Row, unknown>[]>(() => [
    { id: 'Build', header: 'Build', accessorFn: (r) => r.label, cell: ({ row: { original: r } }) => (
      <Group gap={6} wrap="nowrap">
        <span style={{ width: 8, height: 8, borderRadius: r.source === OWN ? 1 : 4, transform: r.source === OWN ? 'rotate(45deg)' : undefined, background: colors[r.source], flexShrink: 0 }} />
        <Text size="xs" fw={r.source === OWN ? 700 : 400} truncate className="build-name">{r.label}</Text>
        {r.variant === 'saved' && <Badge size="xs" variant="light" tt="none">What-if</Badge>}
      </Group>
    ) },
    ...ACTS.map((a): ColumnDef<Row, unknown> => ({ id: `Act ${a}`, header: `Act ${a}`, accessorFn: (r) => r.d[a],
      cell: ({ row: { original: r } }) => <span style={{ whiteSpace: 'nowrap', fontWeight: a === act ? 700 : undefined }}>{r.d[a].toFixed(1)}</span> })),
    { id: 'AC', header: 'AC', accessorFn: (r) => r.ac[act] },
    { id: 'All-round', header: 'All-round', accessorFn: (r) => r.score[act], cell: (c) => (c.getValue() as number).toFixed(0) },
    ...(party.length ? [{ id: 'Clashes', header: 'Clashes', accessorFn: (r: Row) => r.clash.length,
      cell: ({ row: { original: r } }: { row: { original: Row } }) => (r.source === OWN || r.inParty ? <Text span size="xs" c="dimmed">In party</Text> : r.clash.length ? <ClashBadge clash={r.clash} /> : '') } as ColumnDef<Row, unknown>] : []),
    { id: 'Overall', header: 'Every act', accessorFn: (r) => r.overall },
    { id: 'Classes', header: 'Classes', accessorFn: (r) => classLine(r.build, options) },
    { id: 'Styles', header: 'Styles', accessorFn: (r) => r.styles.join(', ') },
    { id: 'From', header: 'From', accessorFn: (r) => r.source },
    { id: 'Changes', header: 'Gear changes', accessorFn: (r) => r.changes },
    ...(compareId && comparable ? [{ id: 'Change', header: 'Change', accessorFn: (r: Row) => {
      const old = before.get(r.key)?.damage[`${scenario}@${enemies}`]
      return old ? ACTS.reduce((t, a) => t + r.d[a] - (old[a] ?? 0), 0) / ACTS.length : null
    }, cell: ({ row: { original: r } }: { row: { original: Row } }) => {
      const entry = before.get(r.key)
      const old = entry?.damage[`${scenario}@${enemies}`]
      if (!old) return <Text span size="xs" c="dimmed">new</Text>
      const deltas = ACTS.map((a) => r.d[a] - (old[a] ?? 0))
      const changed = entry.fingerprint !== r.fingerprint
      return !changed && deltas.every((d) => Math.abs(d) < 0.05) ? <Text span size="xs" c="dimmed">same</Text>
        : <Text span size="xs" c="orange">{changed ? 'build' : 'model'} {deltas.map((d) => signed(d)).join(' / ')}</Text>
    } } as ColumnDef<Row, unknown>] : []),
  ], [act, colors, party.length, options, compareId, comparable, before, scenario, enemies])

  // Builds with the same armour class sit side by side instead of on top of each other
  const x = (r: Row) => r.ac[act] + ((r.fingerprint.charCodeAt(0) % 7) - 3) * 0.06
  const marked = rows.find((r) => r.key === hovered)
  // The highest ones are named on the chart, skipping any whose name would cover another; hover or click a dot for the rest
  const named: Row[] = []
  const byDamage = [...rows].sort((a, b) => b.d[act] - a.d[act])
  for (const r of byDamage.slice(0, 12)) {
    if (named.length < 4 && named.every((n) => Math.abs(x(n) - x(r)) > 7 || Math.abs(n.d[act] - r.d[act]) > 0.1 * byDamage[0].d[act])) named.push(r)
  }
  const tokens = CHART_TOKENS[scheme]
  const scatter = {
    data: [
      ...[...SOURCES, OWN].map((source) => ({ source, pts: rows.filter((r) => r.source === source) })).filter(({ pts }) => pts.length).map(({ source, pts }) => ({
        type: 'scatter', mode: 'markers', name: SOURCE_LABEL[source] ?? source, customdata: pts.map((r) => r.key), x: pts.map(x), y: pts.map((r) => r.d[act]),
        text: pts.map((r) => `${r.label}<br>AC ${r.ac[act]}${r.clash.length ? `, ${r.clash.length} clash${r.clash.length > 1 ? 'es' : ''} with your party` : ''}`),
        hovertemplate: '%{text}<br>%{y:.1f} damage per round<extra></extra>',
        marker: { color: colors[source], symbol: source === OWN ? 'diamond' : 'circle', size: source === OWN ? 15 : 11, opacity: 0.9, line: { width: 2, color: tokens.surface } },
      })),
      ...(marked ? [{ type: 'scatter', mode: 'markers', x: [x(marked)], y: [marked.d[act]], hoverinfo: 'skip', showlegend: false, marker: { symbol: 'circle-open', size: 24, color: tokens.text, line: { width: 2 } } }] : []),
    ],
    layout: chartLayout({ xaxis: { title: { text: 'Armour class' } }, yaxis: { title: { text: `Damage per round, Act ${act}` }, rangemode: 'tozero' }, margin: { l: 55, r: 10, t: 24, b: 40 },
      annotations: named.map((r) => ({ x: x(r), y: r.d[act], text: shortName(r.name, nameRoom), showarrow: true, arrowhead: 0, arrowwidth: 1, arrowcolor: tokens.muted, ax: -45, ay: -16, font: { size: 11 } })) }),
  }
  const byKey = new Map(rows.map((r) => [r.key, r]))
  return (
    <Grid gap="md">
      <Grid.Col span={{ base: 12, lg: 5 }}>
        <Section title="Damage against armour class">
          <Plot figure={scatter} height={560} onClick={(p) => { const row = byKey.get(String(p.customdata)); if (row) onOpen(row) }} onHover={(p) => setHovered(p?.customdata ? String(p.customdata) : null)} />
        </Section>
      </Grid.Col>
      <Grid.Col span={{ base: 12, lg: 7 }}>
        <Section title={<Text fw={600}>{rows.length} builds {searching && <Text span size="xs" c="dimmed">searching...</Text>}</Text>}>
          {compareId && !comparable && <Text size="xs" c="orange">Saved runs are Tactician against the typical enemies: switch to those to see what changed.</Text>}
          <SortTable title="Builds" data={rows} columns={columns} initialSorting={[{ id: `Act ${act}`, desc: true }]} dense filterable hidden={['Classes', 'Styles', 'From', 'Changes', 'Overall']}
            onRowClick={onOpen} onRowHover={(r) => setHovered(r?.key ?? null)} maxHeight={560}
            rowStyle={(r) => (r.key === hovered ? { outline: '1px solid var(--mantine-color-dimmed)', outlineOffset: -1 } : undefined)} />
        </Section>
      </Grid.Col>
    </Grid>
  )
}
