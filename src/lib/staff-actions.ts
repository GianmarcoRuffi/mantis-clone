'use server'
import { randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { prisma } from './db'
import { cookieName, digest, requireAdmin, requireSession } from './access'
import { hashPassword, verifyPassword } from './password'

const field = (form: FormData, key: string) => String(form.get(key) ?? '')
const usernameOf = (form: FormData) => field(form,'username').trim().toLowerCase()
const validName = (name: string) => /^[a-z0-9._-]{3,48}$/.test(name)
const validPassword = (password: string) => password.length >= 12 && password.length <= 256
export async function login(form: FormData) {
  const username = usernameOf(form)
  const password = field(form,'password')
  if (!validName(username) || password.length > 256) redirect('/login?errore=1')
  const now = Date.now()
  const bucket = Math.floor(now / 900000)
  const key = digest(username + ':' + bucket)
  await prisma.loginWindow.deleteMany({where:{until:{lt:new Date(now)}}})
  const attempts = await prisma.loginWindow.upsert({where:{key},create:{key,attempts:1,until:new Date((bucket+1)*900000)},update:{attempts:{increment:1}}})
  if (attempts.attempts > 10) redirect('/login?errore=1')
  const user = await prisma.staffUser.findUnique({where:{username}})
  const ok = await verifyPassword(password,user?.passwordHash ?? 'unused.'.concat('00'.repeat(64)))
  if (!user?.active || !ok) redirect('/login?errore=1')
  const token = randomBytes(32).toString('hex')
  const expires = new Date(now + 12*3600000)
  await prisma.$transaction(async tx => {
    const current = await tx.staffUser.updateMany({where:{id:user.id,active:true,passwordHash:user.passwordHash},data:{active:true}})
    if (!current.count) throw Error('Accesso scaduto')
    await tx.staffSession.deleteMany({where:{expires:{lte:new Date()}}})
    await tx.staffSession.create({data:{userId:user.id,hash:digest(token),expires}})
    await tx.loginWindow.deleteMany({where:{key}})
  })
  ;(await cookies()).set(cookieName,token,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',expires})
  redirect(user.mustChange ? '/account' : '/')
}
export async function logout() {
  const jar = await cookies()
  const token = jar.get(cookieName)?.value
  if (token) await prisma.staffSession.deleteMany({where:{hash:digest(token)}})
  jar.delete(cookieName)
  redirect('/login')
}
export async function changePassword(form:FormData) {
  const user = await requireSession()
  const current = await prisma.staffUser.findUniqueOrThrow({where:{id:user.id}})
  const password = field(form,'password')
  const old = field(form,'old')
  if (!validPassword(password) || old === password || old.length > 256 || !await verifyPassword(old,current.passwordHash)) redirect('/account?errore=1')
  const passwordHash = await hashPassword(password)
  await prisma.$transaction(async tx => {
    await tx.staffUser.update({where:{id:user.id,passwordHash:current.passwordHash,active:true},data:{passwordHash,mustChange:false}})
    await tx.staffSession.deleteMany({where:{userId:user.id}})
  })
  await logout()
}
export async function manageStaff(form:FormData) {
  await requireAdmin()
  const username = usernameOf(form)
  const action = field(form,'action')
  const password = field(form,'password')
  if (!validName(username) || (action !== 'disable' && !validPassword(password))) redirect('/staff?errore=1')
  if (action === 'create') {
    if (await prisma.staffUser.findUnique({where:{username}})) redirect('/staff?errore=1')
    await prisma.staffUser.create({data:{username,passwordHash:await hashPassword(password)}})
  } else if (action === 'reset' || action === 'disable') {
    const data = action === 'disable' ? {active:false} : {active:true,passwordHash:await hashPassword(password),mustChange:true}
    await prisma.$transaction(async tx => {
      const user = await tx.staffUser.update({where:{username,role:'STAFF'},data})
      await tx.staffSession.deleteMany({where:{userId:user.id}})
    })
  }
  revalidatePath('/staff')
  redirect('/staff')
}
