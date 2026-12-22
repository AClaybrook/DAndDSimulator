import { Button, List, Modal, Select, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import type { PlannerOptions } from '../../api'
import { buildName } from '../../format'
import { useParty } from '../../party'

// Saved parties: build doc builds with their gear changes, the trade-offs worked out for them as what-ifs, and the takeaways
export function SavedParties({ options, opened, onClose }: { options: PlannerOptions; opened: boolean; onClose: () => void }) {
  const { party, setParty } = useParty()
  const [name, setName] = useState<string | null>(options.savedParties[0]?.name ?? null)
  const chosen = options.savedParties.find((p) => p.name === name)
  const load = () => {
    if (!chosen) return
    setParty(chosen.builds)
    onClose()
  }
  return (
    <Modal opened={opened} onClose={onClose} title="Saved parties" size="lg">
      <Stack>
        <Select label="Party" value={name} onChange={setName} data={options.savedParties.map((p) => p.name)} />
        {chosen && (
          <>
            <Text size="sm" c="dimmed">
              {chosen.builds.map((b) => buildName(b.name)).join(', ')}. Their trade-offs are in each one's What-ifs tab
              ({chosen.builds.reduce((n, b) => n + b.variants.length, 0)}).
            </Text>
            <div>
              <Text className="section-label" mb={4}>Takeaways</Text>
              <List size="sm" spacing={4}>{chosen.notes.map((n) => <List.Item key={n}>{n}</List.Item>)}</List>
            </div>
          </>
        )}
        <Button onClick={load} disabled={!chosen}>{party.length ? 'Load it in place of your party' : 'Load this party'}</Button>
      </Stack>
    </Modal>
  )
}
