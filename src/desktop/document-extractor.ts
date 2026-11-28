import { createRequire } from 'node:module'
import { dirname, join, sep } from 'node:path'
import { parentPort, workerData } from 'node:worker_threads'
import { LIBRARY_LIMIT } from '../shared.js'

const { extension, bytes } = workerData as { extension: string; bytes: Uint8Array }
const require = createRequire(import.meta.url)

async function extractPdf() {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const pdfPackage = dirname(require.resolve('pdfjs-dist/package.json'))
  const task = getDocument({
    data: bytes, disableFontFace: true, useSystemFonts: false, useWasm: false,
    cMapUrl: join(pdfPackage, 'cmaps') + sep,
    standardFontDataUrl: join(pdfPackage, 'standard_fonts') + sep,
  })
  try {
    const pdf = await task.promise
    if (pdf.numPages > 250) throw new Error('Split this PDF into files of 250 pages or fewer.')
    let text = ''
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number)
      const content = await page.getTextContent()
      text += content.items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('') + '\n'
      page.cleanup()
      if (text.length > LIBRARY_LIMIT) throw new Error('This document contains too much text. Split it into smaller files.')
    }
    return text.trim()
  } finally {
    await task.destroy()
  }
}

async function extractWord() {
  const WordExtractor = require('word-extractor') as new () => {
    extract(bytes: Buffer): Promise<{ getBody(): string }>
  }
  const result = await new WordExtractor().extract(Buffer.from(bytes))
  return result.getBody().trim()
}

try {
  const text = extension === '.pdf' ? await extractPdf() : await extractWord()
  if (!text) parentPort?.postMessage({ error: 'No readable text found. For scanned PDFs, run OCR first or paste the text.' })
  else if (text.length > LIBRARY_LIMIT) parentPort?.postMessage({ error: 'This document contains too much text. Split it into smaller files.' })
  else parentPort?.postMessage({ text })
} catch (error) {
  const message = error instanceof Error ? error.message : ''
  parentPort?.postMessage({
    error: message === 'Split this PDF into files of 250 pages or fewer.' ||
      message === 'This document contains too much text. Split it into smaller files.'
      ? message : 'Couldn’t read this document. Check that it opens and is not password-protected.',
  })
}
