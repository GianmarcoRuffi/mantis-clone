import type { Metadata } from 'next'
import { currentStaff } from '@/lib/access'
import './globals.css'
import Link from 'next/link'
import Image from 'next/image'



export const metadata: Metadata = {
  title: 'Mantis 2.0',
  applicationName: 'Mantis 2.0',
  icons: { icon: '/mantis.ico' },
  description: 'Tournament management system',
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const staff = await currentStaff()
  return (
    <html lang="it">
      <body className="font-sans">
        <nav className="bg-mantis-500 text-mantis-950 p-4 shadow-md">
          <div className="container mx-auto flex flex-wrap justify-between items-center gap-3">
            <Link href="/" className="flex items-center gap-2 text-xl font-bold">
              <Image src="/mantis.ico" alt="" width={32} height={32} unoptimized />
              Mantis 2.0
            </Link>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <Link href="/" className="hover:text-mantis-900 hover:underline">
                Home
              </Link>
              <Link href="/tournaments" className="hover:text-mantis-900 hover:underline">
                Tornei
              </Link>
              <Link href="/players" className="hover:text-mantis-900 hover:underline">
                Giocatori
              </Link>
              {staff?.role === 'ADMIN' && <Link href="/staff">Staff</Link>}
              {staff && <Link href="/account">Account</Link>}
            </div>
          </div>
        </nav>
        <main className="container mx-auto min-w-0 p-4 sm:p-8">{children}</main>
      </body>
    </html>
  )
}
