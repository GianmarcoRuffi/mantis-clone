import { mkdir, copyFile } from 'node:fs/promises'

const path = (file) => new URL(file, import.meta.url)
const assets = path('./.generated-assets/assets/')
await mkdir(assets, { recursive: true })
for (const [source, destination] of [
  ['./ratings-pdf.mjs', 'ratings-pdf.mjs'],
  ['../node_modules/pdfkit/js/pdfkit.standalone.js', 'pdfkit.js'],
  ['../assets/fonts/DejaVuSans.ttf', 'DejaVuSans.ttf'],
]) {
  await copyFile(path(source), new URL(destination, assets))
}
