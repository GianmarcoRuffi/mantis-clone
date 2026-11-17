import Link from 'next/link'

import { PAGE_SIZE } from '@/lib/pagination'

export function Pagination({ page, pageCount, total, pathname, query, label }: {
  page: number
  pageCount: number
  total: number
  pathname: string
  query?: string
  label: string
}) {
  const href = (target: number) => {
    const params = new URLSearchParams()
    if (query) params.set('q', query)
    params.set('page', String(target))
    return `${pathname}?${params}`
  }
  const buttonClass = 'rounded border px-3 py-2 text-sm hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600'
  return (
    <nav aria-label={`Paginazione ${label}`} className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <p className="text-slate-600">
        {total ? `${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, total)} di ${total}` : '0 risultati'}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {page > 1 ? <Link href={href(page - 1)} className={buttonClass}>Precedente</Link>
          : <span aria-disabled="true" className={`${buttonClass} text-slate-400`}>Precedente</span>}
        <span aria-current="page" className="px-1">Pagina {page} di {pageCount}</span>
        {page < pageCount ? <Link href={href(page + 1)} className={buttonClass}>Successiva</Link>
          : <span aria-disabled="true" className={`${buttonClass} text-slate-400`}>Successiva</span>}
      </div>
    </nav>
  )
}
