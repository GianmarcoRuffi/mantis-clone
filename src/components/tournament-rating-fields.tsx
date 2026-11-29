import { todayInItaly } from '@/lib/tournament-date'
import { tiers } from '@/lib/rating'

type TournamentRatingFieldsProps = {
  publication?: { tier: string | null; date: Date }
}

const controlClass = 'block h-11 w-full min-w-0 rounded-md border border-slate-400 bg-white px-3 text-base text-slate-900 shadow-sm focus:border-mantis-700 focus:outline-none focus:ring-2 focus:ring-mantis-600 focus:ring-offset-2 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-100 disabled:text-slate-600'

export function TournamentRatingFields({ publication }: TournamentRatingFieldsProps) {
  const categoryName = publication ? 'tier' : 'ratingTier'
  const dateName = publication ? 'date' : 'playedAt'
  const localDate = publication ? publication.date.toISOString().slice(0, 10) : todayInItaly()

  return (
    <div className="grid min-w-0 max-w-xl gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:gap-4">
      <div className="min-w-0 space-y-1.5">
        <label htmlFor={categoryName} className="block text-sm font-medium text-slate-700">Categoria</label>
        {publication?.tier ? (
          <>
            <input type="hidden" name="tier" value={publication.tier || ''} />
            <p id={categoryName} className="flex h-11 items-center rounded-md border border-slate-300 bg-slate-50 px-3 text-slate-700">
              {publication.tier ? `${publication.tier} · K${tiers[publication.tier as keyof typeof tiers]}` : 'Categoria non impostata'}
            </p>
          </>
        ) : (
          <select
            className={controlClass}
            id={categoryName}
            name={categoryName}
            defaultValue={publication ? '' : 'Local'}
            required
          >
            {publication && <option value="" disabled>Seleziona categoria</option>}
            {Object.entries(tiers).map(([name, k]) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        )}
      </div>
      <div className="min-w-0 space-y-1.5">
        <label htmlFor={dateName} className="block text-sm font-medium text-slate-700">Data di gioco</label>
        <input
          className={controlClass}
          type="date"
          id={dateName}
          name={dateName}
          defaultValue={localDate}
          required
        />
      </div>
    </div>
  )
}
