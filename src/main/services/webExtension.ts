/** Import/read/save a local web project as a VBACODE web extension. */

import { dialog, type BrowserWindow } from 'electron'
import { readdir, readFile, stat, lstat, writeFile } from 'node:fs/promises'
import { basename, extname, relative, resolve, sep } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { WebExtensionFile, WebExtensionImport } from '../../shared/api'

const TEXT_EXTENSIONS = new Set([
  '.html',
  '.htm',
  '.css',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.jsonc',
  '.md',
  '.txt',
  '.svg',
  '.xml',
  '.yml',
  '.yaml',
  '.webmanifest',
  '.csv',
  '.map'
])

const IGNORED_DIRECTORIES = new Set([
  'node_modules',
  '.git',
  '.svn',
  '.hg',
  'dist',
  'build',
  'out',
  'coverage',
  '.next',
  '.nuxt',
  '.vite',
  '.cache'
])

const MAX_FILES = 120
const MAX_FILE_BYTES = 160 * 1024
const MAX_TOTAL_BYTES = 4 * 1024 * 1024
const MAX_DEPTH = 6

interface RegisteredRoot {
  root: string
  name: string
}

const registry = new Map<string, RegisteredRoot>()

function isTextFile(path: string): boolean {
  return TEXT_EXTENSIONS.has(extname(path).toLowerCase())
}

function toRelative(root: string, path: string): string {
  return relative(root, path).split(sep).join('/')
}

function isInside(root: string, target: string): boolean {
  const rel = relative(root, target)
  return !rel.startsWith('..') && !rel.startsWith(sep) && rel !== ''
}

interface ScanResult {
  files: WebExtensionFile[]
  skipped: number
}

async function scanFolder(root: string): Promise<ScanResult> {
  const files: WebExtensionFile[] = []
  let skipped = 0
  let total = 0

  const walk = async (directory: string, depth: number): Promise<void> => {
    if (depth > MAX_DEPTH || files.length >= MAX_FILES) return
    let entries
    try {
      entries = await readdir(directory, { withFileTypes: true })
    } catch {
      skipped += 1
      return
    }
    entries.sort((a, b) => a.name.localeCompare(b.name))

    for (const entry of entries) {
      if (files.length >= MAX_FILES) return
      if (entry.isSymbolicLink()) {
        skipped += 1
        continue
      }
      const absolute = resolve(directory, entry.name)
      if (entry.isDirectory()) {
        if (IGNORED_DIRECTORIES.has(entry.name.toLowerCase())) continue
        await walk(absolute, depth + 1)
        continue
      }
      if (!entry.isFile() || !isTextFile(absolute)) {
        skipped += 1
        continue
      }
      try {
        const info = await stat(absolute)
        if (info.size > MAX_FILE_BYTES || total + info.size > MAX_TOTAL_BYTES) {
          skipped += 1
          continue
        }
        const content = await readFile(absolute, 'utf8')
        total += info.size
        files.push({
          path: toRelative(root, absolute),
          name: basename(absolute),
          content,
          size: info.size
        })
      } catch {
        skipped += 1
      }
    }
  }

  await walk(root, 0)
  return { files, skipped }
}

export async function importWebFolder(
  win: BrowserWindow | null
): Promise<WebExtensionImport | null> {
  const result = win
    ? await dialog.showOpenDialog(win, {
        title: 'Importar extensão web',
        properties: ['openDirectory']
      })
    : await dialog.showOpenDialog({
        title: 'Importar extensão web',
        properties: ['openDirectory']
      })

  if (result.canceled || result.filePaths.length === 0) return null
  const root = resolve(result.filePaths[0])
  const scan = await scanFolder(root)
  if (scan.files.length === 0) {
    throw new Error(
      'A pasta não contém ficheiros web de texto compatíveis (HTML, CSS, JS, JSON, SVG, Markdown).'
    )
  }

  const token = randomUUID()
  const name = basename(root) || 'Web extension'
  registry.set(token, { root, name })
  return { token, root, name, files: scan.files, skipped: scan.skipped }
}

export async function readWebFolder(token: string): Promise<WebExtensionImport> {
  const entry = registry.get(token)
  if (!entry) {
    throw new Error('A pasta web já não está ligada a esta sessão. Importe-a novamente.')
  }
  const scan = await scanFolder(entry.root)
  return {
    token,
    root: entry.root,
    name: entry.name,
    files: scan.files,
    skipped: scan.skipped
  }
}

export async function saveWebFile(
  token: string,
  relativePath: string,
  content: string
): Promise<void> {
  const entry = registry.get(token)
  if (!entry) {
    throw new Error('A pasta web já não está ligada a esta sessão. Importe-a novamente.')
  }
  if (Buffer.byteLength(content, 'utf8') > MAX_FILE_BYTES) {
    throw new Error('O ficheiro excede o limite de 160 KB por ficheiro.')
  }
  const target = resolve(entry.root, relativePath.split('/').join(sep))
  if (!isInside(entry.root, target) || !isTextFile(target)) {
    throw new Error('Caminho de ficheiro web inválido.')
  }
  const linkInfo = await lstat(target)
  if (linkInfo.isSymbolicLink())
    throw new Error('Não é permitido escrever através de links simbólicos.')
  await writeFile(target, content, 'utf8')
}
