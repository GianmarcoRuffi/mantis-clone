import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createHash } from 'node:crypto'
import { prisma } from './db'

export const cookieName = 'mantis_session'
export const digest = (value: string) => createHash('sha256').update(value).digest('hex')
export function localMode() {
  return !process.env.VERCEL && process.env.DATABASE_URL?.startsWith('file:') && process.env.MANTIS_LOGIN !== 'required'
}
export async function currentStaff() {
  const token = (await cookies()).get(cookieName)?.value
  if (!token) return null
  const row = await prisma.staffSession.findUnique({where:{hash:digest(token)},include:{user:{select:{id:true,username:true,active:true,mustChange:true,role:true}}}})
  return row && row.expires > new Date() && row.user.active ? row.user : null
}
export async function requireSession() {
  const user = await currentStaff()
  if (!user) redirect('/login')
  return user
}
export async function requireStaff() {
  if (localMode()) return
  const user = await requireSession()
  if (user.mustChange) redirect('/account')
}
export async function requireAdmin() {
  const user = await requireSession()
  if (user.mustChange) redirect('/account')
  if (user.role !== 'ADMIN') redirect('/')
  return user
}
