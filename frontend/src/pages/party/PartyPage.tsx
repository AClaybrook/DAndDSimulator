import { ActionIcon, Badge, Button, Center, Grid, Group, Loader, Menu, Paper, Stack, Tabs, Text } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { IconDots, IconSend, IconTrophy, IconUsersGroup } from '@tabler/icons-react'
import { useState } from 'react'
import { bg3, type Enemy, type PlannerOptions } from '../../api'
import { FightBar } from '../../components/FightBar'
import { PageHeader } from '../../components/Layout'
import { useEvaluation, useOptions } from '../../options'
import { ACTS, useParty } from '../../party'
import { MAX_CHARACTERS, useSimulator } from '../../store'
import { BuffsTab } from './BuffsTab'
import { BuildTab } from './BuildTab'
import { DamageTab } from './DamageTab'
import { GearTab } from './GearTab'
import { LootTab } from './LootTab'
import { contestedCount } from './loot'
import { AddMember, PartyStrip } from './PartyStrip'
import { SavedParties } from './SavedParties'
import { TeamTab } from './TeamTab'
import { WhatIfsTab } from './WhatIfsTab'

export function PartyPage() {
  const options = useOptions()
  if (!options.data) return <Center h={300}><Loader /></Center>
  return <Party options={options.data} />
}

function Party({ options }: { options: PlannerOptions }) {
  const { party, selected, act, enemy, setParty } = useParty()
  const { addCharacter, setEnemy } = useSimulator()
  const [sending, setSending] = useState(false)
  const [saved, setSaved] = useState(false)
  const evaluation = useEvaluation()
  const narrow = useMediaQuery('(max-width: 75em)')
  // While an edit is worked out, a just added member has no numbers yet
  const member = evaluation.data?.members[selected]
  const conflicts = evaluation.data?.conflicts ?? []
  const contested = contestedCount(conflicts)

  // Compiled characters into the Simulator (as new characters, up to its limit) with the same enemy, then open it
  const send = async (at: string | null, index: number | null) => {
    setSending(true)
    try {
      for (const c of await bg3.toSimulator(party, at, index)) addCharacter(c)
      setEnemy(enemy ?? options.typicalEnemies[at ?? act] as Enemy)
      window.location.hash = '#/simulator'
    } finally { setSending(false) }
  }

  return (
    <>
      <PageHeader title="Party" subtitle="Who plays what, who gets which item, and how hard it all hits"
        actions={<>
          {party.length > 0 && <AddMember options={options} />}
          <Menu position="bottom-end">
            <Menu.Target><ActionIcon variant="default" size={34} aria-label="More" loading={sending}><IconDots size={18} /></ActionIcon></Menu.Target>
            <Menu.Dropdown>
              <Menu.Item leftSection={<IconUsersGroup size={14} />} onClick={() => setSaved(true)}>Saved parties...</Menu.Item>
              {party.length > 0 && <>
                <Menu.Label>Send to the simulator (holds {MAX_CHARACTERS})</Menu.Label>
                {ACTS.map((a) => <Menu.Item key={a} leftSection={<IconSend size={14} />} onClick={() => send(a, null)}>Whole party at Act {a}</Menu.Item>)}
                {party[selected] && <Menu.Item leftSection={<IconSend size={14} />} onClick={() => send(null, selected)}>{party[selected].name}, every act</Menu.Item>}
              </>}
            </Menu.Dropdown>
          </Menu>
        </>} />
      {!party.length ? (
        <Paper withBorder p="xl">
          <Stack align="center" gap="sm" py="xl">
            <Text fw={600} fz="lg">Nobody here yet</Text>
            <Text size="sm" c="dimmed" ta="center" maw={420}>Add a build for each player. Builds that want the same items are flagged, and you settle who gets what here.</Text>
            <Group gap="xs" justify="center">
              <Button leftSection={<IconTrophy size={16} />} component="a" href="#/builds">Browse builds</Button>
              <AddMember options={options} />
              <Button variant="default" onClick={() => setParty(options.defaultParty)}>Try the example party</Button>
            </Group>
          </Stack>
        </Paper>
      ) : (
        <>
          <FightBar options={options} />
          <PartyStrip options={options} evaluation={evaluation.data} />
          <Grid mt="md" gap="md">
            <Grid.Col span={{ base: 12, lg: 6 }}>
              <Paper p="md" withBorder style={narrow ? undefined : { position: 'sticky', top: 64 }}>
                <Tabs defaultValue="damage" keepMounted={false}>
                  <Tabs.List mb="sm">
                    <Tabs.Tab value="damage">Damage</Tabs.Tab>
                    <Tabs.Tab value="loot" rightSection={contested ? <Badge size="xs" color="orange">{contested}</Badge> : null}>Loot</Tabs.Tab>
                    <Tabs.Tab value="team">Team</Tabs.Tab>
                  </Tabs.List>
                  <Tabs.Panel value="damage"><DamageTab options={options} evaluation={evaluation.data} /></Tabs.Panel>
                  <Tabs.Panel value="loot"><LootTab options={options} conflicts={conflicts} /></Tabs.Panel>
                  <Tabs.Panel value="team"><TeamTab options={options} /></Tabs.Panel>
                </Tabs>
              </Paper>
            </Grid.Col>
            <Grid.Col span={{ base: 12, lg: 6 }}>
              <Paper p="md" withBorder>
                <Text fw={650} mb={6} truncate>{party[selected]?.name}</Text>
                <Tabs defaultValue="gear" keepMounted={false}>
                  <Tabs.List mb="md">
                    <Tabs.Tab value="gear">Gear</Tabs.Tab>
                    <Tabs.Tab value="build">Build</Tabs.Tab>
                    <Tabs.Tab value="buffs">Buffs</Tabs.Tab>
                    <Tabs.Tab value="what-ifs">What-ifs</Tabs.Tab>
                  </Tabs.List>
                  <Tabs.Panel value="gear"><GearTab options={options} result={member} /></Tabs.Panel>
                  <Tabs.Panel value="build"><BuildTab options={options} result={member} /></Tabs.Panel>
                  <Tabs.Panel value="buffs"><BuffsTab options={options} result={member} /></Tabs.Panel>
                  <Tabs.Panel value="what-ifs"><WhatIfsTab options={options} /></Tabs.Panel>
                </Tabs>
              </Paper>
            </Grid.Col>
          </Grid>
        </>
      )}
      <SavedParties options={options} opened={saved} onClose={() => setSaved(false)} />
    </>
  )
}
