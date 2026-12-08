/** Skills are folders with a SKILL.md (optional YAML frontmatter). */

import { app, dialog, type BrowserWindow } from 'electron'
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import type { InstallSkillResult, SkillContent, SkillInfo } from '../../shared/api'

const SKILL_FILE = 'SKILL.md'
const MAX_SKILL_BYTES = 2 * 1024 * 1024
const MAX_SKILL_FILES = 100
const MAX_SKILL_DEPTH = 5
const MAX_CONTEXT_CHARS = 30000

interface SkillState {
  [id: string]: boolean
}

interface ParsedSkill {
  name: string
  description: string
}

function skillRoot(): string {
  return join(app.getPath('userData'), 'skills')
}

function statePath(): string {
  return join(skillRoot(), 'state.json')
}

function readState(): SkillState {
  try {
    if (!existsSync(statePath())) return {}
    return JSON.parse(readFileSync(statePath(), 'utf8')) as SkillState
  } catch {
    return {}
  }
}

async function writeState(state: SkillState): Promise<void> {
  await mkdir(skillRoot(), { recursive: true })
  await writeFile(statePath(), JSON.stringify(state, null, 2), 'utf8')
}

function slug(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
}

function parseFrontmatter(content: string): ParsedSkill {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content)
  const data: Record<string, string> = {}
  if (match) {
    for (const line of match[1].split(/\r?\n/)) {
      const item = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line)
      if (item) data[item[1].toLowerCase()] = item[2].trim().replace(/^["']|["']$/g, '')
    }
  }
  const body = match ? content.slice(match[0].length).trim() : content.trim()
  const firstLine = body.split(/\r?\n/).find((line) => line.trim().length > 0) ?? 'Skill'
  return {
    name: data.name || firstLine.replace(/^#+\s*/, '').slice(0, 80) || 'Skill',
    description: (data.description || firstLine.replace(/^#+\s*/, '')).slice(0, 240)
  }
}

async function readSkillMeta(directory: string): Promise<ParsedSkill> {
  const content = await readFile(join(directory, SKILL_FILE), 'utf8')
  return parseFrontmatter(content)
}

async function skillMetrics(path: string): Promise<{ files: number; bytes: number }> {
  let files = 0
  let bytes = 0
  const walk = async (directory: string, depth: number): Promise<void> => {
    if (depth > MAX_SKILL_DEPTH) throw new Error('A skill excede a profundidade máxima de pastas.')
    const entries = await readdir(directory, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.isSymbolicLink()) throw new Error('A skill não pode conter links simbólicos.')
      const absolute = resolve(directory, entry.name)
      if (entry.isDirectory()) {
        if (['node_modules', '.git', 'dist', 'out'].includes(entry.name.toLowerCase())) continue
        await walk(absolute, depth + 1)
      } else if (entry.isFile()) {
        files += 1
        bytes += (await stat(absolute)).size
        if (files > MAX_SKILL_FILES) throw new Error(`A skill excede ${MAX_SKILL_FILES} ficheiros.`)
        if (bytes > MAX_SKILL_BYTES) throw new Error('A skill excede 2 MB.')
      }
    }
  }
  await walk(path, 0)
  return { files, bytes }
}

export async function listSkills(): Promise<SkillInfo[]> {
  await mkdir(skillRoot(), { recursive: true })
  const state = readState()
  const entries = await readdir(skillRoot(), { withFileTypes: true })
  const output: SkillInfo[] = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const directory = join(skillRoot(), entry.name)
    try {
      const meta = await readSkillMeta(directory)
      const info = await stat(directory)
      output.push({
        id: entry.name,
        name: meta.name,
        description: meta.description,
        path: directory,
        enabled: state[entry.name] ?? true,
        installedAt: info.birthtimeMs
      })
    } catch {
      // Ignore broken skill folders.
    }
  }
  return output.sort((a, b) => a.name.localeCompare(b.name))
}

export async function installSkillFolder(
  win: BrowserWindow | null
): Promise<InstallSkillResult | null> {
  const result = win
    ? await dialog.showOpenDialog(win, {
        title: 'Install VBACODE skill',
        properties: ['openDirectory']
      })
    : await dialog.showOpenDialog({
        title: 'Install VBACODE skill',
        properties: ['openDirectory']
      })
  if (result.canceled || result.filePaths.length === 0) return null
  const source = resolve(result.filePaths[0])
  if (!existsSync(join(source, SKILL_FILE))) {
    throw new Error(`A pasta da skill não contém ${SKILL_FILE}.`)
  }
  const meta = await readSkillMeta(source)
  const metrics = await skillMetrics(source)
  if (metrics.files === 0) throw new Error('A skill está vazia.')
  const id = slug(meta.name) || slug(basename(source)) || `skill-${Date.now()}`
  const target = join(skillRoot(), id)
  if (existsSync(target)) {
    const confirmation = win
      ? await dialog.showMessageBox(win, {
          type: 'question',
          buttons: ['Replace', 'Cancel'],
          defaultId: 1,
          cancelId: 1,
          title: 'Replace skill?',
          message: `A skill "${meta.name}" já está instalada. Substituir?`
        })
      : { response: 0 }
    if (confirmation.response !== 0) return null
    await rm(target, { recursive: true, force: true })
  }
  await mkdir(skillRoot(), { recursive: true })
  await cp(source, target, {
    recursive: true,
    filter: (path) =>
      !['node_modules', '.git', 'dist', 'out'].includes(basename(path).toLowerCase())
  })
  const state = readState()
  state[id] = true
  await writeState(state)
  const info = await stat(target)
  return {
    skill: {
      id,
      name: meta.name,
      description: meta.description,
      path: target,
      enabled: true,
      installedAt: info.birthtimeMs
    },
    warnings: [
      'Skills are loaded into the AI context when enabled. They never execute code in the editor.'
    ]
  }
}

export async function setSkillEnabled(id: string, enabled: boolean): Promise<void> {
  const skills = await listSkills()
  if (!skills.some((skill) => skill.id === id)) throw new Error('Skill não encontrada.')
  const state = readState()
  state[id] = enabled
  await writeState(state)
}

export async function removeSkill(id: string): Promise<void> {
  const skills = await listSkills()
  const skill = skills.find((item) => item.id === id)
  if (!skill) throw new Error('Skill não encontrada.')
  await rm(skill.path, { recursive: true, force: true })
  const state = readState()
  delete state[id]
  await writeState(state)
}

export async function skillContext(): Promise<string> {
  const skills = await listSkills()
  const parts: string[] = []
  let used = 0
  for (const skill of skills.filter((item) => item.enabled)) {
    try {
      const content = await readFile(join(skill.path, SKILL_FILE), 'utf8')
      const block = `## Skill: ${skill.name}\n\n${content.trim()}`
      if (used + block.length > MAX_CONTEXT_CHARS) break
      parts.push(block)
      used += block.length
    } catch {
      // Skip unreadable skills.
    }
  }
  return parts.join('\n\n')
}

export async function readSkill(id: string): Promise<SkillContent> {
  const skills = await listSkills()
  const skill = skills.find((item) => item.id === id)
  if (!skill) throw new Error('Skill não encontrada.')
  const content = await readFile(join(skill.path, SKILL_FILE), 'utf8')
  return { id: skill.id, name: skill.name, content }
}
