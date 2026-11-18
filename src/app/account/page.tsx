import { requireSession } from '@/lib/access'
import { changePassword,logout } from '@/lib/staff-actions'
export default async function Account({searchParams}:{searchParams:Promise<{errore?:string}>}) {
  const user = await requireSession()
  return <section className="staff-panel"><h1>Account {user.username}</h1>{user.mustChange && <p>Per accedere imposta una nuova password.</p>}
  <form action={changePassword} className="grid max-w-sm gap-4"><label>Password attuale <input type="password" name="old" autoComplete="current-password" required /></label>
  <label>Nuova password (almeno 12 caratteri) <input type="password" name="password" autoComplete="new-password" minLength={12} required /></label>
  {(await searchParams).errore && <p role="alert">Verifica la password attuale e scegli una nuova password diversa.</p>}
  <button>Cambia password</button></form><form action={logout}><button>Esci</button></form></section>
}
