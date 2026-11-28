import { requireStaff } from '@/lib/access'
import { exportCatalog } from '@/lib/catalog'
import { prisma } from '@/lib/db'

export const runtime = 'nodejs'

export async function GET() {
  await requireStaff()
  const catalog = await exportCatalog(prisma)

  return new Response(`${JSON.stringify(catalog, null, 2)}\n`, {
    headers: {
      'Cache-Control': 'no-store',
      'Content-Disposition': 'attachment; filename="mantis-catalog-v1.json"',
      'Content-Type': 'application/json; charset=utf-8',
    },
  })
}
