import { requireStaff } from '@/lib/access'
import { getRatingToken } from '@/lib/rating-config'
import { DataManager } from './data-manager'

export default async function DataPage() {
  await requireStaff()
  const tokenConfigured = Boolean(await getRatingToken())

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Gestione dati</h1>
        <p className="mt-2 text-sm text-slate-600">
          Importa o esporta il catalogo dei giocatori e dei tornei e crea un backup locale.
        </p>
      </header>
      <DataManager
        isSqlite={process.env.DATABASE_URL?.startsWith('file:') ?? false}
        tokenConfigured={tokenConfigured}
        serverManaged={Boolean(process.env.VERCEL)}
      />
    </div>
  )
}
