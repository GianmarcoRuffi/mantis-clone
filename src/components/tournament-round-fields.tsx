'use client'

import { useState } from 'react'
import { TOURN_TYPE } from '@/lib/constants'
import { TournamentRoundCountControl } from '@/components/tournament-round-count-control'

export function TournamentRoundFields() {
  const [type, setType] = useState(TOURN_TYPE.SWISS)
  const control = 'mt-1 block w-full rounded-md border border-gray-300 p-2 text-sm'
  return <div className="grid grid-cols-2 gap-4">
    <label>Tipo
      <select className={control} name="type" value={type} onChange={e => setType(e.target.value)}>
        <option value={TOURN_TYPE.SWISS}>Svizzera</option>
        <option value={TOURN_TYPE.SINGLE_ELIM}>Eliminazione Singola</option>
      </select>
    </label>
    {type === TOURN_TYPE.SWISS && <div>
      <TournamentRoundCountControl />
    </div>}
  </div>
}
