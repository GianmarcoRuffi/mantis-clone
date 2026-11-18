import { login } from '@/lib/staff-actions'
export default async function Login({searchParams}:{searchParams:Promise<{errore?:string}>}) {
  return <section className="staff-panel"><h1>Accesso staff</h1><form action={login} className="grid max-w-sm gap-4">
    <label>Username <input name="username" autoComplete="username" required /></label>
    <label>Password <input name="password" type="password" autoComplete="current-password" required /></label>
    {(await searchParams).errore && <p role="alert">Accesso rifiutato. Controlla i dati o riprova tra 15 minuti.</p>}
    <button>Accedi</button>
  </form></section>
}
