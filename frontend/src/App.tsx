import { ActionIcon, Alert, AppShell, Burger, Code, Container, Drawer, Group, Kbd, Modal, NavLink, Stack, Table, Tabs, Text, Tooltip, useComputedColorScheme, useMantineColorScheme } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { useShortcuts } from './hotkeys'
import { IconChartHistogram, IconKeyboard, IconMap, IconMoon, IconSun, IconTrophy, IconUsers } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { SessionMenu } from './components/SessionMenu'
import { BuildsPage } from './pages/builds/BuildsPage'
import { MapPage } from './pages/map/MapPage'
import { PartyPage } from './pages/party/PartyPage'
import { SimulatorPage } from './pages/simulator/SimulatorPage'
import { useParty } from './party'

const SHORTCUTS: [string, string][] = [
  ['1 – 4', 'Builds, Party, Item map, Simulator'], ['t', 'Light or dark theme'], ['r', 'Simulator: simulate again'], ['?', 'This list'],
]

const PAGES = [
  { key: 'builds', label: 'Builds', icon: IconTrophy, page: BuildsPage },
  { key: 'party', label: 'Party', icon: IconUsers, page: PartyPage },
  { key: 'map', label: 'Item map', icon: IconMap, page: MapPage },
  { key: 'simulator', label: 'Simulator', icon: IconChartHistogram, page: SimulatorPage },
]

// Pages live in the URL hash (#/simulator), so a reload or a shared link opens the same page. Links to the old names still work
const OLD: Record<string, string> = { planner: 'party', leaderboard: 'builds' }
const currentPage = () => {
  const key = window.location.hash.replace('#/', '').split('?')[0]
  return OLD[key] ?? (key || (useParty.getState().party.length ? 'party' : 'builds'))
}

export default function App() {
  const [menu, { toggle, close }] = useDisclosure()
  const [help, helpControls] = useDisclosure()
  // The built page isn't in git, so after pulling new code it can be older than the server it talks to
  const [stale, setStale] = useState(false)
  useEffect(() => {
    if (import.meta.env.DEV) return
    fetch('/api/status').then((r) => r.json()).then((d) => setStale(Boolean(d.staleFrontEnd))).catch(() => {})
  }, [])
  const { setColorScheme } = useMantineColorScheme()
  const scheme = useComputedColorScheme('dark')
  const toggleScheme = () => setColorScheme(scheme === 'dark' ? 'light' : 'dark')
  const [page, setPage] = useState(currentPage)
  useEffect(() => {
    const onHash = () => setPage(currentPage())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const active = PAGES.find((p) => p.key === page) ?? PAGES[0]
  // Each page's URL settings (build filters, map region) come back when you return to it
  const queries = useRef<Record<string, string>>({})
  const go = (key: string | null) => {
    if (key) {
      queries.current[active.key] = window.location.hash.split('?')[1] ?? ''
      const query = queries.current[key]
      window.location.hash = `#/${key}${query ? `?${query}` : ''}`
    }
    close()
  }

  useShortcuts([
    ...PAGES.map((p, i): [string, () => void] => [String(i + 1), () => go(p.key)]),
    ['t', toggleScheme],
    ['shift+/', helpControls.toggle],
  ])

  return (
    <AppShell header={{ height: 56 }} padding={0}>
      <AppShell.Header className="app-header">
        <Group h="100%" px="lg" gap="xl" wrap="nowrap">
          <Group gap={8} wrap="nowrap">
            <Burger opened={menu} onClick={toggle} hiddenFrom="sm" size="sm" />
            <div className="logo">d20</div>
            <Text fw={700} size="md" visibleFrom="xs">Damage Lab</Text>
            <Text size="xs" c="dimmed" visibleFrom="lg">Baldur's Gate 3 and D&amp;D 5e</Text>
          </Group>
          <Tabs value={active.key} onChange={go} variant="pills" radius="md" visibleFrom="sm" classNames={{ list: 'nav-tabs' }}>
            <Tabs.List>
              {PAGES.map((p) => <Tabs.Tab key={p.key} value={p.key} leftSection={<p.icon size={16} />}>{p.label}</Tabs.Tab>)}
            </Tabs.List>
          </Tabs>
          <div style={{ flex: 1 }} />
          <Group gap={6} wrap="nowrap">
            <Tooltip label="Keyboard shortcuts (?)">
              <ActionIcon variant="default" size="lg" onClick={helpControls.open} aria-label="Keyboard shortcuts" visibleFrom="sm"><IconKeyboard size={18} /></ActionIcon>
            </Tooltip>
            <Tooltip label={`${scheme === 'dark' ? 'Light' : 'Dark'} theme (t)`}>
              <ActionIcon variant="default" size="lg" onClick={toggleScheme} aria-label="Theme">{scheme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}</ActionIcon>
            </Tooltip>
            <SessionMenu />
          </Group>
        </Group>
      </AppShell.Header>
      <Modal opened={help} onClose={helpControls.close} title="Keyboard shortcuts" size="sm">
        <Table>
          <Table.Tbody>
            {SHORTCUTS.map(([keys, what]) => <Table.Tr key={keys}><Table.Td><Kbd>{keys}</Kbd></Table.Td><Table.Td>{what}</Table.Td></Table.Tr>)}
          </Table.Tbody>
        </Table>
      </Modal>
      <Drawer opened={menu} onClose={close} size={260} title="Damage Lab">
        <Stack gap={4}>
          {PAGES.map((p) => <NavLink key={p.key} label={p.label} leftSection={<p.icon size={18} />} active={p.key === active.key} onClick={() => go(p.key)} />)}
        </Stack>
      </Drawer>
      <AppShell.Main>
        {stale && (
          <Alert color="orange" py={6} radius={0} title="This page was built from older code">
            Rebuild it to see the latest version: <Code>cd frontend && npm install && npm run build</Code>, then restart the app.
          </Alert>
        )}
        <Container size="100%" px="lg" py="lg" maw={1680}>
          <active.page />
        </Container>
      </AppShell.Main>
    </AppShell>
  )
}
