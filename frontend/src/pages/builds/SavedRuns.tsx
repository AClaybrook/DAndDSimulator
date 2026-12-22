// Less used: keep the party's numbers to compare against later, and bring in builds from a document
import { Button, Modal, Select, Stack, Switch, Text, TextInput } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { bg3 } from '../../api'
import { useParty } from '../../party'

export function SavedRuns({ opened, onClose, compareId, setCompareId, readOnly }: {
  opened: boolean; onClose: () => void; compareId: string | null; setCompareId: (id: string | null) => void; readOnly: boolean
}) {
  const party = useParty((s) => s.party)
  const client = useQueryClient()
  const [label, setLabel] = useState('')
  const [withVariants, setWithVariants] = useState(false)
  const runs = useQuery({ queryKey: ['runs'], queryFn: bg3.runs, enabled: opened })
  const save = useMutation({ mutationFn: () => bg3.saveRun(party, label, withVariants), onSuccess: () => client.invalidateQueries({ queryKey: ['runs'] }) })
  return (
    <Modal opened={opened} onClose={onClose} title="Saved runs">
      <Stack>
        <Select label="Compare with" description="Adds a Change column to All builds. Runs are saved on Tactician against the typical enemies" placeholder="Nothing" clearable value={compareId}
          onChange={(v) => { setCompareId(v); if (v) onClose() }}
          data={(runs.data ?? []).map((r) => ({ value: String(r.id), label: `#${r.id} ${r.created.slice(0, 16).replace('T', ' ')} · ${r.label || r.kind} (${r.count})` }))} />
        {!readOnly && (
          <Stack gap="xs">
            <TextInput label="Save your party's numbers" placeholder="Label (optional)" value={label} onChange={(e) => setLabel(e.currentTarget.value)} />
            <Switch size="xs" label="Also search for better gear (about 4 s a member)" checked={withVariants} onChange={(e) => setWithVariants(e.currentTarget.checked)} />
            <Button size="xs" loading={save.isPending} disabled={!party.length} onClick={() => save.mutate()}>Save</Button>
            {save.data && <Text size="xs" c="teal">Saved run #{save.data.id} ({save.data.rows} rows)</Text>}
          </Stack>
        )}
      </Stack>
    </Modal>
  )
}

export function ImportDoc({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const client = useQueryClient()
  const [url, setUrl] = useState('')
  const load = useMutation({
    mutationFn: async () => {
      const result = await bg3.importDoc(url)
      if (result.problems) throw new Error(result.problems.join('; '))
      return result.builds ?? []
    },
    onSuccess: () => { client.invalidateQueries({ queryKey: ['planner-options'] }); client.invalidateQueries({ queryKey: ['builds'] }) },
  })
  const notes = (load.data ?? []).reduce((n, b) => n + b.notes.length, 0)
  return (
    <Modal opened={opened} onClose={onClose} title="Import builds from a document">
      <Stack gap="xs">
        <TextInput label="Document link" description="A Google Doc shared by link, with 'Build N: Title' sections (docs/bg3_build_format.md). It is only read, and replaces the build doc's builds here"
          placeholder="https://docs.google.com/document/d/..." value={url} onChange={(e) => setUrl(e.currentTarget.value)} />
        <Button size="xs" loading={load.isPending} disabled={!url} onClick={() => load.mutate()}>Import</Button>
        {load.data && <Text size="xs" c="teal">Imported {load.data.length} builds{notes ? `, ${notes} details guessed or not matched` : ''}</Text>}
        {load.error && <Text size="xs" c="red">{load.error.message}</Text>}
      </Stack>
    </Modal>
  )
}
