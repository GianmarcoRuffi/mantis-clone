'use server'

import { revalidatePath } from 'next/cache'
import { requireStaff } from '@/lib/access'
import { importCatalog, previewCatalog, type CatalogCounts } from '@/lib/catalog'
import { CATALOG_FILE_MAX_BYTES, parseCatalog, type CatalogV1 } from '@/lib/catalog-format'
import { prisma } from '@/lib/db'

type CatalogReadResult =
  | { ok: true; catalog: CatalogV1 }
  | { ok: false; error: string }

export type CatalogActionResult =
  | { ok: true; counts: CatalogCounts }
  | { ok: false; error: string }

async function readUploadedCatalog(formData: FormData): Promise<CatalogReadResult> {
  const file = formData.get('catalog')
  if (!(file instanceof File)) {
    return { ok: false, error: 'Seleziona un file JSON del catalogo.' }
  }
  if (file.size > CATALOG_FILE_MAX_BYTES) {
    return { ok: false, error: 'Il file supera il limite di 5 MiB.' }
  }

  let input: unknown
  try {
    input = JSON.parse(await file.text())
  } catch (error) {
    if (error instanceof SyntaxError) {
      return { ok: false, error: 'Il file non contiene JSON valido.' }
    }
    throw error
  }

  try {
    return { ok: true, catalog: parseCatalog(input) }
  } catch (error) {
    if (error instanceof Error) return { ok: false, error: error.message }
    throw error
  }
}

export async function previewUploadedCatalog(formData: FormData): Promise<CatalogActionResult> {
  await requireStaff()
  const result = await readUploadedCatalog(formData)
  if (!result.ok) return result
  return { ok: true, counts: await previewCatalog(prisma, result.catalog) }
}

export async function importUploadedCatalog(formData: FormData): Promise<CatalogActionResult> {
  await requireStaff()
  const result = await readUploadedCatalog(formData)
  if (!result.ok) return result

  const counts = await importCatalog(prisma, result.catalog)
  revalidatePath('/data')
  revalidatePath('/tournaments')
  return { ok: true, counts }
}
