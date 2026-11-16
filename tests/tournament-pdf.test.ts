import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createTournamentPdf } from '../src/lib/tournament-pdf'

test('PDF multipagina con intestazioni, nomi accentati e tutte le righe', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'mantis-pdf-'))
  try {
    const pdf = await createTournamentPdf({ title: 'Torneo Città', subtitle: 'Classifica - Round 3', headers: ['#', 'Giocatore', 'Pts'], widths: [.1, .7, .2], rows: Array.from({ length: 100 }, (_, i) => [{ text: String(i + 1) }, { text: `José André Giocatore ${i + 1}` }, { text: '9' }]) })
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-')
    const file = path.join(directory, 'test.pdf')
    writeFileSync(file, pdf)
    const text = execFileSync('pdftotext', [file, '-'], { encoding: 'utf8' })
    assert.match(text, /José André Giocatore 100/)
    assert.match(text, /Pagina 1 di/)
    const pages = text.split('\f').filter(p => p.trim())
    assert.ok(pages.length > 1)
    for (const page of pages) {
      assert.match(page, /Classifica - Round 3/)
      assert.match(page, /Giocatore/)
      assert.match(page, /Pagina \d+ di/)
    }
  } finally { rmSync(directory, { recursive: true, force: true }) }
})
