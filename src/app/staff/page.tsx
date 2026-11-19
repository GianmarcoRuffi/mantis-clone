import { passwordHint, passwordInput } from '@/lib/password-policy'
import { requireAdmin } from '@/lib/access'
import { manageStaff } from '@/lib/staff-actions'
import { prisma } from '@/lib/db'
export default async function Staff({searchParams}:{searchParams:Promise<{errore?:string}>}) {
  await requireAdmin()
  const users = await prisma.staffUser.findMany({where:{role:'STAFF'},select:{username:true,active:true},orderBy:{username:'asc'}})
  return <section className="staff-panel"><h1>Gestione staff</h1>{(await searchParams).errore && <p role="alert">Verifica username e password. Per creare un account scegli uno username libero.</p>}
  <p>{passwordHint}</p>
  <form action={manageStaff} className="flex flex-wrap gap-3"><label>Username <input name="username" pattern="[a-z0-9._\-]{3,48}" required /></label>
  <label>Password temporanea <input name="password" type="password" {...passwordInput} required /></label><button name="action" value="create">Crea account</button></form>
  {users.map(user=><form action={manageStaff} key={user.username} className="flex flex-wrap gap-3"><input type="hidden" name="username" value={user.username}/>
  <strong>{user.username} · {user.active?'Attivo':'Disattivato'}</strong><label>Nuova password temporanea <input type="password" name="password" {...passwordInput} required/></label>
  <button name="action" value="reset">Reimposta e abilita</button>{user.active && <button name="action" value="disable" formNoValidate>Disattiva</button>}</form>)}</section>
}
