import type { TournamentMetadata } from '@/lib/tournament-metadata'

type TournamentMetadataFieldsProps = {
  metadata?: TournamentMetadata
}

const fieldClass =
  'mt-1 block w-full rounded-md border border-gray-300 p-2 text-sm shadow-sm focus:border-mantis-500 focus:ring-mantis-500'

export function TournamentMetadataFields({
  metadata,
}: TournamentMetadataFieldsProps) {
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-semibold text-gray-900">Dati dell&apos;evento</legend>
      <div>
        <label htmlFor="location" className="block text-sm font-medium text-gray-700">
          Località
        </label>
        <input
          id="location"
          name="location"
          type="text"
          maxLength={120}
          defaultValue={metadata?.location ?? ''}
          className={fieldClass}
        />
      </div>
      <div>
        <label htmlFor="organizer" className="block text-sm font-medium text-gray-700">
          Organizzatore
        </label>
        <input
          id="organizer"
          name="organizer"
          type="text"
          maxLength={160}
          defaultValue={metadata?.organizer ?? ''}
          className={fieldClass}
        />
      </div>
      <div>
        <label htmlFor="referees" className="block text-sm font-medium text-gray-700">
          Arbitri
        </label>
        <textarea
          id="referees"
          name="referees"
          rows={3}
          maxLength={2000}
          defaultValue={metadata?.referees ?? ''}
          aria-describedby="referees-hint"
          className={fieldClass}
        />
        <p id="referees-hint" className="mt-1 text-xs text-gray-500">
          Inserisci un arbitro per riga.
        </p>
      </div>
    </fieldset>
  )
}
