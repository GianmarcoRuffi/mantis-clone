'use client'

import { useState } from 'react'

type Player = { id: string; firstName: string; lastName: string; udeId: string | null }
export function PlayerPicker({ players }: { players: Player[] }) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const tokens = query.toLocaleLowerCase().trim().split(/\s+/)
  const filtered = players.filter(p => tokens.every(t => `${p.lastName} ${p.firstName} ${p.udeId ?? ''}`.toLocaleLowerCase().includes(t)))
  return <div className="min-w-0 flex-1 space-y-2">
    <input aria-label="Cerca giocatore da iscrivere" placeholder="Nome, cognome o UDE ID" value={query} onChange={e => { setQuery(e.target.value); setSelected('') }} className="w-full rounded border p-2" />
    <select aria-label="Giocatore da iscrivere" name="playerId" required value={selected} onChange={e => setSelected(e.target.value)} className="w-full rounded border p-2" disabled={!filtered.length}>
      <option value="">{filtered.length ? 'Seleziona giocatore' : 'Nessun giocatore trovato'}</option>
      {filtered.map(p => <option key={p.id} value={p.id}>{p.lastName} {p.firstName}{p.udeId ? ` · ${p.udeId}` : ''}</option>)}
    </select>
  </div>
}
