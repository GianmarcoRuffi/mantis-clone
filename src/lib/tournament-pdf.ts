import PDFDocument from 'pdfkit'
import path from 'node:path'

export type PdfCell = { text: string; winner?: boolean; dropped?: boolean }
export type TournamentPdf = {
  title: string
  subtitle: string
  headers: string[]
  widths: number[]
  rows: PdfCell[][]
}

export async function createTournamentPdf(data: TournamentPdf): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 36, bufferPages: true, info: { Title: data.title } })
  const chunks: Buffer[] = []
  const completed = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', chunk => chunks.push(chunk))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
  })
  const fonts = path.join(process.cwd(), 'assets/fonts')
  doc.registerFont('regular', path.join(fonts, 'DejaVuSans.ttf'))
  doc.registerFont('bold', path.join(fonts, 'DejaVuSans-Bold.ttf'))
  const width = doc.page.width - 72
  const widths = data.widths.map(w => w * width)
  let y = 36
  function heading() {
    doc.font('bold').fontSize(17).fillColor('#172033').text(data.title, 36, 36, { width })
    doc.font('regular').fontSize(10).fillColor('#475569').text(data.subtitle, 36, doc.y + 8, { width })
    y = doc.y + 18
    doc.rect(36, y, width, 28).fill('#e2e8f0')
    let x = 36
    data.headers.forEach((h, i) => {
      doc.font('bold').fontSize(9).fillColor('#172033').text(h, x + 6, y + 8, { width: widths[i] - 12, lineBreak: false })
      x += widths[i]
    })
    y += 28
  }
  heading()
  if (!data.rows.length) doc.font('regular').fontSize(10).text('Nessun dato disponibile.', 42, y + 12)
  data.rows.forEach((row, index) => {
    doc.font('regular').fontSize(9)
    const height = Math.min(600, Math.max(30, ...row.map((c, i) => doc.heightOfString(`${c.dropped ? '× ' : ''}${c.text}`, { width: widths[i] - 12 }) + 16)))
    if (y + height > doc.page.height - 60) { doc.addPage(); heading() }
    let x = 36
    row.forEach((cell, i) => {
      doc.rect(x, y, widths[i], height).fill(cell.winner ? '#dcfce7' : index % 2 ? '#f8fafc' : '#ffffff')
      if (cell.dropped) {
        doc.save().lineWidth(3).strokeColor('black').moveTo(x + 6, y + 9).lineTo(x + 13, y + 16).moveTo(x + 13, y + 9).lineTo(x + 6, y + 16).stroke()
        doc.lineWidth(1.5).strokeColor('#dc2626').moveTo(x + 6, y + 9).lineTo(x + 13, y + 16).moveTo(x + 13, y + 9).lineTo(x + 6, y + 16).stroke().restore()
      }
      const inset = cell.dropped ? 18 : 6
      doc.font(cell.winner ? 'bold' : 'regular').fontSize(9).fillColor('#172033').text(cell.text, x + inset, y + 8, { width: widths[i] - inset - 6, height: height - 12, ellipsis: true })
      x += widths[i]
    })
    y += height
  })
  const pages = doc.bufferedPageRange()
  for (let i = 0; i < pages.count; i++) {
    doc.switchToPage(i)
    doc.font('regular').fontSize(8).fillColor('#64748b').text(`Pagina ${i + 1} di ${pages.count}`, 36, doc.page.height - 52, { width, align: 'right', lineBreak: false })
  }
  doc.end()
  return completed
}
