async function get(url, decode) {
  const response = await fetch(url)
  if (!response.ok) throw Error('Esportazione indisponibile')
  return response[decode]()
}

export async function downloadRatingsPdf() {
  const [players, font] = await Promise.all([
    get('/ratings/export', 'json'),
    get(new URL('./DejaVuSans.ttf', import.meta.url), 'arrayBuffer'),
    import('./pdfkit.js'),
  ])
  const doc = new globalThis.PDFDocument({
    size: 'A4',
    margin: 36,
    autoFirstPage: false,
    font: null,
    info: { Title: 'Classifica generale · Giocatori Goat Format' },
  })
  const chunks = []
  const completed = new Promise((resolve, reject) => {
    doc.on('data', chunk => chunks.push(chunk))
    doc.on('end', () => resolve(new Blob(chunks, { type: 'application/pdf' })))
    doc.on('error', reject)
  })
  doc.registerFont('DejaVu', font)
  const columns = [
    { label: 'Pos.', field: 'position', width: 40 },
    { label: 'ID', field: 'id', width: 108 },
    { label: 'Giocatore', field: 'name', width: 304 },
    { label: 'Rating', field: 'rating', width: 71, align: 'right' },
  ]
  let y
  function writeRow(values, top) {
    let x = 36
    for (const [index, column] of columns.entries()) {
      doc.text(values[index], x + 4, top, {
        width: column.width - 8,
        align: column.align || 'left',
      })
      x += column.width
    }
  }

  function addPage() {
    doc.addPage().font('DejaVu').fillColor('#132b22')
    doc.fontSize(17).text('Classifica generale', 36, 36)
    doc.fontSize(10).text('Giocatori Goat Format', 36, 61)
    doc.rect(36, 82, 523, 22).fill('#e9efe7')
    doc.fillColor('#132b22')
    writeRow(columns.map(column => column.label), 86)
    y = 110
  }

  addPage()
  if (players.length === 0) doc.text('Nessun torneo pubblicato', 40, y)
  for (const player of players) {
    const values = columns.map(column => String(player[column.field]))
    const height = Math.max(...columns.map((column, index) =>
      doc.heightOfString(values[index], { width: column.width - 8 })
    )) + 8
    if (y + height > doc.page.height - 36) addPage()
    writeRow(values, y)
    y += height
  }
  doc.end()

  const url = URL.createObjectURL(await completed)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'classifica-generale-mantis.pdf'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
