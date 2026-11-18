export const OFFICIAL_UDE_ID_PATTERN = '[0-9]{9,10}'
export const INVALID_UDE_ID_MESSAGE = 'Inserisci un UDE ID di 9 cifre o un Konami Card Game ID di 10 cifre.'
export const OPTIONAL_UDE_ID_HINT = 'UDE: 9 cifre. Konami: 10 cifre. Lascia vuoto per generare un ID temporaneo, ad esempio 2601X9149.'
export const TEMPORARY_UDE_CONFLICT = 'temporary-ude-conflict'

const officialUdeId = new RegExp(`^${OFFICIAL_UDE_ID_PATTERN}$`)

export function isOfficialUdeId(value: string) {
  return officialUdeId.test(value)
}

export function isCircuitUdeId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9]{4}[A-Z][0-9]{4}$/i.test(value)
}

export function isTemporaryUdeId(value: string) {
  return isCircuitUdeId(value) || /^[A-Z][0-9]{8}$/.test(value)
}

export function isLegacyTemporaryUdeId(value: string) {
  return /^atmp/i.test(value)
}
