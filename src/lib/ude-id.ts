export const OFFICIAL_UDE_ID_PATTERN = '[0-9]{9,10}'
export const INVALID_UDE_ID_MESSAGE = 'Inserisci un UDE ID di 9 cifre o un Konami Card Game ID di 10 cifre.'
export const OPTIONAL_UDE_ID_HINT = 'UDE: 9 cifre. Konami: 10 cifre. Lascia vuoto per generare un ID temporaneo, ad esempio A00000000.'

const officialUdeId = new RegExp(`^${OFFICIAL_UDE_ID_PATTERN}$`)

export function isOfficialUdeId(value: string) {
  return officialUdeId.test(value)
}

export function isTemporaryUdeId(value: string) {
  return /^(?:[A-Z][0-9]{8}|0[0-9]{3}[A-Z][0-9]{4})$/.test(value)
}

export function isLegacyTemporaryUdeId(value: string) {
  return /^atmp/i.test(value)
}
