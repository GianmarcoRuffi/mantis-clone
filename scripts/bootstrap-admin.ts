import { randomBytes } from 'node:crypto'
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'
import { hashPassword } from '../src/lib/password'
const db = new PrismaClient()
async function main() {
  if (await db.staffUser.count({where:{role:'ADMIN'}})) return
  const dir = join(homedir(),'.local/share/mantis/online')
  mkdirSync(dir,{recursive:true,mode:0o700})
  const file = join(dir,'admin-iniziale.txt')
  let password = randomBytes(24).toString('base64url') + 'A!'
  try { writeFileSync(file,password+'\n',{mode:0o600,flag:'wx'}) }
  catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
    password = readFileSync(file,'utf8').trim()
  }
  await db.staffUser.create({data:{username:'admin',role:'ADMIN',passwordHash:await hashPassword(password)}})
}
main().catch(()=>{console.error('Creazione admin fallita');process.exitCode=1}).finally(()=>db.$disconnect())
