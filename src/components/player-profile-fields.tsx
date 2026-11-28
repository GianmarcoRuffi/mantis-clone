import type { PlayerProfileData } from '@/lib/player-profile'

type PlayerProfileFieldsProps = {
  profile?: Partial<Omit<PlayerProfileData, 'gender'>> & { gender?: string | null }
  defaultOpen?: boolean
}

const inputClassName = 'mt-1 block w-full rounded-md border border-gray-300 p-2 text-sm shadow-sm focus:border-mantis-500 focus:ring-mantis-500'
const labelClassName = 'block text-sm font-medium text-gray-700'
const autocompleteByField: Record<string, string> = {
  address: 'street-address',
  city: 'address-level2',
  state: 'address-level1',
  postalCode: 'postal-code',
  country: 'country-name',
  primaryPhone: 'tel',
  secondaryPhone: 'tel',
  primaryEmail: 'email',
  secondaryEmail: 'email',
}

function textField(
  name: string,
  label: string,
  value: string | null | undefined,
  type = 'text',
) {
  return (
    <div key={name}>
      <label htmlFor={name} className={labelClassName}>{label}</label>
      <input
        id={name}
        type={type}
        name={name}
        defaultValue={value ?? ''}
        autoComplete={autocompleteByField[name]}
        className={inputClassName}
      />
    </div>
  )
}

export function PlayerProfileFields({ profile, defaultOpen = false }: PlayerProfileFieldsProps) {
  return (
    <details open={defaultOpen} className="rounded-lg border border-gray-200 bg-gray-50 p-4">
      <summary className="cursor-pointer font-medium text-gray-900">
        Dati anagrafici e contatti
      </summary>
      <p className="mt-2 text-sm text-gray-600">
        Queste informazioni restano nel gestionale e non vengono inviate alla classifica condivisa.
      </p>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="flex items-center gap-2 text-sm font-medium text-gray-700 sm:col-span-2">
          <input
            type="checkbox"
            name="isLocal"
            value="true"
            defaultChecked={profile?.isLocal ?? false}
            className="rounded border-gray-300 text-mantis-700 focus:ring-mantis-500"
          />
          Giocatore locale
        </label>
        {textField('address', 'Indirizzo', profile?.address)}
        {textField('city', 'Città', profile?.city)}
        {textField('state', 'Stato / provincia', profile?.state)}
        {textField('postalCode', 'CAP', profile?.postalCode)}
        {textField('country', 'Nazione', profile?.country)}
        <div>
          <label htmlFor="dateOfBirth" className={labelClassName}>Data di nascita</label>
          <input
            id="dateOfBirth"
            type="date"
            name="dateOfBirth"
            defaultValue={profile?.dateOfBirth?.toISOString().slice(0, 10) ?? ''}
            className={inputClassName}
          />
        </div>
        <div>
          <label htmlFor="gender" className={labelClassName}>Sesso</label>
          <select id="gender" name="gender" defaultValue={profile?.gender ?? ''} className={inputClassName}>
            <option value="">Non specificato</option>
            <option value="M">M</option>
            <option value="F">F</option>
          </select>
        </div>
        {textField('primaryPhone', 'Telefono principale', profile?.primaryPhone, 'tel')}
        {textField('secondaryPhone', 'Telefono alternativo', profile?.secondaryPhone, 'tel')}
        {textField('primaryEmail', 'Email principale', profile?.primaryEmail, 'email')}
        {textField('secondaryEmail', 'Email alternativa', profile?.secondaryEmail, 'email')}
      </div>
    </details>
  )
}
