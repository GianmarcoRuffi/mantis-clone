'use client'

import { useState } from 'react'
import { TOURN_TYPE } from '@/lib/constants'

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
      <label>Round totali
        <select className={control} name="roundCountMode">
          <option value="AUTO">Automatici dagli iscritti</option>
          <option value="MANUAL">Personalizzati (numero sotto)</option>
        </select>
      </label>
      <input aria-label="Numero turni personalizzato" className={control} type="number" name="roundCount" defaultValue={4} min={1} />
    </div>}
  </div>
}
