import { open } from 'node:fs/promises'
import { extname } from 'node:path'
import { Worker } from 'node:worker_threads'
import { LIBRARY_LIMIT } from '../shared.js'

export const KNOWLEDGE_EXTENSIONS = ['pdf', 'doc', 'docx', 'txt', 'md']
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024

export async function extractKnowledgeDocument(path: string) {
  const extension = extname(path).toLowerCase()
  if (!KNOWLEDGE_EXTENSIONS.includes(extension.slice(1))) throw new Error('Choose a PDF, DOC, DOCX, TXT, or Markdown file.')
  const plainText = extension === '.txt' || extension === '.md'
  const file = await open(path, 'r').catch(() => { throw new Error('Couldn’t open this file.') })
  let bytes: Buffer
  try {
    const stats = await file.stat()
    const limit = plainText ? LIBRARY_LIMIT : MAX_DOCUMENT_BYTES
    if (!stats.isFile() || stats.size <= 0 || stats.size > limit) {
      throw new Error(plainText ? 'Choose a non-empty text file up to 128 KB.' : 'Choose a non-empty file up to 10 MB.')
    }
    bytes = Buffer.alloc(stats.size + 1)
    let offset = 0
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset)
      if (!bytesRead) break
      offset += bytesRead
    }
    if (offset !== stats.size) throw new Error('The file changed during import. Try again.')
    bytes = bytes.subarray(0, offset)
  } finally {
    await file.close()
  }

  if (plainText) {
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim()
      if (text && !text.includes('\0')) return text
    } catch { /* The error below is shared by invalid and empty text. */ }
    throw new Error('Choose a readable, non-empty UTF-8 text file.')
  }

  return new Promise<string>((resolve, reject) => {
    const worker = new Worker(new URL('./document-extractor.js', import.meta.url), {
      workerData: { extension, bytes: Uint8Array.from(bytes) },
      resourceLimits: { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 32 },
      execArgv: [],
    })
    const timer = setTimeout(() => {
      reject(new Error('This document took too long to read. Try a smaller file.'))
      void worker.terminate()
    }, 15_000)
    worker.once('message', (result: { text?: string; error?: string }) => {
      if (result.text) resolve(result.text)
      else reject(new Error(result.error ?? 'No readable text found.'))
      void worker.terminate()
    })
    worker.once('error', () => reject(new Error('Couldn’t read this document. Try a smaller file.')))
    worker.once('exit', () => {
      clearTimeout(timer)
      reject(new Error('The document reader stopped before returning text.'))
    })
  })
}
