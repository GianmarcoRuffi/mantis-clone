import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import Link from 'next/link'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'Mantis Clone',
  description: 'Tournament management system',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <nav className="bg-indigo-700 text-white p-4 shadow-md">
          <div className="container mx-auto flex flex-wrap justify-between items-center gap-3">
            <Link href="/" className="text-xl font-bold">
              Mantis Clone
            </Link>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <Link href="/" className="hover:text-indigo-200">
                Home
              </Link>
              <Link href="/tournaments" className="hover:text-indigo-200">
                Tornei
              </Link>
              <Link href="/players" className="hover:text-indigo-200">
                Giocatori
              </Link>
            </div>
          </div>
        </nav>
        <main className="container mx-auto min-w-0 p-4 sm:p-8">{children}</main>
      </body>
    </html>
  )
}
