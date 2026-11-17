export const PAGE_SIZE = 25

export function paginate(total: number, requestedPage?: string) {
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const parsed = Number(requestedPage)
  const page = Number.isSafeInteger(parsed) && parsed > 0 ? Math.min(parsed, pageCount) : 1
  return { page, pageCount, skip: (page - 1) * PAGE_SIZE }
}
