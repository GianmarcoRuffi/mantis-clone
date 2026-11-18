import { tiers } from '@/lib/rating'

type TournamentRatingFieldsProps = {
  publication?: { tier: string | null; date: Date }
}

const controlClass = 'block h-11 w-full min-w-0 rounded-md border border-slate-400 bg-white px-3 text-base text-slate-900 shadow-sm focus:border-mantis-700 focus:outline-none focus:ring-2 focus:ring-mantis-600 focus:ring-offset-2 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-100 disabled:text-slate-600'

export function TournamentRatingFields({ publication }: TournamentRatingFieldsProps) {
  const categoryName = publication ? 'tier' : 'ratingTier'
  const dateName = publication ? 'date' : 'playedAt'
  const localDate = publication &&
    new Date(publication.date.getTime() - publication.date.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 16)

  return (
    <div className="grid min-w-0 max-w-xl gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:gap-4">
      <div className="min-w-0 space-y-1.5">
        <label htmlFor={categoryName} className="block text-sm font-medium text-slate-700">Categoria</label>
        <select
          className={controlClass}
          id={categoryName}
          name={categoryName}
          defaultValue={publication ? publication.tier || '' : 'Local'}
          required={Boolean(publication)}
        >
          {publication && <option value="">Seleziona una categoria</option>}
          {Object.entries(tiers).map(([name, k]) => (
            <option key={name} value={name}>{publication ? `${name} · K${k}` : name}</option>
          ))}
        </select>
      </div>
      <div className="min-w-0 space-y-1.5">
        <label htmlFor={dateName} className="block text-sm font-medium text-slate-700">Data e ora di gioco</label>
        <input
          className={controlClass}
          type="datetime-local"
          id={dateName}
          name={dateName}
          defaultValue={localDate}
          required={Boolean(publication)}
        />
      </div>
    </div>
  )
}
