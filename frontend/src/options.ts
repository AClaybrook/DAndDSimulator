// What the Builds and Party pages share from the server: the options (items, buffs, classes...) and the party's evaluation
import { useDebouncedValue } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { bg3, type ItemOption, type PlannerOptions } from './api'
import { useFight, useParty } from './party'

export const useOptions = () => useQuery({ queryKey: ['planner-options'], queryFn: bg3.options, staleTime: Infinity })

export const useItems = (options: PlannerOptions | undefined) =>
  useMemo(() => new Map<string, ItemOption>(Object.values(options?.items ?? {}).flat().map((o) => [o.value, o])), [options])

// Worked out again shortly after each edit. The number of enemies and the synergies switch only pick from the answer
export function useEvaluation() {
  const party = useParty((s) => s.party)
  const fight = useFight()
  const key = JSON.stringify({ party, enemy: fight.enemy, attackBonus: fight.attackBonus })
  const [debounced] = useDebouncedValue(key, 200)
  return useQuery({
    queryKey: ['evaluate', debounced],
    queryFn: () => { const v = JSON.parse(debounced); return bg3.evaluate(v.party, { ...fight, enemy: v.enemy, attackBonus: v.attackBonus }) },
    enabled: party.length > 0,
    placeholderData: (previous) => previous,
  })
}
